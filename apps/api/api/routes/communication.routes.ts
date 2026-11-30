import { Router } from 'express';
import {
  addPlanItemController,
  aiEditFlyerController,
  chooseFlyerVariantController,
  archivePlanController,
  clearStudioController,
  deleteStudioThreadController,
  getStudioThreadController,
  listStudioThreadsController,
  uploadStudioAttachmentsController,
  createMomentController,
  createPlanController,
  createVisualController,
  declinateVisualController,
  deleteVisualController,
  extractContextController,
  generateCalendarStreamController,
  generateFlyerController,
  generatePlanStreamController,
  generateStrategyStreamController,
  getCommunicationController,
  getFlyerImageController,
  getMomentSuggestionsController,
  getOccasionsController,
  getStudioController,
  getVisualController,
  listPlansController,
  listVisualsController,
  preparePublicationController,
  regenerateFlyerController,
  removePlanItemController,
  saveFlyerHtmlController,
  scheduleVisualController,
  studioMessageController,
  updateCalendarItemController,
  updatePlanController,
  updatePlanItemController,
  updatePublicationController,
  updateStrategyController,
} from '../controllers/communication.controller';
import {
  createVideoController,
  deleteVideoController,
  exportVideoController,
  videoFileController,
  getVideoController,
  listVideosController,
  motionVideoService,
  previewVideoController,
  updateVideoController,
  reviseVideoController,
  uploadVideoPhotosController,
  uploadVideoMediaController,
  createVideoStreamController,
  interpretVideoController,
  sfxFileController,
  videoMusicController,
  videoOptionsController,
  prepareVideoDemo,
  demoTargetsController,
  enhanceVideoRequestController,
} from '../controllers/motionVideo.controller';
import { normalizeScope, videoCost } from '../../../ivision/core/src/video/pricing';
import multer from 'multer';
import { authenticate } from '../services/auth.service';
import { checkPolicyAcceptance } from '../middleware/policyCheck.middleware';
import { requireQuota } from '../middleware/usage-quota.middleware';
import { creditCost, firstThenRevision, planScope, requireCredits, withCreativity } from '../middleware/billing.middleware';

export const communicationRoutes = Router();

const resource = 'communication';

// Sons CC0 de la sonothèque vidéo, lus par l'aperçu (balise <audio>, sans jeton).
// Déclarée avant les routes `/:projectId` pour ne jamais être confondue avec elles.
communicationRoutes.get(`/${resource}/sfx/:name`, sfxFileController);

/** La retouche IA d'un visuel (HTML complet) dépasse le timeout par défaut. */
const extendedTimeout = (req: any, res: any, next: any) => {
  req.setTimeout(900000); // 15 min — le raisonnement triple la durée d'un appel
  res.setTimeout(900000);
  next();
};

/**
 * @openapi
 * /project/communication/{projectId}:
 *   get:
 *     tags: [Communication]
 *     summary: Retrieve the full communication bundle (context, strategy, calendar, flyers, trends).
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Communication bundle. }
 *       401: { description: Unauthorized. }
 */
communicationRoutes.get(`/${resource}/:projectId`, authenticate, getCommunicationController);

/**
 * @openapi
 * /project/communication/{projectId}/extract-context:
 *   post:
 *     tags: [Communication]
 *     summary: Extract (or refresh) the structured communication context for a project.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: force
 *         schema: { type: boolean }
 *     responses:
 *       200: { description: Extracted context. }
 */
communicationRoutes.post(
  `/${resource}/:projectId/extract-context`,
  authenticate,
  checkPolicyAcceptance,
  // Préparation interne, facturée au prix d'une révision.
  requireCredits('business', 'revision'),
  extractContextController
);

/**
 * @openapi
 * /project/communication/{projectId}/generate-strategy:
 *   get:
 *     tags: [Communication]
 *     summary: Stream the generation of the communication strategy (Server-Sent Events).
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: force
 *         schema: { type: boolean }
 *     responses:
 *       200:
 *         description: SSE stream.
 *         content:
 *           text/event-stream: { schema: { type: string } }
 */
communicationRoutes.get(
  `/${resource}/:projectId/generate-strategy`,
  authenticate,
  checkPolicyAcceptance,
  // Stratégie de communication complète : 40 crédits au barème.
  requireCredits('business', 'communication_strategy', {
    resolve: firstThenRevision('business', 'communication_strategy', 'revision'),
  }),
  generateStrategyStreamController
);

/**
 * @openapi
 * /project/communication/{projectId}/generate-calendar:
 *   get:
 *     tags: [Communication]
 *     summary: Stream the generation of the editorial calendar (Server-Sent Events).
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: rhythm
 *         schema: { type: string, enum: [weekly, biweekly, monthly] }
 *       - in: query
 *         name: horizonWeeks
 *         schema: { type: integer, minimum: 1, maximum: 12 }
 *       - in: query
 *         name: force
 *         schema: { type: boolean }
 */
communicationRoutes.get(
  `/${resource}/:projectId/generate-calendar`,
  authenticate,
  checkPolicyAcceptance,
  // Calendrier éditorial mensuel : 15 crédits.
  requireCredits('business', 'editorial_calendar', {
    resolve: firstThenRevision('business', 'editorial_calendar', 'revision'),
  }),
  generateCalendarStreamController
);

/**
 * @openapi
 * /project/communication/{projectId}/strategy:
 *   put:
 *     tags: [Communication]
 *     summary: Replace the current strategy blocks (editable blocks from the UI).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.put(
  `/${resource}/:projectId/strategy`,
  authenticate,
  updateStrategyController
);

/**
 * @openapi
 * /project/communication/{projectId}/calendar/{contentId}:
 *   put:
 *     tags: [Communication]
 *     summary: Patch a single content idea inside the calendar.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.put(
  `/${resource}/:projectId/calendar/:contentId`,
  authenticate,
  updateCalendarItemController
);

/**
 * @openapi
 * /project/communication/{projectId}/moments/suggestions:
 *   get:
 *     tags: [Communication]
 *     summary: Suggest upcoming timely occasions (holidays, hiring, promos…) for the brand.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: force
 *         schema: { type: boolean }
 */
communicationRoutes.get(
  `/${resource}/:projectId/moments/suggestions`,
  authenticate,
  checkPolicyAcceptance,
  requireCredits('business', 'revision'),
  getMomentSuggestionsController
);

/**
 * @openapi
 * /project/communication/{projectId}/moments:
 *   post:
 *     tags: [Communication]
 *     summary: Create a one-off "moment" (occasion-driven content) with a publishable caption.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [occasion]
 *             properties:
 *               occasion: { type: string }
 *               occasionDate: { type: string }
 *               message: { type: string }
 *               intent: { type: string }
 *               channel: { type: string }
 *               source: { type: string, enum: [suggestion, custom] }
 */
communicationRoutes.post(
  `/${resource}/:projectId/moments`,
  authenticate,
  checkPolicyAcceptance,
  requireCredits('business', 'revision'),
  createMomentController
);

/**
 * @openapi
 * /project/communication/{projectId}/flyer/{contentId}:
 *   post:
 *     tags: [Communication]
 *     summary: Generate a flyer ON DEMAND for one selected content idea.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               format:
 *                 type: string
 *                 enum: [square, story, banner, post, a4]
 *               force:
 *                 type: boolean
 */
communicationRoutes.post(
  `/${resource}/:projectId/flyer/:contentId`,
  authenticate,
  checkPolicyAcceptance,
  // 2 crédits au cran Low / Medium ; le cran de la jauge de créativité multiplie le prix.
  requireCredits('business', 'flyer', { resolve: withCreativity('business', 'flyer') }),
  generateFlyerController
);

/**
 * @openapi
 * /project/communication/{projectId}/flyer/{flyerId}/image:
 *   get:
 *     tags: [Communication]
 *     summary: Force regeneration of the flyer for one selected content idea.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.post(
  `/${resource}/:projectId/flyer/:contentId/regenerate`,
  authenticate,
  checkPolicyAcceptance,
  // Le cran de la jauge de créativité multiplie le prix du visuel.
  requireCredits('business', 'flyer', { resolve: withCreativity('business', 'flyer') }),
  regenerateFlyerController
);

/**
 * @openapi
 * /project/communication/{projectId}/flyer/{flyerId}/html:
 *   put:
 *     tags: [Communication]
 *     summary: Save the flyer HTML edited in the WYSIWYG editor.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [html]
 *             properties:
 *               html: { type: string }
 */
communicationRoutes.put(
  `/${resource}/:projectId/flyer/:flyerId/html`,
  authenticate,
  saveFlyerHtmlController
);

/**
 * @openapi
 * /project/communication/{projectId}/flyer/{flyerId}/variant:
 *   post:
 *     tags: [Communication]
 *     summary: Choose another composition proposed for this visual (already paid) — it becomes the visual.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [variantId]
 *             properties:
 *               variantId: { type: string }
 */
communicationRoutes.post(`/${resource}/:projectId/flyer/:flyerId/variant`, authenticate, chooseFlyerVariantController);

/**
 * @openapi
 * /project/communication/{projectId}/flyer/{flyerId}/ai-edit:
 *   post:
 *     tags: [Communication]
 *     summary: AI-assisted retouch of one flyer, from a natural-language instruction.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [instruction]
 *             properties:
 *               instruction: { type: string }
 */
communicationRoutes.post(
  `/${resource}/:projectId/flyer/:flyerId/ai-edit`,
  authenticate,
  extendedTimeout,
  checkPolicyAcceptance,
  requireCredits('business', 'revision'),
  aiEditFlyerController
);

/**
 * @openapi
 * /project/communication/{projectId}/publish:
 *   post:
 *     tags: [Communication]
 *     summary: Prepare an assisted publication (caption + visual + composer deep link) and queue it.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [contentId, network]
 *             properties:
 *               contentId: { type: string }
 *               network: { type: string, enum: [linkedin, x] }
 *               flyerId: { type: string }
 *               scheduledFor: { type: string }
 */
communicationRoutes.post(
  `/${resource}/:projectId/publish`,
  authenticate,
  preparePublicationController
);

/**
 * @openapi
 * /project/communication/{projectId}/publish/{publicationId}:
 *   put:
 *     tags: [Communication]
 *     summary: Update a queued publication (schedule, mark as published, set external url).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.put(
  `/${resource}/:projectId/publish/:publicationId`,
  authenticate,
  updatePublicationController
);

/**
 * @openapi
 * /project/communication/{projectId}/flyer/{flyerId}/image:
 *   get:
 *     tags: [Communication]
 *     summary: Fetch the rendered flyer image directly as a PNG.
 */
communicationRoutes.get(
  `/${resource}/:projectId/flyer/:flyerId/image`,
  getFlyerImageController
);

// ===========================================================================
// PÉRIODES
// ===========================================================================

/**
 * @openapi
 * /project/communication/{projectId}/plans:
 *   get:
 *     tags: [Communication]
 *     summary: List the communication periods of a project (active first).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.get(`/${resource}/:projectId/plans`, authenticate, listPlansController);

/**
 * @openapi
 * /project/communication/{projectId}/plans:
 *   post:
 *     tags: [Communication]
 *     summary: Create an EMPTY period. No AI, no credit — generation is a separate, explicit step.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [start, end]
 *             properties:
 *               name: { type: string }
 *               objective: { type: string }
 *               start: { type: string, format: date }
 *               end: { type: string, format: date }
 *               kind: { type: string, enum: [regular, campaign] }
 *               postsPerWeek: { type: integer, minimum: 1, maximum: 7 }
 *               channels: { type: array, items: { type: string } }
 */
communicationRoutes.post(
  `/${resource}/:projectId/plans`,
  authenticate,
  checkPolicyAcceptance,
  createPlanController
);

/**
 * @openapi
 * /project/communication/{projectId}/plans/{planId}/generate:
 *   get:
 *     tags: [Communication]
 *     summary: Stream the generation of a period — its editorial brief then its dated contents (SSE).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.get(
  `/${resource}/:projectId/plans/:planId/generate`,
  authenticate,
  checkPolicyAcceptance,
  // Une période NEUVE est un livrable neuf : la portée `planScope` évite que la
  // deuxième et les suivantes tombent au tarif « révision » — douze mois de
  // planification pour 26 crédits, ce que faisait la portée par projet.
  requireCredits('business', 'communication_plan', {
    resolve: firstThenRevision('business', 'communication_plan', 'revision', planScope),
    element: planScope,
  }),
  generatePlanStreamController
);

/**
 * @openapi
 * /project/communication/{projectId}/plans/{planId}:
 *   put:
 *     tags: [Communication]
 *     summary: Rename, re-date, re-cadence or change the status of a period.
 *     security: [{ bearerAuth: [] }]
 *   delete:
 *     tags: [Communication]
 *     summary: Archive a period (never a hard delete — visuals stay attached to it).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.put(`/${resource}/:projectId/plans/:planId`, authenticate, updatePlanController);
communicationRoutes.delete(
  `/${resource}/:projectId/plans/:planId`,
  authenticate,
  archivePlanController
);

/**
 * @openapi
 * /project/communication/{projectId}/plans/{planId}/items:
 *   post:
 *     tags: [Communication]
 *     summary: Add one content to a period by hand (no AI).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.post(
  `/${resource}/:projectId/plans/:planId/items`,
  authenticate,
  addPlanItemController
);

/**
 * @openapi
 * /project/communication/{projectId}/plans/{planId}/items/{itemId}:
 *   put:
 *     tags: [Communication]
 *     summary: Patch one content of a period (date, channel, status, caption…).
 *     security: [{ bearerAuth: [] }]
 *   delete:
 *     tags: [Communication]
 *     summary: Remove one content from a period.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.put(
  `/${resource}/:projectId/plans/:planId/items/:itemId`,
  authenticate,
  updatePlanItemController
);
communicationRoutes.delete(
  `/${resource}/:projectId/plans/:planId/items/:itemId`,
  authenticate,
  removePlanItemController
);

/**
 * @openapi
 * /project/communication/{projectId}/occasions:
 *   get:
 *     tags: [Communication]
 *     summary: Occasions (holidays, awareness days, commercial seasons) falling inside a date window.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: from
 *         required: true
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: to
 *         required: true
 *         schema: { type: string, format: date }
 */
communicationRoutes.get(
  `/${resource}/:projectId/occasions`,
  authenticate,
  checkPolicyAcceptance,
  requireQuota('assist', { envelope: 'occasions' }),
  // Une liste d'occasions sert à DÉCIDER d'une période, avant tout achat : la
  // faire payer découragerait exactement l'étape qu'on veut encourager. Le cache
  // par pays et par fenêtre en fait un appel rare.
  getOccasionsController
);

// ===========================================================================
// BIBLIOTHÈQUE DE VISUELS
// ===========================================================================

/**
 * @openapi
 * /project/communication/{projectId}/visuals:
 *   get:
 *     tags: [Communication]
 *     summary: All the visuals of a project, WITHOUT their HTML (filters planId, format, origin).
 *     security: [{ bearerAuth: [] }]
 *   post:
 *     tags: [Communication]
 *     summary: Compose a free visual from a natural-language brief — no calendar entry required.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [brief]
 *             properties:
 *               brief: { type: string }
 *               format: { type: string, enum: [square, story, banner, post, a4] }
 *               intent: { type: string }
 *               withPhoto: { type: boolean }
 *               variants: { type: integer, minimum: 1, maximum: 3 }
 */
communicationRoutes.get(`/${resource}/:projectId/visuals`, authenticate, listVisualsController);
communicationRoutes.post(
  `/${resource}/:projectId/visuals`,
  authenticate,
  extendedTimeout,
  checkPolicyAcceptance,
  // Trois variantes du même brief coûtent le prix d'un carrousel plutôt que
  // trois visuels : explorer doit rester moins cher que recommencer.
  requireCredits('business', 'flyer', {
    resolve: withCreativity('business', 'flyer', async (req) => {
      const variants = Math.min(3, Math.max(1, Number(req.body?.variants) || 1));
      // Le prix vient du barème, jamais d'un nombre recopié ici : un tarif ajusté
      // dans `BUSINESS_CREDIT_COSTS` doit valoir pour toutes les routes.
      const action = variants > 1 ? 'carousel' : 'flyer';
      return { action, cost: creditCost('business', action) };
    }),
  }),
  createVisualController
);

/**
 * @openapi
 * /project/communication/{projectId}/visuals/{visualId}:
 *   get:
 *     tags: [Communication]
 *     summary: One visual, HTML included — for the editor and the renderer.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.get(
  `/${resource}/:projectId/visuals/:visualId`,
  authenticate,
  getVisualController
);

/**
 * @openapi
 * /project/communication/{projectId}/visuals/{visualId}:
 *   delete:
 *     tags: [Communication]
 *     summary: Delete a visual for good, unlinking it from its content and publications.
 *     description: >
 *       The only hard delete of the module, and a deliberate one: a failed visual
 *       clutters the library, and an image is not something you archive. Periods,
 *       which carry history, are archived instead.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.delete(
  `/${resource}/:projectId/visuals/:visualId`,
  authenticate,
  deleteVisualController
);

/**
 * @openapi
 * /project/communication/{projectId}/visuals/{visualId}/declinate:
 *   post:
 *     tags: [Communication]
 *     summary: Recompose an existing visual in other formats, reusing its copy.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.post(
  `/${resource}/:projectId/visuals/:visualId/declinate`,
  authenticate,
  extendedTimeout,
  checkPolicyAcceptance,
  // Une déclinaison reprend la copie déjà écrite : c'est une révision par
  // format, pas un visuel neuf.
  requireCredits('business', 'revision', {
    resolve: async (req) => {
      const formats = Array.isArray(req.body?.formats) ? req.body.formats.length : 1;
      return {
        action: 'revision',
        cost: creditCost('business', 'revision') * Math.max(1, Math.min(4, formats)),
      };
    },
  }),
  declinateVisualController
);

/**
 * @openapi
 * /project/communication/{projectId}/visuals/{visualId}/schedule:
 *   post:
 *     tags: [Communication]
 *     summary: File a visual into a period at a given date (creates the owning content if needed).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.post(
  `/${resource}/:projectId/visuals/:visualId/schedule`,
  authenticate,
  scheduleVisualController
);

// ===========================================================================
// VIDÉOS MOTION DESIGN
// ===========================================================================

/**
 * Photos du commerce pour les vidéos : 6 au plus, 10 Mo chacune, images seulement.
 */
const videoPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp|heic|heif)$/.test(file.mimetype)),
});

/**
 * @openapi
 * /project/communication/{projectId}/videos/options:
 *   get:
 *     tags: [Communication]
 *     summary: Pricing table and choices for motion-design videos (the front prices the scope live).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.get(`/${resource}/:projectId/videos/options`, authenticate, videoOptionsController);

/**
 * @openapi
 * /project/communication/{projectId}/videos/demo-targets:
 *   get:
 *     tags: [Communication]
 *     summary: The project's apps (built or deployed with IDEM) that an "App demo" film can show.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.get(`/${resource}/:projectId/videos/demo-targets`, authenticate, demoTargetsController);

/**
 * @openapi
 * /project/communication/{projectId}/videos/enhance:
 *   post:
 *     tags: [Communication]
 *     summary: Rewrite the user's video request (key message, what to show, tone, CTA). Facts are kept, invented numbers removed. Free.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.post(
  `/${resource}/:projectId/videos/enhance`,
  authenticate,
  requireQuota('assist', { envelope: 'video_assist' }),
  enhanceVideoRequestController
);

/**
 * @openapi
 * /project/communication/{projectId}/videos:
 *   get:
 *     tags: [Communication]
 *     summary: Motion-design videos of the project (storyboards + MP4 renders).
 *     security: [{ bearerAuth: [] }]
 *   post:
 *     tags: [Communication]
 *     summary: Create a motion-design video. Price = 2 × brand charter at the reference scope (15 s, 1 format, HD), scaled by the chosen scope.
 *     description: >
 *       Only the on-screen copy is written by a model (one short call). Scenes, animation, brand,
 *       music and timing are decided by code. The first MP4 export is included.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [brief, scope]
 *             properties:
 *               brief:
 *                 type: object
 *                 properties:
 *                   objective: { type: string, enum: [promotion, product, announce, event, opening, testimonial, recruitment] }
 *                   message: { type: string }
 *                   details: { type: string }
 *                   musicMood: { type: string, enum: [auto, upbeat, calm, epic, corporate, afro, none] }
 *                   style: { type: string, enum: [auto, energetic, premium, playful, corporate] }
 *                   imageUrls: { type: array, items: { type: string } }
 *               scope:
 *                 type: object
 *                 properties:
 *                   durationSec: { type: integer, enum: [6, 15, 30, 60, 90, 120, 180] }
 *                   formats: { type: array, items: { type: string, enum: [story, square, portrait, landscape] } }
 *                   quality: { type: string, enum: [standard, hd, premium] }
 */
communicationRoutes.get(`/${resource}/:projectId/videos`, authenticate, listVideosController);
communicationRoutes.post(
  `/${resource}/:projectId/videos`,
  authenticate,
  extendedTimeout,
  checkPolicyAcceptance,
  (req, res, next) => {
    const message = String(req.body?.brief?.message || '').trim();
    // Vidéo d'un contenu du calendrier : le message vient du contenu (accroche, angle), côté service.
    const fromCalendar = typeof req.body?.contentId === 'string' && req.body.contentId.length > 0;
    if (message.length < 3 && !fromCalendar) {
      res.status(400).json({ error: 'message_required', message: 'brief.message is required' });
      return;
    }
    next();
  },
  // Le prix suit le PÉRIMÈTRE choisi (2 × la charte au périmètre de référence), puis le cran de créativité.
  // La démo d'app vérifiée avant le débit (cible du projet ou consentement), son compte retiré du corps.
  prepareVideoDemo,
  requireCredits('business', 'motion_video', {
    resolve: withCreativity('business', 'motion_video', async (req) => ({ action: 'motion_video', cost: videoCost(normalizeScope(req.body?.scope), String(req.body?.type ?? '')) })),
  }),
  createVideoController
);

/**
 * @openapi
 * /project/communication/{projectId}/videos/interpret:
 *   post:
 *     tags: [Communication]
 *     summary: Interpret a video request before creating it (free) — objective, material, motion language, and the one question to ask when a decision that changes the pipeline is missing.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.post(
  `/${resource}/:projectId/videos/interpret`,
  authenticate,
  requireQuota('assist', { envelope: 'video_assist' }),
  interpretVideoController
);

/**
 * @openapi
 * /project/communication/{projectId}/videos/stream:
 *   post:
 *     tags: [Communication]
 *     summary: Same as POST /videos, streamed (SSE) — every real step is sent as it happens (scenes, copy, media found, music, sound effects, cut).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.post(
  `/${resource}/:projectId/videos/stream`,
  authenticate,
  extendedTimeout,
  checkPolicyAcceptance,
  (req, res, next) => {
    const message = String(req.body?.brief?.message || '').trim();
    // Vidéo d'un contenu du calendrier : le message vient du contenu (accroche, angle), côté service.
    const fromCalendar = typeof req.body?.contentId === 'string' && req.body.contentId.length > 0;
    if (message.length < 3 && !fromCalendar) {
      res.status(400).json({ error: 'message_required', message: 'brief.message is required' });
      return;
    }
    next();
  },
  // La démo d'app vérifiée avant le débit (cible du projet ou consentement), son compte retiré du corps.
  prepareVideoDemo,
  requireCredits('business', 'motion_video', {
    resolve: withCreativity('business', 'motion_video', async (req) => ({ action: 'motion_video', cost: videoCost(normalizeScope(req.body?.scope), String(req.body?.type ?? '')) })),
  }),
  createVideoStreamController
);

/**
 * @openapi
 * /project/communication/{projectId}/videos/photos:
 *   post:
 *     tags: [Communication]
 *     summary: Upload the business's own photos (product, team, shop) for a video.
 *     security: [{ bearerAuth: [] }]
 */
/**
 * Médias importés pour les vidéos : photos et clips (réencodés en WebM 720p). Le moteur Motion
 * Canvas ne lit ni modèle 3D, ni Lottie, ni Rive : ils sont refusés dès l'envoi.
 */
const videoMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 80 * 1024 * 1024, files: 8 },
  fileFilter: (_req, file, cb) =>
    cb(null, /^(image\/(jpeg|png|webp|heic|heif)|video\/(mp4|quicktime|webm|x-m4v))$/.test(file.mimetype)),
});
communicationRoutes.post(
  `/${resource}/:projectId/videos/media`,
  authenticate,
  extendedTimeout,
  videoMediaUpload.array('files', 8),
  uploadVideoMediaController
);

communicationRoutes.post(
  `/${resource}/:projectId/videos/photos`,
  authenticate,
  videoPhotoUpload.array('photos', 6),
  uploadVideoPhotosController
);

/**
 * @openapi
 * /project/communication/{projectId}/videos/{videoId}:
 *   get:
 *     tags: [Communication]
 *     summary: One video, with live render progress.
 *     security: [{ bearerAuth: [] }]
 *   patch:
 *     tags: [Communication]
 *     summary: Free edits — on-screen texts (by scene key), style, music mood or track, formats/quality.
 *     security: [{ bearerAuth: [] }]
 *   delete:
 *     tags: [Communication]
 *     summary: Delete a video.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.get(`/${resource}/:projectId/videos/:videoId`, authenticate, getVideoController);
communicationRoutes.patch(`/${resource}/:projectId/videos/:videoId`, authenticate, extendedTimeout, updateVideoController);

/**
 * @openapi
 * /project/communication/{projectId}/videos/{videoId}/revise:
 *   post:
 *     tags: [Communication]
 *     summary: Revise a video from a written request (free) — texts, voice lines, music, or a visual change rewritten by the scene author.
 */
communicationRoutes.post(
  `/${resource}/:projectId/videos/:videoId/revise`,
  authenticate,
  extendedTimeout,
  requireQuota('edit', { envelope: 'video_revise' }),
  reviseVideoController
);
communicationRoutes.delete(`/${resource}/:projectId/videos/:videoId`, authenticate, deleteVideoController);

/**
 * @openapi
 * /project/communication/{projectId}/videos/{videoId}/preview:
 *   get:
 *     tags: [Communication]
 *     summary: Self-contained HTML player of the video (same engine as the MP4 render), for an iframe srcdoc.
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.get(`/${resource}/:projectId/videos/:videoId/preview`, authenticate, previewVideoController);

/**
 * @openapi
 * /project/communication/{projectId}/videos/{videoId}/music:
 *   get:
 *     tags: [Communication]
 *     summary: Royalty-free tracks from all configured libraries, for "change music".
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.get(`/${resource}/:projectId/videos/:videoId/music`, authenticate, videoMusicController);

/**
 * @openapi
 * /project/communication/{projectId}/videos/{videoId}/file:
 *   get:
 *     tags: [Communication]
 *     summary: The exported MP4 of one format, sent as an attachment (saved, never opened in a tab).
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: format, schema: { type: string, enum: [story, square, portrait, landscape] } }
 */
communicationRoutes.get(`/${resource}/:projectId/videos/:videoId/file`, authenticate, videoFileController);

/**
 * @openapi
 * /project/communication/{projectId}/videos/{videoId}/export:
 *   post:
 *     tags: [Communication]
 *     summary: Render the MP4 files (one per format) on IDEM servers. 202 + progress via GET.
 *     description: >
 *       First export included in the video price. Later exports cost 10 % of the scope, plus
 *       the difference if the scope grows (extra format, premium quality).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.post(
  `/${resource}/:projectId/videos/:videoId/export`,
  authenticate,
  checkPolicyAcceptance,
  requireCredits('business', 'motion_video_rerender', {
    resolve: async (req) => {
      const video = await motionVideoService.getVideo(req.user!.uid, req.params.projectId as string, req.params.videoId as string);
      if (!video) return { action: 'motion_video_rerender', cost: 0 };
      const { cost } = motionVideoService.quoteExport(video, req.body?.scope);
      return { action: video.exportCount === 0 ? 'motion_video' : 'motion_video_rerender', cost };
    },
    element: (req) => req.params.videoId as string,
  }),
  exportVideoController
);

// ===========================================================================
// ATELIER
// ===========================================================================

/**
 * @openapi
 * /project/communication/{projectId}/studio:
 *   get:
 *     tags: [Communication]
 *     summary: The studio conversation of a project.
 *     security: [{ bearerAuth: [] }]
 *   delete:
 *     tags: [Communication]
 *     summary: Clear the studio conversation (the visuals it produced are kept).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.get(`/${resource}/:projectId/studio`, authenticate, getStudioController);
communicationRoutes.delete(`/${resource}/:projectId/studio`, authenticate, clearStudioController);

/**
 * @openapi
 * /project/communication/{projectId}/studio/threads:
 *   get:
 *     tags: [Communication]
 *     summary: The studio conversations of a project, most recent first (without their messages).
 *     security: [{ bearerAuth: [] }]
 * /project/communication/{projectId}/studio/threads/{threadId}:
 *   get:
 *     tags: [Communication]
 *     summary: One studio conversation with its messages.
 *     security: [{ bearerAuth: [] }]
 *   delete:
 *     tags: [Communication]
 *     summary: Delete one conversation (the visuals it produced are kept).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.get(`/${resource}/:projectId/studio/threads`, authenticate, listStudioThreadsController);
communicationRoutes.get(`/${resource}/:projectId/studio/threads/:threadId`, authenticate, getStudioThreadController);
communicationRoutes.delete(`/${resource}/:projectId/studio/threads/:threadId`, authenticate, deleteStudioThreadController);

/** Images jointes au fil de l'atelier : 4 au plus, 10 Mo chacune, images seulement. */
const studioAttachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 4 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp|heic|heif)$/.test(file.mimetype)),
});

/**
 * @openapi
 * /project/communication/{projectId}/studio/attachments:
 *   post:
 *     tags: [Communication]
 *     summary: Upload images for the studio (a photo to place in a visual, or a model to imitate).
 *     security: [{ bearerAuth: [] }]
 */
communicationRoutes.post(
  `/${resource}/:projectId/studio/attachments`,
  authenticate,
  checkPolicyAcceptance,
  studioAttachmentUpload.array('files', 4),
  uploadStudioAttachmentsController
);

/**
 * @openapi
 * /project/communication/{projectId}/studio/message:
 *   post:
 *     tags: [Communication]
 *     summary: One turn of studio conversation (SSE). May produce visuals.
 *     description: >
 *       Credits are charged per TOOL the agent calls, not per request — talking is
 *       free, producing a visual is not. A refusal for lack of credits therefore
 *       travels inside the stream as an `error` event with code `payment_required`,
 *       since the SSE headers are already sent by then.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               content: { type: string }
 *               threadId: { type: string, description: 'Absent: a new conversation starts.' }
 *               creativity: { type: string, enum: [low, medium, high, ultra] }
 *               attachments:
 *                 type: array
 *                 items: { type: object, properties: { id: { type: string }, url: { type: string }, name: { type: string }, role: { type: string, enum: [auto, use, reference] } } }
 */
communicationRoutes.post(
  `/${resource}/:projectId/studio/message`,
  authenticate,
  extendedTimeout,
  checkPolicyAcceptance,
  requireQuota('assist', { envelope: 'studio' }),
  studioMessageController
);
