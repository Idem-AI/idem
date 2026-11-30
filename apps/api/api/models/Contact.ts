export interface Contact {
  id: string;
  name: string;
  email: string;
  company?: string;
  subject: string;
  message: string;
  /** Adresse du site signalé (sujet `report`). */
  site?: string;
  status: 'new' | 'read' | 'replied' | 'closed';
  createdAt: Date;
  updatedAt: Date;
  ipAddress?: string;
  userAgent?: string;
}

export interface CreateContactRequest {
  name: string;
  email: string;
  company?: string;
  subject: string;
  message: string;
  /** Adresse du site signalé (sujet `report`), envoyée par le bouton « Signaler ce site ». */
  site?: string;
}

export interface ContactResponse {
  success: boolean;
  message: string;
  contactId?: string;
}

export const CONTACT_SUBJECTS = [
  'general',
  'demo',
  'enterprise',
  'partnership',
  'support',
  'billing',
  /** Un site hébergé gratuitement (Graine) signalé par un visiteur : contenu trompeur, hameçonnage, abus. */
  'report',
] as const;
