import mongoose, { Document, Schema } from 'mongoose';

/**
 * Un site signalé par un visiteur (bouton « Signaler ce site » des sites gratuits Graine, ou formulaire de
 * contact, sujet `report`). Le panel admin-console traite la file : examen, mise en veille, clôture.
 */
export interface SiteReportModel {
  reportId: string;
  /** Adresse du site signalé, telle que le bouton l'a envoyée (`monsite.ideploy.site`). */
  site: string | null;
  email: string;
  name: string;
  message: string;
  status: 'new' | 'reviewing' | 'taken_down' | 'dismissed';
  /** Application iDeploy retrouvée pour cette adresse, quand le panel l'a identifiée. */
  appUuid?: string;
  decidedBy?: string;
  decidedAt?: Date;
  decisionNote?: string;
  ipAddress?: string;
  createdAt?: Date;
}

export interface SiteReportDocument extends SiteReportModel, Document {}

const SiteReportSchema = new Schema<SiteReportDocument>(
  {
    reportId: { type: String, required: true, unique: true },
    site: { type: String, default: null },
    email: { type: String, required: true },
    name: { type: String, required: true },
    message: { type: String, required: true },
    status: { type: String, required: true, default: 'new' },
    appUuid: { type: String },
    decidedBy: { type: String },
    decidedAt: { type: Date },
    decisionNote: { type: String },
    ipAddress: { type: String },
  },
  { timestamps: true, collection: 'site_reports' }
);
SiteReportSchema.index({ status: 1, createdAt: -1 });

export const SiteReport = mongoose.model<SiteReportDocument>('SiteReport', SiteReportSchema);
