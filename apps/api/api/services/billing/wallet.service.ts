import logger from '../../config/logger';
import { CREDIT_UNITS, LEGACY_CREDIT_XAF, WALLET_ACCOUNT, topupBonusXaf } from '../../models/offer.model';
import { creditLedgerService, LedgerContext } from './credit-ledger.service';
import { isActiveBuilder } from '../builders/builder-status';
import { builderTopupBonusXaf } from '../../../../../packages/shared-models/src/builders/program';
import { promotionService } from './promotion.service';
import { programService } from './program.service';
import { bonusExpiry } from './credit-lots.service';

/**
 * Le portefeuille en francs : un solde, pour tous les services.
 *
 * Il vit dans le même grand livre que les anciens crédits (compte `wallet`), donc avec les mêmes
 * garanties : débit conditionnel atomique (le contrôle de solde est le filtre de la mise à jour),
 * historique append-only, restitution d'une génération en échec.
 *
 * **Les plafonds.** Un achat peut se rattacher à un plafond (`kit:<projet>`, `croissance:2026-10`) :
 * on ne débite alors que ce qui reste sous le plafond, et l'appelant apprend qu'il est atteint —
 * c'est lui qui accorde le Kit ou le forfait. L'utilisateur ne paie ainsi jamais plus que l'offre
 * complète, sans avoir eu à la choisir.
 *
 * **Les anciens crédits.** Les crédits iBusiness restants sont convertis en francs (13 F le crédit)
 * au premier accès au portefeuille : la bascule se fait toute seule, sans script ni perte.
 */

export interface CapRef {
  /** `kit:<projet>`, `croissance:2026-10`, `createur:2026-10`. */
  key: string;
  /** Montant au-delà duquel tout est inclus. */
  capXaf: number;
}

export interface SpendInput {
  priceXaf: number;
  /** Ce qui est acheté, lisible au relevé. */
  label: string;
  /** Action technique (barème historique, analyse). */
  action: string;
  projectId?: string;
  element?: string;
  feature?: string;
  cap?: CapRef;
  /** Vrai : prix ferme, aucune promotion (rare : régularisations, tests). */
  skipPromotions?: boolean;
  /**
   * Plafond du montant dû APRÈS promotions (premier achat à 1 crédit) : une promotion ne peut que le
   * baisser encore, jamais s'y ajouter pour tomber sous un crédit.
   */
  maxDueXaf?: number;
  /** Ne pas consommer les crédits de programme (achat que le programme ne doit pas payer). */
  skipPrograms?: boolean;
}

/** La remise appliquée à un débit, pour que l'appelant puisse l'afficher. */
export interface SpendPromotion {
  originalXaf: number;
  discountXaf: number;
  promotionIds: string[];
  free: boolean;
}

export type SpendResult =
  | {
      allowed: true;
      /** Montant réellement débité (moins que le prix quand le plafond l'absorbe). */
      chargedXaf: number;
      balanceXaf: number;
      ledgerEntryId?: string;
      /** Vrai quand ce paiement atteint (ou avait déjà atteint) le plafond. */
      capReached: boolean;
      promotion?: SpendPromotion;
      /** Part payée par des crédits de programme (incluse dans `chargedXaf`). */
      programXaf?: number;
    }
  | {
      allowed: false;
      chargedXaf: 0;
      balanceXaf: number;
      /** Ce qui manque au portefeuille pour cet achat. */
      missingXaf: number;
      /** Montant qui aurait été débité. */
      dueXaf: number;
    };

export class WalletService {
  /** Solde en francs, après conversion éventuelle des anciens crédits. */
  async balance(userId: string): Promise<number> {
    await this.convertLegacyCredits(userId);
    return creditLedgerService.getBalance(userId, WALLET_ACCOUNT);
  }

  /**
   * Convertit les crédits iBusiness restants en francs.
   *
   * Idempotent : le solde de crédits passe à zéro dans la même opération, une seconde conversion
   * ne trouve plus rien à convertir. Les crédits iCode ne sont PAS convertis : ils deviennent des
   * modifications incluses (1 crédit = 1 modification), ce qui est plus généreux pour leur
   * détenteur.
   */
  async convertLegacyCredits(userId: string): Promise<number> {
    try {
      const credits = await creditLedgerService.getBalance(userId, 'business');
      if (credits <= 0) return 0;

      const debit = await creditLedgerService.debit(userId, 'business', credits, {
        action: 'conversion',
        reason: 'conversion',
        note: `Conversion en francs : ${credits} crédits × ${LEGACY_CREDIT_XAF} F`,
      });
      if (!debit.allowed) return 0;

      const amount = credits * LEGACY_CREDIT_XAF;
      await creditLedgerService.grant(userId, WALLET_ACCOUNT, amount, 'conversion', {
        note: `${credits} crédits iBusiness convertis (${LEGACY_CREDIT_XAF} F le crédit)`,
      });
      logger.info('wallet.legacy_converted', { event: 'wallet.legacy_converted', userId, credits, amountXaf: amount });
      return amount;
    } catch (error: any) {
      logger.error(`wallet.legacy_conversion_failed: ${error.message}`, { event: 'wallet.legacy_conversion_failed', userId });
      return 0;
    }
  }

  /** Recharge, bonus de palier compris. Renvoie le solde après recharge. */
  async topUp(userId: string, amountXaf: number, context: LedgerContext = {}): Promise<{ balanceXaf: number; bonusXaf: number }> {
    let balanceXaf = await creditLedgerService.grant(userId, WALLET_ACCOUNT, amountXaf, 'topup', {
      ...context,
      note: context.note ?? `Recharge de ${amountXaf} F`,
    });
    const tierBonusXaf = topupBonusXaf(amountXaf);
    if (tierBonusXaf > 0) {
      balanceXaf = await creditLedgerService.grant(userId, WALLET_ACCOUNT, tierBonusXaf, 'bonus', {
        ...context,
        // Bonus et promotions : 12 mois (D23) ; les crédits achetés n'expirent jamais.
        expiresAt: bonusExpiry(),
        note: `Bonus de recharge (+${tierBonusXaf} F)`,
      });
    }
    // Promotions : un bonus de recharge de campagne ou de coupon, écrit à part lui aussi.
    const promo = await promotionService.topupBonus(userId, amountXaf);
    if (promo.bonusXaf > 0) {
      balanceXaf = await creditLedgerService.grant(userId, WALLET_ACCOUNT, promo.bonusXaf, 'bonus', {
        ...context,
        // Bonus et promotions : 12 mois (D23) ; les crédits achetés n'expirent jamais.
        expiresAt: bonusExpiry(),
        note: `Bonus ${promo.promotion?.name ?? 'promotion'} (+${promo.bonusXaf} F)`,
      });
    }
    // Idem Builders : un bonus de plus, cumulable avec le palier, écrit à part
    // pour que le relevé dise d'où vient chaque franc.
    const builderBonusXaf = (await isActiveBuilder(userId)) ? builderTopupBonusXaf(amountXaf) : 0;
    if (builderBonusXaf > 0) {
      balanceXaf = await creditLedgerService.grant(userId, WALLET_ACCOUNT, builderBonusXaf, 'bonus', {
        ...context,
        // Bonus et promotions : 12 mois (D23) ; les crédits achetés n'expirent jamais.
        expiresAt: bonusExpiry(),
        note: `Bonus Idem Builders (+${builderBonusXaf} F)`,
      });
    }
    return { balanceXaf, bonusXaf: tierBonusXaf + builderBonusXaf + promo.bonusXaf };
  }

  /** Versement au portefeuille hors paiement (geste commercial, code, remboursement de commande). */
  async credit(userId: string, amountXaf: number, reason: 'bonus' | 'topup' | 'refund', context: LedgerContext = {}): Promise<number> {
    if (reason === 'refund') return creditLedgerService.refundDebit(userId, WALLET_ACCOUNT, amountXaf, context);
    return creditLedgerService.grant(userId, WALLET_ACCOUNT, amountXaf, reason, context);
  }

  /** Ce qui a déjà été payé sous un plafond. */
  async spentUnderCap(userId: string, capKey: string): Promise<number> {
    // Ce qu'un programme a payé compte sous le plafond comme ce que le portefeuille a payé.
    return creditLedgerService.spentUnderCapPaid(userId, capKey);
  }

  /**
   * Débite un achat, en tenant compte de son plafond.
   *
   * Sous plafond, on ne débite que ce qui reste : un projet dont le Kit est déjà payé ne coûte
   * plus rien. La lecture de ce qui a été payé et le débit ne sont pas une seule opération
   * atomique ; deux achats concurrents sur le même plafond peuvent donc le dépasser d'au plus
   * un achat. Le prix d'un livrable étant inférieur au plafond, l'écart reste borné et visible
   * au relevé.
   */
  async spend(userId: string, input: SpendInput): Promise<SpendResult> {
    await this.convertLegacyCredits(userId);

    // Promotions : le prix remisé, la remise réservée (limites comptées) avant le débit.
    const reservation = input.skipPromotions
      ? null
      : await promotionService.reserveForSpend(userId, { action: input.action, feature: input.feature, priceXaf: input.priceXaf, projectId: input.projectId });
    const promo = reservation?.price;
    const promotion: SpendPromotion | undefined = promo
      ? { originalXaf: promo.originalXaf, discountXaf: promo.discountXaf, promotionIds: promo.applied.map((entry) => entry.id), free: promo.free }
      : undefined;

    // Sous plafond, une remise proportionnelle réduit le plafond dans la même proportion (sinon le
    // client paierait le plein plafond en plus d'achats remisés) ; un achat rendu gratuit ne
    // compte pas pour le plafond (il n'accorde ni Kit ni forfait par ricochet).
    let cap = input.cap;
    if (promo && cap) {
      if (promo.finalXaf === 0) cap = undefined;
      else if (promo.proportional && promo.originalXaf > 0) cap = { ...cap, capXaf: Math.round((cap.capXaf * promo.finalXaf) / promo.originalXaf) };
    }

    let due = Math.max(0, Math.round(promo ? promo.finalXaf : input.priceXaf));
    // Un prix en crédits entiers reste en crédits entiers une fois remisé (arrondi en faveur du client).
    if (promo && promo.originalXaf % CREDIT_UNITS === 0) due = Math.floor(due / CREDIT_UNITS) * CREDIT_UNITS;
    if (input.maxDueXaf !== undefined) due = Math.min(due, Math.max(0, Math.round(input.maxDueXaf)));
    let spentBefore = 0;
    if (cap) {
      spentBefore = await this.spentUnderCap(userId, cap.key);
      due = Math.min(due, Math.max(0, cap.capXaf - spentBefore));
    }

    const capReached = Boolean(cap && spentBefore + due >= cap.capXaf);

    if (due === 0) {
      if (reservation) await promotionService.commit(reservation, 0);
      return { allowed: true, chargedXaf: 0, balanceXaf: await creditLedgerService.getBalance(userId, WALLET_ACCOUNT), capReached, promotion };
    }

    const context = {
      action: input.action,
      projectId: input.projectId,
      element: input.element,
      feature: input.feature,
      note: promotion ? `${input.label} (remise ${promotion.discountXaf} F)` : input.label,
      capKey: cap?.key,
    };

    // Les crédits de programme d'abord (le programme qui expire le plus tôt), le portefeuille pour le reste.
    const programDebits = input.skipPrograms ? [] : await programService.take(userId, due, { action: input.action, feature: input.feature }, context);
    const programXaf = programDebits.reduce((sum, d) => sum + d.amountXaf, 0);
    const walletDue = due - programXaf;

    if (walletDue <= 0) {
      if (reservation) await promotionService.commit(reservation, due, programDebits[0]?.ledgerEntryId);
      return { allowed: true, chargedXaf: due, balanceXaf: await creditLedgerService.getBalance(userId, WALLET_ACCOUNT), ledgerEntryId: programDebits[0]?.ledgerEntryId, capReached, promotion, programXaf };
    }

    const result = await creditLedgerService.debit(userId, WALLET_ACCOUNT, walletDue, context);

    if (!result.allowed) {
      // Rien n'est payé à moitié : ce qui avait été pris aux programmes leur revient.
      await programService.release(userId, programDebits, context);
      if (reservation) await promotionService.release(reservation);
      return { allowed: false, chargedXaf: 0, balanceXaf: result.balance, missingXaf: walletDue - result.balance, dueXaf: due };
    }
    if (reservation) await promotionService.commit(reservation, due, result.ledgerEntryId);
    return { allowed: true, chargedXaf: due, balanceXaf: result.balance, ledgerEntryId: result.ledgerEntryId, capReached, promotion, ...(programXaf > 0 ? { programXaf } : {}) };
  }

  /**
   * Restitue un débit (génération en échec, commande refusée). La clé de plafond est reprise :
   * ce qui est restitué ne compte plus comme payé sous ce plafond.
   */
  async refund(userId: string, amountXaf: number, context: LedgerContext & { action: string }): Promise<number> {
    if (amountXaf <= 0) return creditLedgerService.getBalance(userId, WALLET_ACCOUNT);
    return creditLedgerService.refundDebit(userId, WALLET_ACCOUNT, amountXaf, {
      ...context,
      note: context.note ?? 'Génération en échec — montant restitué',
    });
  }

  /** Relevé du portefeuille (et des comptes prépayés), du plus récent au plus ancien. */
  async statement(userId: string, limit = 100): Promise<Record<string, unknown>[]> {
    return creditLedgerService.getStatement(userId, WALLET_ACCOUNT, limit);
  }
}

export const walletService = new WalletService();
export default walletService;
