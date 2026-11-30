import mongoose, { Document, Schema } from 'mongoose';

/**
 * Un lot de crédits du portefeuille, par origine et par échéance (plan du 29/11/2026, fichier 17, décision D23) :
 * les crédits achetés n'expirent jamais ; les bonus et les promotions expirent au bout de 12 mois.
 *
 * Les lots disent CE QUI RESTE de chaque entrée. Le solde, lui, reste celui de `credit_balances` : un solde
 * antérieur aux lots (sans lot) compte comme acheté, donc sans échéance.
 */
export type CreditLotOrigin = 'purchase' | 'bonus' | 'conversion' | 'refund' | 'gift';

export interface CreditLotModel {
  userId: string;
  account: 'wallet';
  origin: CreditLotOrigin;
  amount: number;
  remaining: number;
  expiresAt?: Date;
  expiredAt?: Date;
  createdAt?: Date;
}

export interface CreditLotDocument extends CreditLotModel, Document {}

const CreditLotSchema = new Schema<CreditLotDocument>(
  {
    userId: { type: String, required: true },
    account: { type: String, required: true, default: 'wallet' },
    origin: { type: String, required: true },
    amount: { type: Number, required: true },
    remaining: { type: Number, required: true },
    expiresAt: { type: Date },
    expiredAt: { type: Date },
  },
  { timestamps: true, collection: 'credit_lots' }
);
CreditLotSchema.index({ userId: 1, remaining: 1, expiresAt: 1 });
CreditLotSchema.index({ expiresAt: 1, remaining: 1 });

export const CreditLot = mongoose.model<CreditLotDocument>('CreditLot', CreditLotSchema);
