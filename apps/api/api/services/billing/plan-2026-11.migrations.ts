/**
 * Migrations de données du plan du 29/11/2026 (crédits, prix ÷ 2,5, hébergement au mois et à l'année).
 * Chacune ne s'exécute qu'une fois pour toute la plateforme (`billingSettingsService.runOnce`).
 */
import logger from '../../config/logger';
import { CREDIT_UNITS, WALLET_ACCOUNT } from '../../models/offer.model';
import { CreditBalance } from '../../schemas/payment.schema';
import { PricingOverride } from '../../schemas/pricingOverride.schema';
import { billingSettingsService } from './billing-settings.service';
import { creditLedgerService } from './credit-ledger.service';

/** Prix des offres AVANT la division par 2,5 : une surcharge du panel égale à l'un d'eux n'était pas un choix. */
const PRE_DIVISION_DEFAULTS: Record<string, number> = {
  'offer-deliverable-logo_brand': 1500, 'offer-deliverable-business_plan': 2000, 'offer-deliverable-pitch_deck': 1000,
  'offer-deliverable-legal_kit': 1500, 'offer-deliverable-financial_forecast': 1000, 'offer-deliverable-business_card': 500,
  'offer-kit-cap': 2500, 'offer-signature': 1000, 'offer-edit': 100, 'offer-relayout-business_plan': 500, 'offer-relayout-pitch_deck': 300,
  'offer-comm-flyer': 100, 'offer-comm-ai_visual': 100, 'offer-comm-carousel': 200, 'offer-comm-motion_video': 300,
  'offer-comm-motion_video_rerender': 100, 'offer-comm-editorial_calendar': 500, 'offer-comm-communication_plan': 500,
  'offer-comm-communication_strategy': 1000, 'offer-pass-croissance-month': 3000, 'offer-pass-croissance-year': 30000,
  'offer-pass-entreprise-month': 7500, 'offer-pass-entreprise-year': 75000, 'offer-pass-createur-month': 2000,
  'offer-pass-createur-year': 20000, 'offer-pack-lancement': 5000, 'offer-pack-lancement_domaine': 9900, 'offer-pack-a_plusieurs': 20000,
  'offer-icode-project-pass': 1000, 'offer-icode-modification': 25, 'offer-icode-premium': 75, 'offer-icode-pack-100': 2000,
  'offer-deploy-team': 1500, 'offer-sim-run': 2500, 'offer-sim-report': 2000, 'offer-sim-rerun': 500, 'offer-sim-deep': 9500,
};

/** Les surcharges qui figeraient un prix d'avant, et celles des codes retirés (compteurs au jour). */
async function retireStaleOfferOverrides(): Promise<void> {
  const overrides = await PricingOverride.find({ productCode: /^offer-/ }).lean();
  let removed = 0;
  for (const override of overrides as Array<{ _id: unknown; productCode: string; country?: string | null; field: string; value: number }>) {
    const retiredCode = /^offer-meter-(?!.*-(month|year)$)/.test(override.productCode);
    const stalePrice = !override.country && override.field === 'priceXaf' && PRE_DIVISION_DEFAULTS[override.productCode] === override.value;
    if (retiredCode || stalePrice) {
      await PricingOverride.deleteOne({ _id: override._id });
      removed += 1;
    }
  }
  logger.info('billing.stale_overrides_removed', { event: 'billing.stale_overrides_removed', removed });
}

/** Chaque solde est arrondi au crédit SUPÉRIEUR, en faveur de l'utilisateur (au plus 24 unités par compte). */
async function roundBalancesToCredits(): Promise<void> {
  const balances = await CreditBalance.find({ engine: WALLET_ACCOUNT, balance: { $gt: 0 } }).lean();
  let adjusted = 0;
  for (const row of balances as Array<{ userId: string; balance: number }>) {
    const remainder = row.balance % CREDIT_UNITS;
    if (remainder === 0) continue;
    await creditLedgerService.grant(row.userId, WALLET_ACCOUNT, CREDIT_UNITS - remainder, 'manual_adjustment', {
      action: 'credits_rounding',
      note: 'Passage aux crédits : solde arrondi au crédit supérieur',
    });
    adjusted += 1;
  }
  logger.info('billing.balances_rounded', { event: 'billing.balances_rounded', adjusted });
}

export async function runPlan202611Migrations(): Promise<void> {
  await billingSettingsService.runOnce('2026-11-29-retire-pre-division-overrides', retireStaleOfferOverrides);
  await billingSettingsService.runOnce('2026-11-29-round-balances-to-credits', roundBalancesToCredits);
}
