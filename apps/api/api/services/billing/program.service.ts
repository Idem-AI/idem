/**
 * Crédits de programme — plan du 29/11/2026, fichier 03 § 3 et fichier 09 (brique générique du dépôt ouvert).
 *
 * Un programme (iÉlan pour les lauréats d'une compétition, une cohorte d'incubateur, un partenaire) offre des
 * crédits IDEM à ses bénéficiaires. Ils vivent au grand livre, compte `programme:<id>` de chaque bénéficiaire,
 * jamais dans son portefeuille :
 *
 *   - non remboursables, non transférables : ils ne servent que chez IDEM, sur les services du programme ;
 *   - consommés AVANT le portefeuille, le programme qui expire le plus tôt d'abord ;
 *   - expirés à la fin de la convention (`endsAt`), par la tâche horaire qui expire les octrois datés ; rien
 *     n'est retiré avant, même si le programme est annulé (aucun retrait rétroactif).
 *
 * Le panel (idem-admin) et l'offre institutionnelle privée y accèdent par `/internal/programs/*` (clé de service).
 */
import logger from '../../config/logger';
import { CREDIT_UNITS, isProgramAccount, programAccount, type ProgramAccount } from '../../models/offer.model';
import { CreditLedgerEntry } from '../../schemas/billing.schema';
import { CreditBalance } from '../../schemas/payment.schema';
import { Program, type ProgramModel } from '../../schemas/program.schema';
import { User } from '../../schemas/user.schema';
import { itemOfSpend, serviceOfItem } from '../../../../../packages/shared-promotions/src/items';
import type { PromoService } from '../../../../../packages/shared-promotions/src/model';
import { creditLedgerService, type LedgerContext } from './credit-ledger.service';

export interface ProgramInput {
  programId: string;
  name: string;
  sponsor: string;
  services?: PromoService[];
  endsAt: Date;
  budgetXaf?: number;
  createdBy: string;
}

export interface ProgramBalance {
  programId: string;
  name: string;
  sponsor: string;
  balanceXaf: number;
  endsAt: Date;
}

export interface ProgramDebit {
  account: ProgramAccount;
  amountXaf: number;
  ledgerEntryId?: string;
}

const ID = /^[a-z0-9][a-z0-9-]{1,62}$/;

class ProgramService {
  /** Crée un programme, ou met à jour son nom, ses services, sa fin et son plafond. */
  async upsert(input: ProgramInput): Promise<ProgramModel> {
    if (!ID.test(input.programId)) throw new Error('programId : minuscules, chiffres et tirets (2 à 63 caractères).');
    if (!(input.endsAt instanceof Date) || Number.isNaN(input.endsAt.getTime())) throw new Error('endsAt : date invalide.');
    const doc = await Program.findOneAndUpdate(
      { programId: input.programId },
      {
        $set: { name: input.name, sponsor: input.sponsor, services: input.services ?? [], endsAt: input.endsAt, budgetXaf: Math.max(0, Math.round(input.budgetXaf ?? 0)) },
        $setOnInsert: { programId: input.programId, status: 'active', createdBy: input.createdBy },
      },
      { upsert: true, new: true }
    ).lean();
    return doc as ProgramModel;
  }

  /** Plus aucune attribution ; les soldes déjà attribués restent utilisables jusqu'à la fin de la convention. */
  async cancel(programId: string): Promise<boolean> {
    const r = await Program.updateOne({ programId }, { $set: { status: 'cancelled' } });
    return r.matchedCount > 0;
  }

  async get(programId: string): Promise<ProgramModel | null> {
    return (await Program.findOne({ programId }).lean()) as ProgramModel | null;
  }

  /** Ce que le programme a déjà attribué, en unités. */
  async grantedXaf(programId: string): Promise<number> {
    const [row] = await CreditLedgerEntry.aggregate([
      { $match: { engine: programAccount(programId), reason: 'program_grant' } },
      { $group: { _id: null, total: { $sum: '$delta' } } },
    ]);
    return row?.total ?? 0;
  }

  /**
   * Attribue des crédits à des bénéficiaires (par uid ou par e-mail). Le montant est arrondi au crédit inférieur :
   * un programme n'offre que des crédits entiers. Le plafond du programme n'est jamais dépassé.
   */
  async grant(
    programId: string,
    grants: { userId?: string; email?: string; amountXaf: number }[],
    context: { by: string; note?: string }
  ): Promise<{ granted: { userId: string; amountXaf: number }[]; refused: { ref: string; reason: string }[] }> {
    const program = await this.get(programId);
    if (!program) throw new Error('Programme introuvable.');
    if (program.status !== 'active') throw new Error('Ce programme est annulé : plus aucune attribution.');
    if (program.endsAt.getTime() <= Date.now()) throw new Error('Ce programme est terminé.');

    let used = await this.grantedXaf(programId);
    const granted: { userId: string; amountXaf: number }[] = [];
    const refused: { ref: string; reason: string }[] = [];
    for (const g of grants.slice(0, 2000)) {
      const ref = g.userId ?? g.email ?? '?';
      const amount = Math.floor(Math.max(0, Math.round(g.amountXaf)) / CREDIT_UNITS) * CREDIT_UNITS;
      if (amount <= 0) {
        refused.push({ ref, reason: 'montant inférieur à un crédit' });
        continue;
      }
      if (program.budgetXaf > 0 && used + amount > program.budgetXaf) {
        refused.push({ ref, reason: 'plafond du programme atteint' });
        continue;
      }
      const userId = g.userId ?? (g.email ? (await User.findOne({ email: g.email.trim().toLowerCase() }).select('uid').lean())?.uid : undefined);
      if (!userId) {
        refused.push({ ref, reason: 'compte IDEM introuvable' });
        continue;
      }
      await creditLedgerService.grant(userId, programAccount(programId), amount, 'program_grant', {
        expiresAt: program.endsAt,
        note: context.note ?? `Offert par ${program.sponsor} (${program.name})`,
        feature: 'program',
      });
      used += amount;
      granted.push({ userId, amountXaf: amount });
    }
    logger.info('programs.granted', { event: 'programs.granted', programId, count: granted.length, refused: refused.length, by: context.by });
    return { granted, refused };
  }

  /** Les soldes de programme d'un utilisateur, ceux qui expirent le plus tôt d'abord. */
  async balances(userId: string): Promise<ProgramBalance[]> {
    const rows = await CreditBalance.find({ userId, engine: /^programme:/, balance: { $gt: 0 } }).select('engine balance').lean();
    if (rows.length === 0) return [];
    const ids = rows.map((r) => String(r.engine).slice('programme:'.length));
    const programs = await Program.find({ programId: { $in: ids } }).lean();
    const byId = new Map(programs.map((p) => [p.programId, p]));
    return rows
      .map((r) => {
        const program = byId.get(String(r.engine).slice('programme:'.length));
        return program && program.endsAt.getTime() > Date.now()
          ? { programId: program.programId, name: program.name, sponsor: program.sponsor, balanceXaf: r.balance, endsAt: program.endsAt }
          : null;
      })
      .filter((b): b is ProgramBalance => b !== null)
      .sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime());
  }

  /** Les programmes qui couvrent cet achat, dans l'ordre où ils sont consommés. */
  async applicable(userId: string, action: string, feature?: string): Promise<ProgramBalance[]> {
    const balances = await this.balances(userId);
    if (balances.length === 0) return [];
    const item = itemOfSpend(action, feature);
    const service = item ? serviceOfItem(item) : null;
    const programs = await Program.find({ programId: { $in: balances.map((b) => b.programId) } }).select('programId services').lean();
    const services = new Map(programs.map((p) => [p.programId, p.services ?? []]));
    return balances.filter((b) => {
      const covered = services.get(b.programId) ?? [];
      return covered.length === 0 || (service !== null && covered.includes(service));
    });
  }

  /**
   * Prend jusqu'à `dueXaf` sur les programmes qui couvrent l'achat. Rend ce qui a été pris, compte par compte,
   * pour que l'appelant complète avec le portefeuille ou annule (`release`).
   */
  async take(userId: string, dueXaf: number, input: { action: string; feature?: string }, context: LedgerContext): Promise<ProgramDebit[]> {
    let remaining = dueXaf;
    const debits: ProgramDebit[] = [];
    for (const program of await this.applicable(userId, input.action, input.feature)) {
      if (remaining <= 0) break;
      const amount = Math.min(remaining, program.balanceXaf);
      const r = await creditLedgerService.debit(userId, programAccount(program.programId), amount, {
        ...context,
        note: `${context.note ?? input.action} — offert par ${program.sponsor}`,
      });
      if (!r.allowed) continue; // solde changé entre-temps : on passe au suivant
      debits.push({ account: programAccount(program.programId), amountXaf: amount, ledgerEntryId: r.ledgerEntryId });
      remaining -= amount;
    }
    return debits;
  }

  /** Rend aux programmes ce qui y avait été pris (achat abandonné, solde du portefeuille insuffisant). */
  async release(userId: string, debits: ProgramDebit[], context: LedgerContext): Promise<void> {
    for (const d of debits) {
      if (d.amountXaf > 0 && isProgramAccount(d.account)) {
        await creditLedgerService.refundDebit(userId, d.account, d.amountXaf, { ...context, note: 'Achat abandonné — crédits de programme rendus' });
      }
    }
  }

  /** Le bilan agrégé d'un programme : jamais le détail par bénéficiaire (ce que l'organisateur a le droit de voir). */
  async report(programId: string): Promise<{ program: ProgramModel; beneficiaries: number; grantedXaf: number; consumedXaf: number; expiredXaf: number; remainingXaf: number } | null> {
    const program = await this.get(programId);
    if (!program) return null;
    const account = programAccount(programId);
    const rows = await CreditLedgerEntry.aggregate([{ $match: { engine: account } }, { $group: { _id: '$reason', total: { $sum: '$delta' } } }]);
    const sum = (reason: string) => rows.find((r) => r._id === reason)?.total ?? 0;
    const beneficiaries = (await CreditLedgerEntry.distinct('userId', { engine: account, reason: 'program_grant' })).length;
    const [remaining] = await CreditBalance.aggregate([{ $match: { engine: account } }, { $group: { _id: null, total: { $sum: '$balance' } } }]);
    return {
      program,
      beneficiaries,
      grantedXaf: sum('program_grant'),
      consumedXaf: -(sum('consumption') + sum('refund')),
      expiredXaf: -sum('rollover_expiry'),
      remainingXaf: remaining?.total ?? 0,
    };
  }
}

export const programService = new ProgramService();
