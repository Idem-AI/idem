import { Request, Response, Router } from 'express';
import logger from '../config/logger';
import { verifyApiKey } from '../middleware/verifyApiKey';
import { programService } from '../services/billing/program.service';
import { PROMO_SERVICE_KEYS } from '../../../../packages/shared-promotions/src/items';
import type { PromoService } from '../../../../packages/shared-promotions/src/model';

/**
 * Crédits de programme, par clé de service (`INTERNAL_API_KEY`) : le panel admin-console et l'offre institutionnelle
 * privée créent un programme, attribuent des crédits à ses bénéficiaires et lisent son bilan agrégé.
 *
 *   PUT  /internal/programs/:id            créer ou mettre à jour (nom, sponsor, services, fin, plafond)
 *   POST /internal/programs/:id/cancel      plus aucune attribution (les soldes restent jusqu'à la fin)
 *   POST /internal/programs/:id/grants      { grants: [{ userId | email, amountXaf }], by, note? }
 *   GET  /internal/programs/:id/report      attribué, consommé, expiré, restant, nombre de bénéficiaires
 *   GET  /internal/programs/balances/:uid   les soldes de programme d'un utilisateur
 */
export const programsInternalRoutes = Router();

const fail = (res: Response, error: unknown, status = 400) => {
  const message = error instanceof Error ? error.message : String(error);
  if (status >= 500) logger.error('programs.failed', { event: 'programs.failed', message });
  res.status(status).json({ success: false, message });
};

programsInternalRoutes.get('/balances/:uid', verifyApiKey, async (req: Request, res: Response) => {
  try {
    res.json({ success: true, data: await programService.balances(String(req.params.uid)) });
  } catch (error) {
    fail(res, error, 500);
  }
});

programsInternalRoutes.put('/:id', verifyApiKey, async (req: Request, res: Response) => {
  const body = req.body ?? {};
  const services = Array.isArray(body.services) ? body.services.filter((s: unknown): s is PromoService => typeof s === 'string' && (PROMO_SERVICE_KEYS as string[]).includes(s)) : [];
  if (typeof body.name !== 'string' || typeof body.sponsor !== 'string' || typeof body.endsAt !== 'string' || typeof body.by !== 'string') {
    fail(res, new Error('name, sponsor, endsAt (ISO) et by sont requis.'));
    return;
  }
  try {
    const program = await programService.upsert({
      programId: String(req.params.id),
      name: body.name.slice(0, 200),
      sponsor: body.sponsor.slice(0, 200),
      services,
      endsAt: new Date(body.endsAt),
      budgetXaf: typeof body.budgetXaf === 'number' ? body.budgetXaf : 0,
      createdBy: body.by.slice(0, 200),
    });
    res.json({ success: true, data: program });
  } catch (error) {
    fail(res, error);
  }
});

programsInternalRoutes.post('/:id/cancel', verifyApiKey, async (req: Request, res: Response) => {
  const ok = await programService.cancel(String(req.params.id));
  res.status(ok ? 200 : 404).json({ success: ok });
});

programsInternalRoutes.post('/:id/grants', verifyApiKey, async (req: Request, res: Response) => {
  const grants = Array.isArray(req.body?.grants) ? req.body.grants : [];
  const by = typeof req.body?.by === 'string' ? req.body.by.slice(0, 200) : '';
  if (!by || grants.length === 0) {
    fail(res, new Error('grants (non vide) et by sont requis.'));
    return;
  }
  try {
    const clean = grants
      .map((g: { userId?: unknown; email?: unknown; amountXaf?: unknown }) => ({
        userId: typeof g.userId === 'string' ? g.userId : undefined,
        email: typeof g.email === 'string' ? g.email : undefined,
        amountXaf: typeof g.amountXaf === 'number' ? g.amountXaf : 0,
      }))
      .filter((g: { userId?: string; email?: string }) => g.userId || g.email);
    res.json({ success: true, data: await programService.grant(String(req.params.id), clean, { by, note: typeof req.body?.note === 'string' ? req.body.note.slice(0, 300) : undefined }) });
  } catch (error) {
    fail(res, error);
  }
});

programsInternalRoutes.get('/:id/report', verifyApiKey, async (req: Request, res: Response) => {
  try {
    const report = await programService.report(String(req.params.id));
    if (!report) {
      res.status(404).json({ success: false, message: 'Programme introuvable.' });
      return;
    }
    res.json({ success: true, data: report });
  } catch (error) {
    fail(res, error, 500);
  }
});
