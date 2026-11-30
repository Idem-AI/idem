/**
 * Les lots du portefeuille (plan du 29/11/2026, fichier 17, D23) — tenus par le grand livre, jamais à la main.
 *
 *   - Chaque entrée au portefeuille crée un lot : achat, bonus, conversion, restitution, geste.
 *   - Une dépense prend d'abord les lots qui expirent le plus tôt (les bonus), puis les autres, du plus ancien au plus
 *     récent ; au-delà, le solde antérieur aux lots (compté comme acheté).
 *   - À l'échéance, seul CE QUI RESTE du lot expire : un bonus déjà dépensé n'enlève rien, et un crédit acheté
 *     n'expire jamais.
 */
import logger from '../../config/logger';
import { CreditLot, type CreditLotOrigin } from '../../schemas/creditLot.schema';

/** Validité d'un bonus ou d'une promotion versés au portefeuille (D23). */
export const BONUS_VALIDITY_MONTHS = 12;

export function bonusExpiry(from = new Date()): Date {
  const d = new Date(from);
  d.setMonth(d.getMonth() + BONUS_VALIDITY_MONTHS);
  return d;
}

/** L'origine d'un lot d'après le motif inscrit au grand livre. */
export function lotOrigin(reason: string): CreditLotOrigin {
  if (reason === 'topup' || reason === 'recharge') return 'purchase';
  if (reason === 'bonus' || reason === 'loyalty_bonus') return 'bonus';
  if (reason === 'conversion') return 'conversion';
  if (reason === 'refund') return 'refund';
  return 'gift';
}

export async function addLot(userId: string, amount: number, origin: CreditLotOrigin, expiresAt?: Date): Promise<void> {
  if (amount <= 0) return;
  try {
    await CreditLot.create({ userId, account: 'wallet', origin, amount, remaining: amount, ...(expiresAt ? { expiresAt } : {}) });
  } catch (error: any) {
    // Le solde est déjà juste ; un lot manquant compte comme acheté (sans échéance), en faveur du client.
    logger.error(`billing.lot_write_failed: ${error.message}`, { event: 'billing.lot_write_failed', origin, amount });
  }
}

/** Prend `amount` sur les lots, l'échéance la plus proche d'abord. Ce qui dépasse vient du solde sans lot. */
export async function consumeLots(userId: string, amount: number): Promise<void> {
  let left = amount;
  try {
    const expiring = await CreditLot.find({ userId, account: 'wallet', remaining: { $gt: 0 }, expiresAt: { $exists: true } }).sort({ expiresAt: 1, createdAt: 1 }).limit(200);
    const lasting = await CreditLot.find({ userId, account: 'wallet', remaining: { $gt: 0 }, expiresAt: { $exists: false } }).sort({ createdAt: 1 }).limit(200);
    for (const lot of [...expiring, ...lasting]) {
      if (left <= 0) break;
      const take = Math.min(left, lot.remaining);
      const r = await CreditLot.updateOne({ _id: lot._id, remaining: { $gte: take } }, { $inc: { remaining: -take } });
      if (r.modifiedCount) left -= take;
    }
  } catch (error: any) {
    logger.error(`billing.lot_consume_failed: ${error.message}`, { event: 'billing.lot_consume_failed', amount });
  }
}

/** Les lots arrivés à échéance avec un reste : à retirer du solde par le grand livre. */
export async function dueLots(now = new Date(), limit = 500) {
  return CreditLot.find({ account: 'wallet', remaining: { $gt: 0 }, expiresAt: { $lte: now }, expiredAt: { $exists: false } }).limit(limit);
}

/** Ce que les comptes peuvent encore dépenser, par origine (passif suivi dans admin-console). */
export async function liabilityByOrigin(): Promise<Record<string, number>> {
  const rows = await CreditLot.aggregate<{ _id: string; total: number }>([{ $match: { remaining: { $gt: 0 } } }, { $group: { _id: '$origin', total: { $sum: '$remaining' } } }]);
  return Object.fromEntries(rows.map((r) => [r._id, r.total]));
}
