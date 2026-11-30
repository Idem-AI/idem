/**
 * Les crédits de programme, de bout en bout — `npm run check:programs`.
 *
 * Joue `program.service.ts` et son passage dans `walletService.spend` contre une base JETABLE
 * (`idem_programs_check`), jamais contre la base de l'application :
 *
 *  1. attribution : crédits entiers, plafond du programme respecté ;
 *  2. un achat couvert est payé par le programme, AVANT le portefeuille ;
 *  3. un service que le programme ne couvre pas est payé par le portefeuille ;
 *  4. le plafond du Kit compte ce que le programme a payé ;
 *  5. un solde insuffisant ne prend rien : le programme récupère ce qui avait été pris ;
 *  6. la fin de la convention expire le reste ; le bilan agrégé le dit ;
 *  7. un programme annulé n'attribue plus, les soldes restent.
 *
 *   npm run check:programs
 */
import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { loadSecrets } from '../config/secrets';
import mongoDBConnection from '../config/mongodb.config';
import { COMMUNICATION_PRICES, DELIVERABLES, KIT_CAP_XAF, programAccount } from '../models/offer.model';

const DB = 'idem_programs_check';
let failures = 0;
function check(label: string, ok: boolean, detail?: unknown): void {
  if (ok) console.log(`  ✓ ${label}`);
  else {
    failures += 1;
    console.log(`  ✗ ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}
function section(title: string): void {
  console.log(`\n${title}`);
}

async function main(): Promise<void> {
  await loadSecrets();
  const uri = process.env.MONGODB_URI;
  if (uri) process.env.MONGODB_URI = uri.replace(/\/([^/?]+)(\?|$)/, `/${DB}$2`);
  else process.env.MONGODB_DATABASE = DB;
  await mongoDBConnection.connect();
  if (mongoose.connection.name !== DB) throw new Error(`base inattendue : ${mongoose.connection.name}`);
  await mongoose.connection.dropDatabase();

  const { walletService } = await import('../services/billing/wallet.service');
  const { creditLedgerService } = await import('../services/billing/credit-ledger.service');
  const { ownershipService } = await import('../services/billing/ownership.service');
  const { programService } = await import('../services/billing/program.service');
  const { DeliverableUnlock } = await import('../schemas/offer.schema');

  /** Un compte qui a déjà payé un livrable : son prochain achat n'est plus le premier (1 crédit). */
  const returning = async () => {
    const u = `check-${randomUUID()}`;
    await DeliverableUnlock.create({ userId: u, projectId: `seed-${randomUUID()}`, deliverable: 'business_card', tier: 'final', source: 'purchase', paidXaf: 200, unlockedAt: new Date() });
    return u;
  };
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

  section('1. Attribution');
  const pid = `check-${randomUUID().slice(0, 8)}`;
  await programService.upsert({ programId: pid, name: 'Contrôle', sponsor: 'Programme test', services: ['idem'], endsAt: inDays(30), budgetXaf: 2000, createdBy: 'check' });
  const u = await returning();
  await walletService.topUp(u, 500);
  const first = await programService.grant(pid, [{ userId: u, amountXaf: 1000 }, { userId: 'check-unknown', email: undefined, amountXaf: 10 }], { by: 'check' });
  check('1 000 F attribués', first.granted.length === 1 && first.granted[0].amountXaf === 1000, first);
  check('moins d’un crédit : refusé', first.refused.some((r) => /crédit/.test(r.reason)), first.refused);
  const over = await programService.grant(pid, [{ userId: await returning(), amountXaf: 1500 }], { by: 'check' });
  check('au-delà du plafond du programme : refusé', over.granted.length === 0 && over.refused[0]?.reason.includes('plafond'), over);
  check('le solde est à part du portefeuille', (await creditLedgerService.getBalance(u, programAccount(pid))) === 1000 && (await walletService.balance(u)) === 500);

  section('2. Payé par le programme, avant le portefeuille');
  const project = `p-${randomUUID()}`;
  const bp = await ownershipService.unlock(u, project, 'business_plan');
  check(`business plan (${DELIVERABLES.business_plan.priceXaf} F) payé par le programme`, bp.ok && bp.chargedXaf === DELIVERABLES.business_plan.priceXaf, bp);
  check('portefeuille intact', (await walletService.balance(u)) === 500);
  check('programme : 1 000 − 800 = 200 F', (await creditLedgerService.getBalance(u, programAccount(pid))) === 200);

  section('3. Un service non couvert');
  const flyer = await walletService.spend(u, { priceXaf: COMMUNICATION_PRICES.flyer, label: 'Visuel', action: 'flyer', feature: 'communication' });
  check('le visuel est payé par le portefeuille', flyer.allowed && !flyer.programXaf && (await walletService.balance(u)) === 500 - COMMUNICATION_PRICES.flyer, flyer);

  section('4. Le plafond du Kit compte le programme');
  const logo = await ownershipService.unlock(u, project, 'logo_brand');
  check(`logo plafonné à ${KIT_CAP_XAF - DELIVERABLES.business_plan.priceXaf} F, Kit complet`, logo.ok && logo.chargedXaf === KIT_CAP_XAF - DELIVERABLES.business_plan.priceXaf && logo.kitComplete, logo);
  check('payé par le reste du programme', (await creditLedgerService.getBalance(u, programAccount(pid))) === 0 && (await walletService.balance(u)) === 500 - COMMUNICATION_PRICES.flyer);

  section('5. Solde insuffisant : rien n’est pris');
  const poor = await returning();
  await programService.grant(pid, [{ userId: poor, amountXaf: 100 }], { by: 'check' });
  const refused = await ownershipService.unlock(poor, `p-${randomUUID()}`, 'pitch_deck');
  check('refusé, il manque ce que le portefeuille devait payer', !refused.ok && 'missingXaf' in refused && refused.missingXaf === DELIVERABLES.pitch_deck.priceXaf - 100, refused);
  check('le programme a récupéré ses 100 F', (await creditLedgerService.getBalance(poor, programAccount(pid))) === 100);

  section('6. Fin de la convention');
  const short = `check-${randomUUID().slice(0, 8)}`;
  await programService.upsert({ programId: short, name: 'Court', sponsor: 'Test', endsAt: new Date(Date.now() + 60_000), createdBy: 'check' });
  const v = await returning();
  await programService.grant(short, [{ userId: v, amountXaf: 300 }], { by: 'check' });
  await creditLedgerService.expireDueGrants(new Date(Date.now() + 120_000));
  check('le reste expire', (await creditLedgerService.getBalance(v, programAccount(short))) === 0);
  const report = await programService.report(short);
  check('bilan : 300 attribués, 300 expirés, 1 bénéficiaire', report?.grantedXaf === 300 && report.expiredXaf === 300 && report.beneficiaries === 1, report);
  const full = await programService.report(pid);
  check('bilan du premier programme : 1 100 attribués, 1 000 consommés, 100 restants', full?.grantedXaf === 1100 && full.consumedXaf === 1000 && full.remainingXaf === 100, full);

  section('7. Programme annulé');
  await programService.cancel(pid);
  let cancelled = '';
  await programService.grant(pid, [{ userId: u, amountXaf: 100 }], { by: 'check' }).catch((e: Error) => (cancelled = e.message));
  check('plus aucune attribution', /annulé/.test(cancelled), cancelled);
  check('le solde déjà attribué reste', (await creditLedgerService.getBalance(poor, programAccount(pid))) === 100);

  await mongoose.connection.dropDatabase();
  await mongoDBConnection.disconnect();
  console.log(failures ? `\n✗ ${failures} vérification(s) en échec.` : '\n✓ Crédits de programme : attribution, ordre de débit, plafonds, expiration et bilan conformes.');
  process.exit(failures ? 1 : 0);
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.connection.dropDatabase().catch(() => undefined);
  await mongoDBConnection.disconnect().catch(() => undefined);
  process.exit(1);
});
