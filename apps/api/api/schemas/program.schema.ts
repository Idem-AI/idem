import mongoose, { Document, Schema } from 'mongoose';
import type { PromoService } from '../../../../packages/shared-promotions/src/model';

/**
 * Un programme qui offre des crédits IDEM à ses bénéficiaires (lauréats d'une compétition, cohorte d'incubateur,
 * partenaire). Le solde de chaque bénéficiaire vit au grand livre, compte `programme:<programId>` ; ce document
 * dit seulement ce que le programme couvre et jusqu'à quand.
 */
export interface ProgramModel {
  /** Identifiant lisible, stable (`poesam-2027`). */
  programId: string;
  name: string;
  /** Qui offre : affiché au bénéficiaire (« Offert par POESAM »). */
  sponsor: string;
  /** Services couverts (`idem`, `communication`, `icode`…) ; vide = tous. */
  services: PromoService[];
  /** Fin de la convention : les crédits non utilisés expirent à cette date, rien n'est retiré avant. */
  endsAt: Date;
  /** `cancelled` : plus aucune attribution ; les soldes déjà attribués restent valables jusqu'à `endsAt`. */
  status: 'active' | 'cancelled';
  /** Plafond des attributions, en unités (0 = sans plafond). */
  budgetXaf: number;
  createdBy: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProgramDocument extends ProgramModel, Document {}

const ProgramSchema = new Schema<ProgramDocument>(
  {
    programId: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    sponsor: { type: String, required: true },
    services: { type: [String], default: [] },
    endsAt: { type: Date, required: true },
    status: { type: String, required: true, default: 'active' },
    budgetXaf: { type: Number, required: true, default: 0 },
    createdBy: { type: String, required: true },
  },
  { timestamps: true, collection: 'programs' }
);

export const Program = mongoose.model<ProgramDocument>('Program', ProgramSchema);
