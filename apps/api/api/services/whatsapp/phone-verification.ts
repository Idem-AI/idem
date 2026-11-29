/**
 * Un compte dont le numéro de téléphone est vérifié : il a recopié dans IDEM le code reçu par WhatsApp
 * (`WhatsappLink` actif), et un numéro n'est lié qu'à un seul compte (index unique `one_active_link_per_phone`).
 *
 * C'est la condition de l'hébergement gratuit Graine (plan du 29/11/2026, fichier 16 § 6) : 5 sites par compte
 * vérifié, un compte par numéro, pour qu'on ne puisse pas ouvrir 100 comptes pour 500 sites.
 */
import { WhatsappLink } from '../../schemas/whatsapp.schema';

export async function isPhoneVerified(userId: string): Promise<boolean> {
  return Boolean(await WhatsappLink.exists({ userId, status: 'active' }));
}
