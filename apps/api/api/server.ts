// The application itself. Do not start this file directly: `index.ts` loads the
// secrets first and only then imports it, because many modules below read a
// secret when they are imported. `loadSecrets()` is idempotent; the call in
// bootstrap() keeps the validation (and its error) on this path too.
import { whatsappRoutes, socialRoutes } from './routes/whatsapp.routes';
import { loadSecrets } from './config/secrets';

import express, { Express, NextFunction, Request, Response } from 'express';
import logger, { captureConsole, installProcessHandlers, logCritical } from './config/logger';
import { metricsMiddleware } from './middleware/metrics.middleware';
import { languageMiddleware } from './middleware/language.middleware';
import { requestTraceMiddleware } from './middleware/request-trace.middleware';
import { revisionContextMiddleware } from './utils/revision-context.util';
import { aiUsageContextMiddleware } from './utils/ai-usage-context.util';
import metricsRouter from './routes/metrics.routes';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { applySecurity, auditLogger, redactServerErrors } from './middleware/security.middleware';
import { buildCorsOptions } from './config/cors.config';
import { rateLimitByIP, burstProtection } from './middleware/rate-limit.middleware';
import mongoDBConnection from './config/mongodb.config';
import { LLMProvider } from './config/ai.config';
import { isProviderConfigured } from './config/ai-providers.config';
import { startAiRuntimeSync } from './config/ai-runtime.config';
import { storageService } from './services/storage.service';
import { User } from './schemas/user.schema';
import { Project } from './schemas/project.schema';
import { ProjectRevision } from './schemas/revision.schema';
import { CoherenceAlert } from './schemas/coherence.schema';
import { AiUsageEvent } from './schemas/aiUsage.schema';
import {
  BillingInvoice,
  BillingProduct,
  BillingPurchase,
  BillingSubscription,
  CreditLedgerEntry,
} from './schemas/billing.schema';
import {
  CreditBalance,
  PaymentCallbackRaw,
  PaymentEvent,
  PaymentTransaction,
} from './schemas/payment.schema';
import { BillingSettings } from './schemas/billingSettings.schema';
import { BillingSyncJob } from './schemas/billingSync.schema';
import { PricingChange, PricingOverride } from './schemas/pricingOverride.schema';
import { UsageQuotaCounter } from './schemas/usageQuota.schema';
import { pricingService } from './services/billing/pricing.service';
import { BetaTester } from './schemas/betaTester.schema';
import { BlogPost } from './schemas/blogPost.schema';
import { BuilderApplication } from './schemas/builderApplication.schema';
import { EmailLog } from './schemas/emailLog.schema';
import { billingService } from './services/billing.service';
import { billingSettingsService } from './services/billing/billing-settings.service';
import { runPlan202611Migrations } from './services/billing/plan-2026-11.migrations';
import { startBillingScheduler } from './services/billing/billing-scheduler';
import { promotionService } from './services/billing/promotion.service';
import { billingRoutes } from './routes/billing.routes';
import { ideployRepairRoutes } from './routes/ideploy-repair.routes';
import { appgenMediaRoutes } from './routes/appgenMedia.routes';
import { journeyRoutes } from './routes/journey.routes';
import { appProjectRoutes } from './routes/appProject.routes';
import { authHooksRoutes } from './routes/authHooks.routes';
import { authRoutes } from './routes/auth.routes';
import { promptRoutes } from './routes/prompt.routes';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import swaggerOptions from './config/swagger.config';

/**
 * Authentification : un serveur Supabase auto-hébergé émet les jetons d'accès,
 * l'API les échange contre ses propres cookies de session. Une configuration
 * incomplète se voit au démarrage, pas à la première connexion.
 */
function checkAuthConfig(): void {
  const missing = ['SUPABASE_AUTH_URL', 'SUPABASE_JWT_SECRET'].filter((name) => !process.env[name]);
  if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) missing.push('SESSION_SECRET');
  if (missing.length) {
    console.error(`Authentication NOT CONFIGURED — missing: ${missing.join(', ')}. Sign-in will fail.`);
  } else {
    console.log(`Authentication server: ${process.env.SUPABASE_AUTH_URL}`);
  }
}


import { projectRoutes } from './routes/project.routes';
import { teamRoutes } from './routes/team.routes';
import { contextRoutes } from './routes/context.routes';
import { coherenceRoutes } from './routes/coherence.routes';
import { brandingRoutes } from './routes/branding.routes';
import { businessCardRoutes } from './routes/businessCard.routes';
import { diagramRoutes } from './routes/diagram.routes';
import { businessPlanRoutes } from './routes/businessPlan.routes';
import { pitchDeckRoutes } from './routes/pitchDeck.routes';
import { legalDocsRoutes } from './routes/legalDocs.routes';
import { advisorRoutes } from './routes/advisor.routes';
import { onboardingRoutes } from './routes/onboarding.routes';
import { deploymentRoutes } from './routes/deployment.routes';
import { developmentRoutes } from './routes/development.routes';
import { userRoutes } from './routes/user.routes';
import githubRoutes from './routes/github.routes';
import archetypeRoutes from './routes/archetype.routes';
import cacheRoutes from './routes/cache.routes';
import catalogRoutes from './routes/catalog.routes';
import fontRoutes from './routes/font.routes';
import { PdfService } from './services/pdf.service';
import RedisConnection from './config/redis.config';
import policyRoutes from './routes/policy.routes';

import contactRoutes from './routes/contactRoutes';
import logoImportRoutes from './routes/logo-import.routes';
import ideployRoutes from './routes/ideploy.routes';
import appgenRoutes from './routes/appgen.routes';
import ivisionRoutes from './routes/ivision.routes';
import idomainRoutes from './routes/idomain.routes';
import ogRoutes from './routes/og.routes';
import brandLogoRoutes from './routes/brandLogo.routes';
import { communicationRoutes } from './routes/communication.routes';
import { financeRoutes } from './routes/finance.routes';
import { simulationRoutes } from './routes/simulation.routes';
import { blogRoutes, blogInternalRoutes } from './routes/blog.routes';
import { buildersRoutes, buildersInternalRoutes } from './routes/builders.routes';
import { programsInternalRoutes } from './routes/programs.routes';
import { transcribeRoutes } from './routes/transcribe.routes';
import walletInternalRoutes from './routes/wallet-internal.routes';
import { compressionMiddleware } from './middleware/compression.middleware';

// Tout ce qui s'écrit désormais — y compris les `console.*` restants et les
// crashes — part en JSON corrélé vers les fichiers collectés par Grafana.
captureConsole();
installProcessHandlers();

const app: Express = express();
const port = process.env.PORT || 3001;

// Ouvre le contexte de traçage (requestId) en tout premier: tout ce qui suit
// dans la chaîne (sécurité, morgan, routes, services IA) hérite de la
// corrélation automatiquement via le logger (voir config/logger.ts).
app.use(requestTraceMiddleware);

// Compression des réponses. Juste après le traçage, donc avant toute route :
// elle doit envelopper tout ce qui écrit un corps. Les flux SSE en sont exclus
// par le filtre (voir le fichier) — sans quoi les générations suivies en
// direct se figeraient.
app.use(compressionMiddleware);


// Hardening (helmet, hpp, trust proxy, hide X-Powered-By).
applySecurity(app);

// Prometheus metrics middleware (must be before routes)
app.use(metricsMiddleware);

// Journal HTTP : assuré par requestTraceMiddleware (une ligne JSON de début et
// de fin, corrélée). L'ancienne ligne morgan en texte brut faisait doublon.
app.use(cookieParser());

// Strict CORS (env-driven, no localhost in prod).
// MUST run before the body parsers: if express.json rejects an oversized payload
// (413), it forwards an error via next(err), which SKIPS any cors() registered
// afterwards — the browser then sees a misleading "blocked by CORS" instead of the
// real 413. Registering CORS first guarantees the error response carries the
// Access-Control-Allow-Origin header.
app.use(cors(buildCorsOptions()));

// Body size limits prevent trivial DoS via huge payloads.
//
// `verify` conserve le corps EXACT tel qu'il est arrivé. C'est indispensable
// aux callbacks pawaPay : leur signature couvre un condensat du corps octet
// pour octet, et re-sérialiser l'objet JSON analysé (ordre des clés, espaces)
// produirait un condensat différent, donc un rejet de signatures pourtant
// valides.
app.use(
  express.json({
    limit: process.env.JSON_BODY_LIMIT || '10mb',
    verify: (req, _res, buf) => {
      if (
        req.url?.startsWith('/billing/webhooks/') ||
        req.url?.startsWith('/whatsapp/webhook') ||
        req.url?.startsWith('/auth/hooks/')
      ) {
        (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      }
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: process.env.URLENCODED_BODY_LIMIT || '10mb' }));

// Passerelle d'iVision (service de visuels et de vidéos) : modèles, crédits et chartes d'IDEM,
// pour le même moteur créatif (apps/ivision/core). Authentifiée par une clé de service dédiée
// (`x-ivision-key`), elle passe AVANT la limite par IP : tous les utilisateurs d'iVision
// arrivent de la même adresse, celle du serveur iVision (les quotas par utilisateur restent).
app.use('/internal/ivision', ivisionRoutes);

// Passerelle d'iDomain (noms de domaine) : le portefeuille IDEM, débit idempotent par commande.
// Clé de service dédiée (`x-idomain-key`) ; avant la limite par IP pour la même raison qu'iVision.
app.use('/internal/idomain', idomainRoutes);

// Réparation des déploiements iDeploy en échec : le runtime d'agents de la plateforme,
// derrière la clé interne (`x-api-key`). Avant la limite par IP pour la même raison
// qu'iVision : tous les appels viennent des workers iDeploy.
app.use('/internal/ideploy', ideployRepairRoutes);

// E-mails du serveur d'authentification (GoTrue) : envoyés par l'API, avec le même
// SMTP que tous les autres e-mails IDEM. Signés ; avant la limite par IP, car tous
// les appels viennent du serveur d'authentification.
app.use('/auth/hooks', authHooksRoutes);

// Burst protection + global IP rate limit (in addition to per-route limits).
app.use(burstProtection({ maxBurst: 30, burstWindowMs: 1000 }));
app.use(
  rateLimitByIP({
    windowMs: 15 * 60 * 1000,
    maxRequests: Number(process.env.GLOBAL_RATE_LIMIT_MAX || 600),
    keyPrefix: 'ratelimit:global',
  })
);

// Audit log for sensitive routes.
app.use(auditLogger);

// Pas de détail d'erreur interne dans les réponses 5xx de production.
app.use(redactServerErrors);

// Resolve the user's UI language (query > body > Accept-Language) and expose it to
// all downstream services so AI generation replies in the right language.
app.use(languageMiddleware);

// Seed the revision context (author user vs AI, source route) so the versioning
// hook can attribute every project write — the "git blame" of project data.
app.use(revisionContextMiddleware);

// Seed the AI usage context (feature + operation derived from the route) so
// every model call can be attributed to a user, a project and a project
// element without threading those values through every generation service.
app.use(aiUsageContextMiddleware);

app.use('/projects', projectRoutes);
// L'équipe d'un projet : invitations, rôles, groupes (routes/team.routes.ts).
app.use('/team', teamRoutes);
app.use('/project', contextRoutes);
app.use('/project', coherenceRoutes);
app.use('/project', brandingRoutes);
app.use('/project', businessCardRoutes);
app.use('/project', diagramRoutes);
app.use('/project', businessPlanRoutes);
app.use('/project', pitchDeckRoutes);
app.use('/project', legalDocsRoutes);
app.use('/project', advisorRoutes);
app.use('/project', onboardingRoutes);
app.use('/project', deploymentRoutes);
app.use('/project', developmentRoutes);
app.use('/project', simulationRoutes);
app.use('/auth', authRoutes);
app.use('/auth', userRoutes);
app.use('/prompt', promptRoutes);
// Facturation : catalogue, droits, paiement Mobile Money, callbacks pawaPay.
app.use('/billing', billingRoutes);
app.use('/whatsapp', whatsappRoutes);
app.use('/social', socialRoutes);
// Médias des sites générés par iCode : images (Gemini), clips (Veo), photos et vidéos Pexels.
app.use('/appgen/media', appgenMediaRoutes);
// La boucle IDEM : chaque application dit ce que l'utilisateur vient de faire et reçoit l'étape suivante.
// Avant `/journey` : « Créer mon projet IDEM » depuis une application iDeploy.
app.use('/journey/app-project', appProjectRoutes);
app.use('/journey', journeyRoutes);
app.use('/archetypes', archetypeRoutes);
app.use('/github', githubRoutes);
app.use('/cache', cacheRoutes);
// Le catalogue de gabarits en ligne : état, rafraîchissement par la CI du dépôt `idem-templates`, surcharges.
app.use('/catalog', catalogRoutes);
app.use('/fonts', fontRoutes);
app.use('/project', policyRoutes);



// Contact routes
app.use('/api/contact', contactRoutes);

// Logo import routes
app.use('/api/logo', logoImportRoutes);

// iDeploy routes
app.use('/api/ideploy', ideployRoutes);

// AppGen routes
app.use('/appgen', appgenRoutes);

// Images de partage (Open Graph), publiques : voir public/og/README.md
app.use('/og', ogRoutes);
// Logo des sites générés, à adresse fixe : changer le logo de la charte le change sur le site en ligne.
app.use('/brand', brandLogoRoutes);
// Blog : lecture publique pour le landing, écriture par clé de service pour le panel admin.
app.use('/blog', blogRoutes);
app.use('/internal/blog', blogInternalRoutes);
// Idem Builders : vitrine publique et candidature (console) ; décision par le panel admin.
app.use('/builders', buildersRoutes);
app.use('/internal/builders', buildersInternalRoutes);
// Crédits de programme (iÉlan, cohortes, partenaires) : panel idem-admin et offre institutionnelle, par clé de service.
app.use('/internal/programs', programsInternalRoutes);
// Transcription locale (Whisper) pour les services qui lisent des vidéos (iJury), par clé de service.
app.use('/internal/transcribe', transcribeRoutes);
// Débit du portefeuille pour un service interne sans portefeuille (offre aux organisations), par clé de service.
app.use('/internal/wallet', walletInternalRoutes);

// L'API n'a rien à indexer, sauf les images de partage : les robots des
// réseaux sociaux respectent robots.txt avant de les télécharger.
app.get('/robots.txt', (_req: Request, res: Response) => {
  res.type('text/plain').send('User-agent: *\nAllow: /og/\nDisallow: /\n');
});

// Prometheus metrics endpoint (no auth required for scraping)
app.use('/metrics', metricsRouter);
// Communication routes (strategy / calendar / flyers on demand)
app.use('/project', communicationRoutes);

// Finance module (Prévisions financières — module dédié)
app.use('/project', financeRoutes);

// Swagger setup
// La documentation cartographie toute la surface d'attaque : hors production
// seulement, sauf activation explicite.
if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_API_DOCS === 'true') {
  const swaggerSpec = swaggerJsdoc(swaggerOptions);
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}

app.get('/', (req: Request, res: Response) => {
  res.status(200).json({
    message: 'Welcome to idem API',
    status: 'healthy',
    timestamp: new Date().toISOString(),
  });
});

// Health check endpoint for monitoring probes
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'healthy',
    service: 'idem-api',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

app.use((req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Gestionnaire d'erreurs : Express ne le reconnaît qu'avec QUATRE paramètres.
// Il ne reflète plus l'origine de la requête (le middleware CORS s'en charge
// pour les seules origines autorisées) et ne renvoie jamais le message interne.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error & { status?: number; type?: string }, req: Request, res: Response, _next: NextFunction) => {
  if (err?.message === 'Not allowed by CORS') {
    res.status(403).json({ error: 'Origin not allowed' });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Payload too large' });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON body' });
    return;
  }
  logger.error('http.unhandled_error', {
    event: 'http.unhandled_error',
    method: req.method,
    path: req.originalUrl?.split('?')[0],
    error: err,
  });
  if (res.headersSent) return;
  res.status(500).json({ error: 'Internal Server Error' });
});


async function bootstrap() {
  await loadSecrets();
  checkAuthConfig();

  // Fournisseur de modèles (OpenRouter) : tracé au démarrage plutôt qu'à la
  // première génération, pour qu'une configuration incomplète se voie tout de
  // suite et non au milieu d'un business plan.
  if (isProviderConfigured(LLMProvider.OPENROUTER)) {
    console.log('AI provider: OpenRouter');
  } else {
    console.error(
      'OpenRouter NON CONFIGURÉ — toute génération IA échouera. Vérifiez OPENROUTER_API_KEY.'
    );
  }

  return startServer();
}

function startServer() {
  return app.listen(port, async () => {
    logger.info(`Server running on port ${port}`, {
      event: 'process.start',
      port: Number(port),
      node: process.version,
      logLevel: logger.level,
    });

    void import('../../ivision/core/src/creative.status').then(({ creativeStatus }) => logger.info('creative.status', { event: 'creative.status', ...creativeStatus() }));

    // Initialize MongoDB connection
    try {
      await mongoDBConnection.connect();
      console.log('MongoDB connection established successfully');

      // Bascule de fournisseur IA à chaud (platform_settings/ai) : relue toutes les 15 s.
      startAiRuntimeSync();

      // Initialize Mongoose models and create indexes
      console.log('Initializing MongoDB indexes...');
      await Promise.all([
        User.init(), // Creates all indexes defined in UserSchema
        Project.init(), // Creates all indexes defined in ProjectSchema
        ProjectRevision.init(), // Chronicle: unique (projectId, section, version) + log indexes
        CoherenceAlert.init(), // Coherence Guard: alertes de synchronisation inter-artefacts
        AiUsageEvent.init(), // Journal de consommation IA (+ TTL de rétention)
        // Facturation : index partiels uniques (un abonnement actif par
        // utilisateur ET par moteur, un Project Pass par projet, une facture
        // par période) qui garantissent l'absence de double facturation au
        // niveau de la base.
        BillingProduct.init(),
        BillingSubscription.init(),
        BillingPurchase.init(),
        // File des synchronisations vers iDeploy : la tâche de fond n'y
        // cherche que ce qui est dû, d'où l'index (statut, prochaine tentative).
        BillingSyncJob.init(),
        // Surcharges de prix (une par prix) et leur historique.
        PricingOverride.init(),
        PricingChange.init(),
        BillingInvoice.init(),
        CreditLedgerEntry.init(),
        // Encaissement : `depositId` et `reference` uniques (idempotence), file
        // de relecture, recherche support, et le compteur de crédits atomique.
        PaymentTransaction.init(),
        PaymentEvent.init(),
        PaymentCallbackRaw.init(),
        CreditBalance.init(),
        BillingSettings.init(),
        // Bêta premium : l'unicité de l'adresse empêche d'inviter deux fois la
        // même personne depuis deux imports successifs.
        BetaTester.init(),
        // Blog : l'adresse d'un billet est unique dans sa langue.
        BlogPost.init(),
        // Idem Builders : file d'examen, « ce compte est-il Builder ? », vitrine.
        BuilderApplication.init(),
        EmailLog.init(),
        // Quotas d'usage IA : un compteur par (utilisateur, groupe, période),
        // unique pour l'incrément conditionnel, purgé par TTL.
        UsageQuotaCounter.init(),
      ]);

      // Catalogue aligné sur la page de tarification publique. N'écrase jamais
      // un produit existant (un prix ajusté en production doit survivre au
      // redémarrage).
      await billingService.seedProducts();

      // Les prix effectifs — fichier de tarification surchargé par le panel —
      // sont recopiés sur les produits : tout le code qui lit `priceXaf` voit
      // ainsi le prix réellement appliqué, dès le démarrage.
      await pricingService.materialize();
      // Les offres au portefeuille suivent la grille réglée dans le panel (relue chaque minute).
      pricingService.startOfferRefresh();

      // Réglages commerciaux (bêta, mode d'application du barème, grâce).
      await billingSettingsService.ensureExists();
      // Plan du 29/11/2026 : surcharges d'avant la division par 2,5 retirées, soldes arrondis au crédit (une fois).
      await runPlan202611Migrations();
      pricingService.invalidate();
      await pricingService.refreshOffers();
      // Promotions : la bêta gratuite est créée au premier démarrage, puis pilotée depuis le panel.
      await promotionService.ensureDefaults();
      console.log('MongoDB indexes created successfully');

      // Réconciliation des paiements : le filet qui rattrape les callbacks
      // perdus et les livraisons échouées. Démarré après la base, sans quoi
      // le premier passage échouerait sur une connexion absente.
      startBillingScheduler();
    } catch (error) {
      logCritical('startup.mongodb_failed', { error });
      // Laisse aux transports fichiers le temps d'écrire la ligne critique.
      setTimeout(() => process.exit(1), 500);
      return;
    }

    // Initialize MinIO storage
    try {
      await storageService.initialize();
      console.log('MinIO storage initialized successfully');
    } catch (error) {
      logCritical('startup.storage_failed', { error });
    }

    // Initialiser le PdfService au démarrage pour optimiser les performances
    try {
      await PdfService.initialize();
      console.log('PdfService initialized successfully');
    } catch (error) {
      console.error('Failed to initialize PdfService:', error);
    }

    // Tester la connexion Redis au démarrage
    try {
      const redisConnected = await RedisConnection.testConnection();
      if (redisConnected) {
        console.log('Redis connection established successfully');
      } else {
        console.warn('Redis connection test failed - cache will be disabled');
      }
    } catch (error) {
      console.error('Redis connection error:', error);
    }
  });
}

const serverPromise = bootstrap().catch((err) => {
  logCritical('startup.failed', { error: err });
  setTimeout(() => process.exit(1), 500);
  return undefined;
});

async function shutdown(signal: string) {
  logger.info('process.shutdown', { event: 'process.shutdown', signal, uptimeS: Math.round(process.uptime()) });
  const server = await serverPromise;
  await PdfService.closeBrowser();
  await RedisConnection.disconnect();
  await mongoDBConnection.disconnect();
  server?.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
}

// Gestion propre de l'arrêt de l'application
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));


export default app;
