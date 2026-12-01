import compression from 'compression';
import type { Request, Response } from 'express';

/** Vrai si la réponse est un flux que la compression casserait. */
function isStream(res: Response): boolean {
  const type = String(res.getHeader('Content-Type') || '');
  if (type.includes('text/event-stream')) return true;
  // `X-Accel-Buffering: no` est la façon dont les contrôleurs demandent déjà
  // aux proxys de ne pas mettre en tampon : même intention, même exclusion.
  if (String(res.getHeader('X-Accel-Buffering') || '') === 'no') return true;
  return false;
}

export const compressionMiddleware = compression({
  // 1 Ko : en dessous, l'en-tête de compression coûte plus que ce qu'il gagne.
  threshold: 1024,
  filter: (req: Request, res: Response) => {
    if (isStream(res)) return false;
    // Échappatoire de diagnostic, convention de la bibliothèque.
    if (req.headers['x-no-compression']) return false;
    return compression.filter(req, res);
  },
});
