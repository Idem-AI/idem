import mongoose, { Document, Schema } from 'mongoose';

/**
 * Les débits demandés par un service interne (`/internal/wallet/*`), un par RÉFÉRENCE. Même rôle que
 * `idomain_charges` : une référence n'est débitée qu'une fois, une restitution n'est rendue qu'une fois, jamais plus
 * que le débit.
 */
export interface ServiceChargeDocument extends Document {
  reference: string;
  service: string;
  userId: string;
  amountXaf: number;
  status: 'pending' | 'charged';
  ledgerEntryId?: string;
  refundedXaf: number;
  refunds: { reference: string; amountXaf: number; at: Date }[];
  createdAt: Date;
  updatedAt: Date;
}

const ServiceChargeSchema = new Schema<ServiceChargeDocument>(
  {
    reference: { type: String, required: true, unique: true },
    service: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    amountXaf: { type: Number, required: true },
    status: { type: String, required: true, default: 'pending' },
    ledgerEntryId: { type: String },
    refundedXaf: { type: Number, required: true, default: 0 },
    refunds: [{ reference: { type: String, required: true }, amountXaf: { type: Number, required: true }, at: { type: Date, required: true }, _id: false }],
  },
  { timestamps: true, collection: 'service_charges' }
);

export const ServiceCharge = mongoose.model<ServiceChargeDocument>('ServiceCharge', ServiceChargeSchema);
