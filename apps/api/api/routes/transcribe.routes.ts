import express, { Request, Response, Router } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import logger from '../config/logger';
import { verifyApiKey } from '../middleware/verifyApiKey';
import { transcribe, transcriptionAvailable } from '../../../ivision/core/src/montage/montage.transcribe';

/**
 * Passerelle de transcription, par clé de service (`INTERNAL_API_KEY`) — plan du 29/11/2026, fichier 02 § 6.1.
 *
 * La même transcription que le montage d'iVision : Whisper en local (whisper.cpp), sans service tiers ; l'audio ne
 * quitte pas le serveur. Sert aux services qui lisent des vidéos de candidature (iJury) ; le fichier est effacé dès
 * la transcription faite.
 *
 *   POST /internal/transcribe?language=fr   corps : le fichier audio ou vidéo (application/octet-stream)
 */
export const transcribeRoutes = Router();

/** Une vidéo de pitch : quelques minutes ; au-delà, le dossier demande le fichier par un autre chemin. */
const MAX_BYTES = 300 * 1024 * 1024;

transcribeRoutes.post('/', verifyApiKey, express.raw({ type: '*/*', limit: MAX_BYTES }), async (req: Request, res: Response) => {
  if (!transcriptionAvailable()) {
    res.status(503).json({ success: false, message: 'Transcription indisponible sur ce serveur (Whisper absent).' });
    return;
  }
  const body = req.body as Buffer;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    res.status(400).json({ success: false, message: 'Corps vide : envoyez le fichier audio ou vidéo.' });
    return;
  }
  const language = typeof req.query.language === 'string' && /^[a-z]{2}$|^auto$/.test(req.query.language) ? req.query.language : 'auto';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idem-transcribe-'));
  const file = path.join(dir, 'input');
  try {
    fs.writeFileSync(file, body);
    const started = Date.now();
    const result = await transcribe(file, { language });
    const text = result.words.map((w) => w.text).join(' ').replace(/\s+([,.;:!?])/g, '$1').trim();
    logger.info('transcribe.done', { event: 'transcribe.done', bytes: body.length, words: result.words.length, ms: Date.now() - started });
    res.json({ success: true, data: { language: result.language ?? language, text, words: result.words } });
  } catch (error: any) {
    logger.error('transcribe.failed', { event: 'transcribe.failed', message: error?.message });
    res.status(502).json({ success: false, message: 'La transcription a échoué.' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
