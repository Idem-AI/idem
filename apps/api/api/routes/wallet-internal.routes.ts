/**
 * PASSERELLE INTERNE DU PORTEFEUILLE — `/internal/wallet/*`, par clé de service (`INTERNAL_API_KEY`).
 *
 * Un service sans portefeuille à lui (offre aux organisations) fait payer un achat depuis le portefeuille IDEM de
 * l'utilisateur, en francs, aux règles de la plateforme (le mobile money ne vend que la recharge). Prix ferme : ni
 * promotion ni crédits de programme (un programme ne paie pas l'achat d'un autre programme).
 *
 *   POST charge    { userId, reference, amountXaf, label, service }   IDEMPOTENT par `reference`
 *   POST refund    { userId, chargeReference, refundReference, amountXaf, note? }
 *   GET  account?userId=   solde du portefeuille
 */
import { Request, Response, Router } from 'express';
import logger from '../config/logger';
import { verifyApiKey } from '../middleware/verifyApiKey';
import { paymentRequiredBody } from '../middleware/billing.middleware';
import { ServiceCharge } from '../schemas/service-charge.schema';
import { entitlementsService } from '../services/billing/entitlements.service';
import { walletService } from '../services/billing/wallet.service';
import { CREDIT_UNITS } from '../models/offer.model';

const router = Router();

const MAX_CHARGE_XAF = 10_000_000;
const STALE_PENDING_MS = 2 * 60_000;
/** Les services admis, et ce qu'ils inscrivent au relevé. */
const SERVICES: Record<string, { action: string; feature: string }> = {
  institutional: { action: 'institutional_pack', feature: 'institutional' },
};

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

const route =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response): void => {
    fn(req, res).catch((error: Error) => {
      logger.error('wallet_gateway.failed', { event: 'wallet_gateway.failed', path: req.path, error });
      if (!res.headersSent) res.status(502).json({ error: 'upstream_failed', message: error.message });
    });
  };

router.use(verifyApiKey);

router.post(
  '/charge',
  route(async (req, res) => {
    const userId = text(req.body?.userId, 128);
    const reference = text(req.body?.reference, 120);
    const label = text(req.body?.label, 120);
    const service = SERVICES[text(req.body?.service, 40)];
    const amountXaf = req.body?.amountXaf;
    if (!userId || !reference || !label || !service || typeof amountXaf !== 'number' || !Number.isInteger(amountXaf) || amountXaf <= 0 || amountXaf > MAX_CHARGE_XAF || amountXaf % CREDIT_UNITS !== 0) {
      res.status(400).json({ error: 'invalid_charge' });
      return;
    }

    // La référence est réservée AVANT le débit : deux appels simultanés ne débitent qu'une fois.
    let claim;
    try {
      claim = await ServiceCharge.create({ reference, service: req.body.service, userId, amountXaf, status: 'pending' });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const existing = await ServiceCharge.findOne({ reference }).lean();
      if (!existing || existing.userId !== userId || existing.amountXaf !== amountXaf) {
        res.status(409).json({ error: 'reference_conflict', message: 'Cette référence a déjà servi pour un autre débit.' });
        return;
      }
      if (existing.status === 'charged') {
        res.json({ charged: true, chargedXaf: existing.amountXaf, balanceXaf: await walletService.balance(userId), ledgerEntryId: existing.ledgerEntryId, replayed: true });
        return;
      }
      const stale = Date.now() - new Date(existing.updatedAt).getTime() > STALE_PENDING_MS;
      if (stale) logger.error('wallet_gateway.charge_in_doubt', { event: 'wallet_gateway.charge_in_doubt', alert: 'critical', reference, userId, amountXaf });
      res.status(409).json({ error: stale ? 'charge_in_doubt' : 'charge_in_progress', message: 'Ce paiement est déjà en cours de traitement.' });
      return;
    }

    const spend = await walletService.spend(userId, { priceXaf: amountXaf, label, action: service.action, feature: service.feature, element: reference, skipPromotions: true, skipPrograms: true });
    if (!spend.allowed) {
      await ServiceCharge.deleteOne({ _id: claim._id, status: 'pending' });
      res.status(402).json(await paymentRequiredBody({ action: service.action, label, priceXaf: spend.dueXaf, balanceXaf: spend.balanceXaf, missingXaf: spend.missingXaf }));
      return;
    }
    await ServiceCharge.updateOne({ _id: claim._id }, { status: 'charged', ledgerEntryId: spend.ledgerEntryId });
    await entitlementsService.invalidate(userId);
    res.json({ charged: true, chargedXaf: spend.chargedXaf, balanceXaf: spend.balanceXaf, ledgerEntryId: spend.ledgerEntryId });
  })
);

router.post(
  '/refund',
  route(async (req, res) => {
    const userId = text(req.body?.userId, 128);
    const chargeReference = text(req.body?.chargeReference, 120);
    const refundReference = text(req.body?.refundReference, 160);
    const amountXaf = req.body?.amountXaf;
    if (!userId || !chargeReference || !refundReference || typeof amountXaf !== 'number' || !Number.isInteger(amountXaf) || amountXaf <= 0) {
      res.status(400).json({ error: 'invalid_refund' });
      return;
    }
    const charge = await ServiceCharge.findOne({ reference: chargeReference, userId, status: 'charged' }).lean();
    if (!charge) {
      res.status(404).json({ error: 'charge_not_found' });
      return;
    }
    if (charge.refunds.some((r) => r.reference === refundReference)) {
      res.json({ ok: true, refunded: false, replayed: true, balanceXaf: await walletService.balance(userId) });
      return;
    }
    const reserved = await ServiceCharge.findOneAndUpdate(
      { _id: charge._id, 'refunds.reference': { $ne: refundReference }, refundedXaf: { $lte: charge.amountXaf - amountXaf } },
      { $inc: { refundedXaf: amountXaf }, $push: { refunds: { reference: refundReference, amountXaf, at: new Date() } } },
      { new: true }
    ).lean();
    if (!reserved) {
      res.status(409).json({ error: 'refund_exceeds_charge', message: 'Cette restitution dépasserait le montant payé.' });
      return;
    }
    const service = SERVICES[charge.service] ?? SERVICES.institutional;
    let balanceXaf: number;
    try {
      balanceXaf = await walletService.refund(userId, amountXaf, { action: `${service.action}_refund`, feature: service.feature, note: text(req.body?.note, 160) || 'Achat annulé — montant restitué' });
    } catch (error) {
      await ServiceCharge.updateOne({ _id: charge._id }, { $inc: { refundedXaf: -amountXaf }, $pull: { refunds: { reference: refundReference } } });
      throw error;
    }
    await entitlementsService.invalidate(userId);
    res.json({ ok: true, refunded: true, balanceXaf });
  })
);

router.get(
  '/account',
  route(async (req, res) => {
    const userId = text(req.query.userId, 128);
    if (!userId) {
      res.status(400).json({ error: 'user_required' });
      return;
    }
    res.json({ balanceXaf: await walletService.balance(userId) });
  })
);

export default router;
