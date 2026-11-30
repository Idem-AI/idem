import { CreativityLevel, normalizeCreativity } from '../../models/creativity.model';
import { runtimeCall } from '../creativity/orchestrator';
import crypto from 'crypto';
import logger from '../../config/logger';
import { ProjectModel } from '../../models/project.model';
import { MotionVideo, VIDEO_TYPES, VideoType } from '../../models/motionVideo.model';
import {
  CommunicationContext,
  CommunicationModel,
  CommunicationPlan,
  CommunicationStrategy,
  ContentChannel,
  ContentIdea,
  EditorialCalendar,
  Flyer,
  FlyerFormat,
  MomentIdea,
  MomentSuggestion,
  PlanBrief,
  PlanStatus,
  Publication,
  PublicationStatus,
  SocialNetwork,
  StrategyBlock,
  StudioConversation,
  StudioThread,
  TrendSignal,
  VisualIntent,
  VisualOrigin,
} from '../../models/communication.model';
import {
  addDays,
  daysBetween,
  migrateLegacyCommunication,
  weekOfPeriod,
} from './communication.migration';
import { signedVisualImageUrl } from './visualUrl';
import { studioThreadsOf } from './studio-threads';
import type { ReferenceImage } from '../../../../ivision/core/src/reference/reference.analyzer';
import { flyerImageCacheKey, invalidateVisualImage } from './visualImageCache';
import { toContentChannel, toContentChannels } from './channels';
import { getSocialConnector } from '../Connectors/social-providers.config';
import { AssistedShare } from '../Connectors/social-connector.interface';
import { cacheService } from '../cache.service';

import { findDocument } from '../common/deliverable-documents';
import {
  MissingProjectInputsError,
  STRATEGY_REQUIRED_INPUTS,
  assessProjectInputs,
  missingAmong,
} from '../common/project-inputs';
import { GenericService } from '../common/generic.service';
import { AIChatMessage, PromptConfig, PromptService } from '../prompt.service';
import { AI_CONFIG, FeatureAIConfig } from '../../config/ai.config';
import { hasRoleRouting, roleConfig } from '../../config/creative-roles';
import { AGENT_COMMUNICATION_STRATEGY_PROMPT } from './prompts/agent-communication-strategy.prompt';
import { AGENT_CONTEXT_EXTRACTION_PROMPT } from './prompts/agent-context-extraction.prompt';
import { AGENT_EDITORIAL_CALENDAR_PROMPT } from './prompts/agent-editorial-calendar.prompt';
import { AGENT_TRENDS_SUMMARY_PROMPT } from './prompts/agent-trends-summary.prompt';
import { AGENT_MOMENT_SUGGESTIONS_PROMPT } from './prompts/agent-moment-suggestions.prompt';
import { AGENT_MOMENT_CONTENT_PROMPT } from './prompts/agent-moment-content.prompt';
import { AGENT_OCCASIONS_PROMPT } from './prompts/agent-occasions.prompt';
import { AGENT_PLAN_BRIEF_PROMPT } from './prompts/agent-plan-brief.prompt';
import { AGENT_PLAN_CONTENT_PROMPT } from './prompts/agent-plan-content.prompt';
import { demoTargetsOf } from '../video/demo-target.service';
import { AGENT_PLAN_VIDEO_PROMPT } from './prompts/agent-plan-video.prompt';
import { AGENT_PLAN_TRENDS_PROMPT } from './prompts/agent-plan-trends.prompt';
import { EDITORIAL_PRINCIPLES, PlanTrend, arcLine, checkItem, franchisesLine, keepTrends, normaliseFranchises, pillarQuota, quotaLine, sameAngle, snapToWeekday, toPillar, weekdayOf } from './plan/editorial';
import { beatCountFor, narrationCovers, narrationTarget, placeItem, planNarrationWords, wordsPerSecondOf } from './plan/placement';
import { ensureVideoShare, isVideoFormat, normaliseVideoDuration, normaliseVideoPlan } from './video/video.calendar';
// La composition des visuels : le moteur partagé iVision (apps/ivision/core), qui en confie la page au
// moteur de génération graphique (@idem/graphic-engine).
import { sectionHtml } from '@idem/graphic-engine';
import '../graphic/engine.host';
import {
  ComposedVisual,
  composeVisual,
  inferVisualIntent as coreInferVisualIntent,
  renderVisual,
  renderVisualHtml,
  VisualPorts,
} from '../../../../ivision/core/src/visual/visual.composer';
import { WrittenCopy } from '../../../../ivision/core/src/visual/visual.copy';
import { editVisual } from '../../../../ivision/core/src/visual/visual.edit';
import { visualBrandingFromKit } from '../../../../ivision/core/src/visual/visual.context';
import { ImageSourcingPreferences } from './imageSourcing.service';
import { ensureProjectArtDirection } from '../brand/artDirection.provider';
import { sanitizeSectionHtml } from '../../utils/sanitize-section-html';
import { markRevisionAsAI } from '../../utils/revision-context.util';
import { withAiUsage } from '../../utils/ai-usage-context.util';
import { SupportedLanguage } from '../../utils/request-language';

export type CommunicationStreamEvent =
  | { type: 'step-start'; step: string }
  | { type: 'step-complete'; step: string; payload: any }
  | { type: 'complete'; payload: CommunicationModel }
  // `code` et `missing` ne sont renseignés que pour les refus que l'interface
  // sait traiter — aujourd'hui l'absence des livrables dont la stratégie
  // dérive. Une panne reste un message, sans code.
  | { type: 'error'; message: string; code?: string; missing?: readonly string[] };

/**
 * Traduit une entrée de `ai.config.ts` en `PromptConfig` complet.
 *
 * Les appels du module ne transmettaient jusqu'ici que `provider` + `modelName`
 * de `communication.default`, en y greffant à la main les seuls `llmOptions`.
 * Deux réglages décidés en config étaient donc perdus en chemin :
 *  - le MODÈLE propre à la feature (la composition d'un visuel tournait sur le
 *    modèle par défaut du module, pas sur celui qu'on croyait avoir choisi) ;
 *  - les `fallbackModels` : un 503 « high demand » faisait échouer la
 *    génération sans seconde chance, alors que la chaîne de repli existait.
 *
 * Passer par cette fabrique rend l'oubli impossible : la config est la source
 * unique, l'appelant ne décrit plus que ce qui lui est spécifique.
 */
/**
 * Durée de vie du contexte et de la stratégie en cache. Leur clé porte
 * l'empreinte de tout ce dont ils dérivent (fiche, plan, prévisions, charte,
 * logo, direction artistique) : un changement crée une autre clé, l'ancienne
 * n'est jamais relue. Une expiration à deux heures ne protégeait donc de rien,
 * et faisait seulement repayer l'extraction puis la stratégie.
 */
const CONTENT_HASHED_TTL_S = 30 * 24 * 3600;

const promptConfigFor = (
  feature: FeatureAIConfig,
  userId: string,
  extra: Partial<PromptConfig> = {}
): PromptConfig => ({
  provider: feature.provider,
  modelName: feature.modelName,
  fallbackModels: feature.fallbackModels,
  promptType: feature.promptType,
  // Copie défensive : `runPrompt` traverse restrictionsService, qui écrête le
  // budget — sur l'objet partagé, l'écrêtage contaminerait tous les appels
  // suivants du process.
  llmOptions: { ...feature.llmOptions },
  userId,
  ...extra,
});

/**
 * CommunicationService — modular, token-efficient pipeline:
 *   1. extractContext()     cached, tiny JSON
 *   2. getTrendSignals()    cached, 3–5 short signals
 *   3. generateStrategy()   uses (context + trends)
 *   4. generateCalendar()   uses (context + strategy summary)
 *   5. generateFlyer()      ON-DEMAND for a single ContentIdea
 *
 * Intermediate outputs are cached in Redis so the UI can re-render quickly
 * and we never pay for a step twice.
 */
export class CommunicationService extends GenericService {
  private readonly collection = (userId: string) => `users/${userId}/projects`;

  constructor(promptService: PromptService) {
    super(promptService);
    logger.info('CommunicationService initialized.');
  }

  // --------------------------------------------------------------------------
  // Public read / write helpers
  // --------------------------------------------------------------------------

  /**
   * Le paquet complet de communication, lu et MIGRÉ.
   *
   * La migration est appliquée à la lecture plutôt que par un script de bascule :
   * un projet dormant depuis six mois se met à jour tout seul à sa réouverture,
   * et aucune fenêtre de maintenance n'est nécessaire. Elle est idempotente et
   * n'écrit qu'une fois (cf. `communication.migration.ts`).
   */
  async getCommunication(userId: string, projectId: string): Promise<CommunicationModel | null> {
    const project = await this.projectRepository.findById(projectId, this.collection(userId));
    if (!project) return null;
    const raw = (project.analysisResultModel as any)?.communication as CommunicationModel | null;
    if (!raw) return null;

    const { model, changed } = migrateLegacyCommunication(raw);
    if (changed) {
      // La conversion est persistée dès la première lecture : sinon chaque
      // requête la refait, et deux écritures concurrentes partiraient de deux
      // conversions distinctes.
      await this.patchCommunication(userId, projectId, () => model);
    }
    return model;
  }

  /**
   * Le paquet ALLÉGÉ, sans le HTML des visuels.
   *
   * Un visuel porte une page Tailwind complète (5 à 15 ko) ; trente visuels
   * faisaient donc 300 à 450 ko transportés à chaque ouverture du module, pour un
   * écran qui n'affiche que des PNG. Le HTML ne sert qu'à l'éditeur et au rendu,
   * qui le demandent par `getVisual` / `getFlyerImage`.
   */
  async getCommunicationLight(
    userId: string,
    projectId: string
  ): Promise<CommunicationModel | null> {
    const model = await this.getCommunication(userId, projectId);
    if (!model) return null;
    return {
      ...model,
      visuals: (model.visuals || []).map((visual) => ({
        ...this.withSignedUrl(projectId, visual),
        html: '',
      })),
      // Les publications portent une copie de l'URL du visuel : la resigner ici
      // évite qu'une publication ancienne pointe vers une URL désormais refusée.
      publications: (model.publications || []).map((publication) =>
        publication.flyerId
          ? { ...publication, imageUrl: signedVisualImageUrl(projectId, publication.flyerId) }
          : publication
      ),
      // Les champs V1 ne sont plus servis au front : il lit `plans` et `visuals`.
      calendar: undefined,
      moments: undefined,
      flyers: undefined,
      trends: undefined,
      momentSuggestions: undefined,
      // Les conversations ont leurs propres routes : le module n'en charge que la liste, à la demande.
      studio: undefined,
      studioThreads: undefined,
    };
  }

  /**
   * Écrit la conversation de l'atelier.
   *
   * Exposé pour `StudioService` plutôt que de lui donner accès à
   * `patchCommunication` : l'atelier n'a aucune raison de pouvoir toucher aux
   * périodes ou aux visuels autrement que par les méthodes dédiées.
   */
  async patchStudio(
    userId: string,
    projectId: string,
    studio: StudioConversation
  ): Promise<void> {
    await this.patchCommunication(userId, projectId, (existing) => ({ ...existing, studio }));
  }

  /**
   * Réécrit les conversations de l'atelier sur la version FRAÎCHE du modèle.
   *
   * L'ancien fil unique (`studio`) est rendu au patcher comme la conversation `main`, puis vidé :
   * il n'existe plus qu'une seule source après le premier écrit.
   */
  async patchStudioThreads(
    userId: string,
    projectId: string,
    patcher: (threads: StudioThread[]) => StudioThread[]
  ): Promise<void> {
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      studioThreads: patcher(studioThreadsOf(existing)),
      studio: { messages: [], updatedAt: new Date() },
    }));
  }

  // ── Vidéos motion design ─────────────────────────────────────────────────
  // Exposées pour `MotionVideoService`, qui ne doit toucher qu'à `videos`.

  async loadProjectForVideo(userId: string, projectId: string): Promise<ProjectModel | null> {
    return this.getProject(projectId, userId);
  }

  async listVideos(userId: string, projectId: string): Promise<MotionVideo[]> {
    const model = await this.getCommunication(userId, projectId);
    return model?.videos ?? [];
  }

  /** Remplace (ou ajoute) une vidéo. Relit le document avant d'écrire. */
  /** Le projet a-t-il déjà des photos à mettre en scène (visuels avec image de fond) ? */
  private async projectHasPhotos(userId: string, projectId: string | undefined): Promise<boolean> {
    if (!projectId) return false;
    try {
      const project: any = await this.loadProjectForVideo(userId, projectId);
      const visuals: any[] = project?.analysisResultModel?.communication?.visuals || [];
      return visuals.some((v) => v.backgroundImageUrl);
    } catch {
      return false;
    }
  }

  /** Rattache une vidéo au contenu du calendrier qui l'a demandée. */
  async linkVideoToContent(userId: string, projectId: string, contentId: string, videoId: string): Promise<void> {
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      plans: (existing.plans || []).map((plan) => ({
        ...plan,
        items: plan.items.map((item) => (item.id === contentId ? { ...item, videoIds: Array.from(new Set([...(item.videoIds || []), videoId])) } : item)),
      })),
    }));
  }

  /** Le contenu du calendrier (toutes périodes) par son identifiant. */
  async findPlanItem(userId: string, projectId: string, contentId: string): Promise<ContentIdea | null> {
    const project: any = await this.loadProjectForVideo(userId, projectId);
    for (const plan of project?.analysisResultModel?.communication?.plans || []) {
      const hit = (plan.items || []).find((i: ContentIdea) => i.id === contentId);
      if (hit) return hit;
    }
    return null;
  }

  async saveVideo(userId: string, projectId: string, video: MotionVideo): Promise<void> {
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      videos: [...(existing.videos || []).filter((v) => v.id !== video.id), video],
    }));
  }

  /** Modifie une vidéo à partir de son état EN BASE (et non d'une copie périmée). */
  async mutateVideo(
    userId: string,
    projectId: string,
    videoId: string,
    mutate: (video: MotionVideo) => MotionVideo
  ): Promise<MotionVideo | null> {
    let result: MotionVideo | null = null;
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      videos: (existing.videos || []).map((v) => {
        if (v.id !== videoId) return v;
        result = mutate(v);
        return result;
      }),
    }));
    return result;
  }

  async removeVideo(userId: string, projectId: string, videoId: string): Promise<boolean> {
    let removed = false;
    await this.patchCommunication(userId, projectId, (existing) => {
      const before = existing.videos || [];
      const videos = before.filter((v) => v.id !== videoId);
      removed = videos.length !== before.length;
      return { ...existing, videos };
    });
    return removed;
  }

  /** Rédaction des textes d'une vidéo : petit modèle, sans raisonnement. */
  async runVideoCopyPrompt(userId: string, system: string, user: string): Promise<string> {
    return this.promptService.runPrompt(promptConfigFor(AI_CONFIG.communication.video, userId), [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ]);
  }

  /**
   * Un appel vidéo à l'étage voulu par la jauge de créativité (`mechanical` → `reasoning`). Une
   * panne passagère (quota, réseau) ou une réponse vide est retentée une fois : un agent qui
   * tombe en repli ramène le film au choix du code, et les crans finissent par se ressembler.
   */
  async runVideoTieredPrompt(userId: string, system: string, user: string, tier: 'mechanical' | 'writing' | 'reasoning', kind: 'copy' | 'agents' = 'copy', role?: string): Promise<string> {
    // Un rôle logique configuré (modèle ou point d'accès dédiés, `config/creative-roles.ts`) l'emporte sur l'étage.
    const routed = role && hasRoleRouting(role) ? roleConfig(role, 'coder') : null;
    const base = routed
      ? routed
      : tier === 'reasoning' ? AI_CONFIG.communication.videoReasoning : tier === 'writing' ? AI_CONFIG.communication.videoWriting : kind === 'agents' ? AI_CONFIG.communication.videoAgents : AI_CONFIG.communication.video;
    const config = kind === 'agents' && tier !== 'mechanical' ? { ...base, promptType: 'communication_video_agents', llmOptions: { ...base.llmOptions, maxOutputTokens: Math.min(base.llmOptions?.maxOutputTokens ?? 1200, 1200) } } : base;
    const messages = [
      { role: 'system' as const, content: system },
      { role: 'user' as const, content: user },
    ];
    for (let attempt = 0; ; attempt++) {
      try {
        const text = await this.promptService.runPrompt(promptConfigFor(config, userId), messages);
        if (text && text.trim()) return text;
        if (attempt >= 1) return text;
      } catch (error) {
        if (attempt >= 1) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }

  /** Un agent de la vidéo (directeur artistique, animateur, sound designer, critique). */
  /** Un appel de composition de visuel (affiche, brief d'image) : IDEM et la passerelle d'iVision. */
  async runVisualPrompt(userId: string, feature: 'flyer' | 'imageBrief', messages: { role: string; content: string }[]): Promise<string> {
    return this.promptService.runPrompt(promptConfigFor(AI_CONFIG.communication[feature], userId), messages as AIChatMessage[]);
  }

  async runVideoAgentPrompt(userId: string, system: string, user: string): Promise<string> {
    return this.promptService.runPrompt(promptConfigFor(AI_CONFIG.communication.videoAgents, userId), [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ]);
  }

  /**
   * Un appel de modèle sur la configuration de l'atelier.
   *
   * L'atelier n'instancie pas son propre `PromptService` : il passe par celui du
   * module, donc par la même chaîne de repli et les mêmes quotas.
   */
  async runStudioPrompt(userId: string, messages: AIChatMessage[]): Promise<string> {
    return this.promptService.runPrompt(
      promptConfigFor(AI_CONFIG.communication.moment, userId),
      messages
    );
  }

  async updateStrategy(
    userId: string,
    projectId: string,
    strategy: CommunicationStrategy
  ): Promise<CommunicationModel | null> {
    return this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      strategy: {
        ...strategy,
        updatedAt: new Date(),
      },
    }));
  }

  /**
   * @deprecated Conservé pour l'ancienne route `calendar/:contentId`. Le contenu
   * est cherché dans TOUTES les périodes : la route ne connaît pas l'id de la
   * période, mais le contenu, lui, sait à laquelle il appartient.
   */
  async updateCalendarItem(
    userId: string,
    projectId: string,
    contentId: string,
    updates: Partial<ContentIdea>
  ): Promise<CommunicationModel | null> {
    const located = await this.findContentById(userId, projectId, contentId);
    if (located?.planId) {
      await this.updatePlanItem(userId, projectId, located.planId, contentId, updates);
      return this.getCommunication(userId, projectId);
    }
    logger.warn('[Communication] updateCalendarItem: content not found in any plan', {
      projectId,
      contentId,
    });
    return this.getCommunication(userId, projectId);
  }

  // --------------------------------------------------------------------------
  // 1. Context extraction
  // --------------------------------------------------------------------------

  async extractContext(
    userId: string,
    projectId: string,
    opts: { force?: boolean } = {}
  ): Promise<CommunicationContext> {
    logger.info(`[Communication] Extracting context`, { userId, projectId, force: opts.force });
    const project = await this.getProject(projectId, userId);
    if (!project) {
      logger.error(`[Communication] Project not found during context extraction`, { projectId });
      throw new Error(`Project not found: ${projectId}`);
    }

    const contentHash = this.hashProjectForContext(project);
    const cacheKey = cacheService.generateAIKey(
      'communication-context',
      userId,
      projectId,
      contentHash
    );

    if (!opts.force) {
      const cached = await cacheService.get<CommunicationContext>(cacheKey, {
        prefix: 'ai',
        ttl: CONTENT_HASHED_TTL_S,
      });
      if (cached) {
        logger.info(`[Communication] Context cache hit`, { projectId });
        return cached;
      }
    }
    logger.info(`[Communication] Context cache miss, running LLM extraction`, { projectId });

    // Compact input — explicitly avoid sending the full business plan.
    const projectSummary = this.buildProjectSummary(project);

    const messages: AIChatMessage[] = [
      {
        role: 'system',
        content: AGENT_CONTEXT_EXTRACTION_PROMPT,
      },
      {
        role: 'user',
        content: projectSummary,
      },
    ];

    const start = Date.now();
    const raw = await this.promptService.runPrompt(
      promptConfigFor(AI_CONFIG.communication.context, userId),
      messages
    );
    logger.info(`[Communication] Context extraction LLM complete`, {
      projectId,
      durationMs: Date.now() - start,
    });
    const parsed = this.safeJson<Partial<CommunicationContext>>(raw) ?? {};

    const branding = project.analysisResultModel?.branding;
    const context: CommunicationContext = {
      brandName: parsed.brandName || project.name,
      ...((project as any)?.additionalInfos?.country ? { country: (project as any).additionalInfos.country } : {}),
      businessType: parsed.businessType || project.type || 'business',
      valueProposition: parsed.valueProposition || project.longDescription || project.description || '',
      targetAudience: parsed.targetAudience || project.targets || '',
      objectives: Array.isArray(parsed.objectives) ? parsed.objectives! : [],
      tone: parsed.tone || 'clear, confident, helpful',
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords! : [],
      // Ramenés vers l'énumération : le modèle répond « Instagram », « LinkedIn »
      // ou « Réseaux sociaux » en texte libre, et ces valeurs traversaient tout
      // le module — d'où une clé de traduction introuvable affichée telle quelle
      // et la même icône pour tous les réseaux.
      channels: toContentChannels(parsed.channels).length
        ? toContentChannels(parsed.channels)
        : ['linkedin', 'instagram'],
      language: parsed.language || 'en',
      // La même traduction de la charte que dans iVision (moteur partagé) : couleurs, polices,
      // logos hébergés d'abord, SVG en ligne en data-URI pour une charte sans PNG.
      branding: visualBrandingFromKit(branding),
      // Recopiée dans le contexte pour que la composition d'un visuel n'ait pas
      // à recharger le projet — et pour que le hash de contexte change quand la
      // direction artistique change, ce qui invalide les visuels devenus
      // incohérents avec la marque.
      // Provisionnée si la charte n'a pas encore été générée : le module est
      // utilisable seul, et un visuel sans parti pris est exactement le défaut
      // qu'on corrige.
      artDirection: await ensureProjectArtDirection(this.promptService, userId, projectId, project),
      extractedAt: new Date(),
    };

    await cacheService.set(cacheKey, context, { prefix: 'ai', ttl: CONTENT_HASHED_TTL_S });

    // Persist on the project so the UI has it offline.
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      context,
    }));

    return context;
  }

  // --------------------------------------------------------------------------
  // 2. Trend signals (cached first — periodic jobs / APIs go here later)
  // --------------------------------------------------------------------------

  async getTrendSignals(
    userId: string,
    projectId: string,
    context: CommunicationContext
  ): Promise<TrendSignal[]> {
    logger.info(`[Communication] Getting trend signals`, { userId, projectId });
    const bucket = this.trendBucketKey(context);
    const cached = await cacheService.get<TrendSignal[]>(bucket, {
      prefix: 'trends',
      ttl: 60 * 60 * 24, // 24h
    });
    if (cached && cached.length > 0) {
      logger.info(`[Communication] Trends cache hit`, { bucket });
      return cached;
    }
    logger.info(`[Communication] Trends cache miss, running LLM summary`, { bucket });

    const messages: AIChatMessage[] = [
      { role: 'system', content: AGENT_TRENDS_SUMMARY_PROMPT },
      {
        role: 'user',
        content: JSON.stringify({
          businessType: context.businessType,
          keywords: context.keywords,
          channels: context.channels,
        }),
      },
    ];

    const raw = await this.promptService.runPrompt(
      promptConfigFor(AI_CONFIG.communication.trends, userId),
      messages
    );
    const parsed = this.safeJson<{ signals: Partial<TrendSignal>[] }>(raw);
    const signals: TrendSignal[] = (parsed?.signals || [])
      .filter((s) => s && s.label)
      .slice(0, 5)
      .map((s, idx) => ({
        id: s.id || `trend-${idx + 1}`,
        label: s.label!,
        description: s.description,
        relevance: typeof s.relevance === 'number' ? s.relevance : 0.5,
        source: s.source,
        capturedAt: new Date(),
      }));

    await cacheService.set(bucket, signals, { prefix: 'trends', ttl: 60 * 60 * 24 });
    return signals;
  }

  // --------------------------------------------------------------------------
  // 3. Strategy
  // --------------------------------------------------------------------------

  async generateStrategy(
    userId: string,
    projectId: string,
    opts: { force?: boolean; streamCallback?: (e: CommunicationStreamEvent) => Promise<void> } = {}
  ): Promise<CommunicationStrategy> {
    logger.info(`[Communication] Generating strategy`, { userId, projectId, force: opts.force });

    // Avant tout appel de modèle : la stratégie dérive du business plan et des
    // prévisions financières, et sans eux il n'y a rien à en déduire.
    const project = await this.getProject(projectId, userId);
    if (!project) {
      throw new Error(`Project not found: ${projectId}`);
    }
    this.assertStrategyInputs(project);

    const stream = opts.streamCallback;
    await stream?.({ type: 'step-start', step: 'context' });
    const context = await this.extractContext(userId, projectId);
    await stream?.({ type: 'step-complete', step: 'context', payload: context });

    await stream?.({ type: 'step-start', step: 'trends' });
    const trends = await this.getTrendSignals(userId, projectId, context);
    await stream?.({ type: 'step-complete', step: 'trends', payload: trends });

    // Les chiffres du projet, tels quels. Le contexte extrait est volontairement
    // minuscule — dix champs, aucun montant : il ne peut pas porter un prix ni
    // un budget, et une stratégie qui ne les connaît pas propose des canaux que
    // le projet ne peut pas payer.
    const foundations = this.buildStrategyFoundations(project);

    const cacheKey = cacheService.generateAIKey(
      'communication-strategy',
      userId,
      projectId,
      // Sans `extractedAt` : la date change à chaque extraction du contexte, et
      // régénérait la stratégie (rôle `reasoning`) sans que rien n'ait bougé.
      this.shortHash({ context: { ...context, extractedAt: undefined }, foundations, trendIds: trends.map((t) => t.id) })
    );
    if (!opts.force) {
      const cached = await cacheService.get<CommunicationStrategy>(cacheKey, {
        prefix: 'ai',
        ttl: CONTENT_HASHED_TTL_S,
      });
      if (cached) {
        await stream?.({ type: 'step-complete', step: 'strategy', payload: cached });
        return cached;
      }
    }

    await stream?.({ type: 'step-start', step: 'strategy' });
    const messages: AIChatMessage[] = [
      { role: 'system', content: AGENT_COMMUNICATION_STRATEGY_PROMPT },
      {
        role: 'user',
        content:
          'CONTEXT:\n' +
          JSON.stringify(context) +
          (foundations ? `\n\n${foundations}` : '') +
          '\n\nTRENDS:\n' +
          JSON.stringify(trends.map((t) => ({ label: t.label, description: t.description }))),
      },
    ];
    const raw = await this.promptService.runPrompt(
      promptConfigFor(AI_CONFIG.communication.strategy, userId),
      messages
    );
    const parsed = this.safeJson<{ summary: string; blocks: StrategyBlock[] }>(raw);

    const strategy: CommunicationStrategy = {
      summary: parsed?.summary || '',
      blocks: Array.isArray(parsed?.blocks)
        ? parsed!.blocks.map((b, idx) => ({
            id: b.id || `block-${idx + 1}`,
            kind: (b.kind as StrategyBlock['kind']) || 'custom',
            title: b.title || 'Block',
            body: b.body || '',
          }))
        : [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await cacheService.set(cacheKey, strategy, { prefix: 'ai', ttl: CONTENT_HASHED_TTL_S });
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      strategy,
      trends,
    }));
    await stream?.({ type: 'step-complete', step: 'strategy', payload: strategy });
    return strategy;
  }

  // --------------------------------------------------------------------------
  // 4. Calendrier éditorial — DÉPRÉCIÉ, délégué aux périodes
  // --------------------------------------------------------------------------

  /**
   * @deprecated Conservé pour l'ancienne route `generate-calendar`. Il DÉLÈGUE
   * désormais aux périodes et renvoie une vue `EditorialCalendar` du plan créé.
   *
   * Écrire encore `communication.calendar` serait un piège : la migration ne se
   * rejoue pas (le schéma est marqué à jour), donc ce calendrier resterait
   * invisible pour toujours à côté des périodes. Un seul chemin de données.
   */
  async generateCalendar(
    userId: string,
    projectId: string,
    opts: {
      force?: boolean;
      rhythm?: 'weekly' | 'biweekly' | 'monthly';
      horizonWeeks?: number;
      streamCallback?: (e: CommunicationStreamEvent) => Promise<void>;
    } = {}
  ): Promise<EditorialCalendar> {
    const horizonWeeks = Math.min(12, Math.max(1, opts.horizonWeeks || 4));
    const rhythm = opts.rhythm || 'weekly';
    const postsPerWeek = rhythm === 'monthly' ? 1 : rhythm === 'biweekly' ? 2 : 3;
    const start = new Date().toISOString().slice(0, 10);
    const end = addDays(start, horizonWeeks * 7 - 1);

    logger.info('[Communication] generateCalendar delegating to a plan', {
      projectId,
      start,
      end,
      postsPerWeek,
    });

    // Réutiliser le plan créé par un appel précédent de cette même route, plutôt
    // que d'en empiler un par clic sur « Régénérer ».
    const existingPlans = await this.listPlans(userId, projectId);
    const legacyPlan = existingPlans.find((plan) => plan.id.startsWith('plan-legacy-route-'));

    const plan =
      legacyPlan && !opts.force
        ? legacyPlan
        : legacyPlan
          ? ((await this.updatePlan(userId, projectId, legacyPlan.id, { start, end, postsPerWeek })) ??
            legacyPlan)
          : await this.createLegacyRoutePlan(userId, projectId, start, end, postsPerWeek);

    const generated = await this.generatePlan(userId, projectId, plan.id, {
      streamCallback: opts.streamCallback,
    });

    const calendar: EditorialCalendar = {
      rhythm,
      horizonWeeks,
      items: generated.items,
      createdAt: generated.createdAt,
      updatedAt: generated.updatedAt,
    };
    await opts.streamCallback?.({ type: 'step-complete', step: 'calendar', payload: calendar });
    return calendar;
  }

  /** Période créée par l'ancienne route, reconnaissable à son id. */
  private async createLegacyRoutePlan(
    userId: string,
    projectId: string,
    start: string,
    end: string,
    postsPerWeek: number
  ): Promise<CommunicationPlan> {
    const plan = await this.createPlan(userId, projectId, {
      name: this.defaultPlanName(start, end),
      start,
      end,
      postsPerWeek,
    });
    const renamed: CommunicationPlan = { ...plan, id: `plan-legacy-route-${plan.id}` };
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      plans: (existing.plans || []).map((item) => (item.id === plan.id ? renamed : item)),
    }));
    return renamed;
  }

  // --------------------------------------------------------------------------
  // 4bis. PÉRIODES — le cœur de la V2
  //
  // Une période porte des DATES RÉELLES et s'ajoute aux autres. Deux
  // conséquences directes sur le code :
  //  - le prompt de contenus reçoit `[start, end]`, plus « aujourd'hui + N
  //    semaines » : planifier décembre en novembre devient possible ;
  //  - régénérer une période ne touche que la sienne, donc plus aucun visuel
  //    ne perd son contenu propriétaire.
  // --------------------------------------------------------------------------

  async listPlans(userId: string, projectId: string): Promise<CommunicationPlan[]> {
    const model = await this.getCommunication(userId, projectId);
    return this.sortPlans(model?.plans || []);
  }

  async getPlan(
    userId: string,
    projectId: string,
    planId: string
  ): Promise<CommunicationPlan | null> {
    const model = await this.getCommunication(userId, projectId);
    return model?.plans?.find((plan) => plan.id === planId) ?? null;
  }

  /**
   * Crée une période VIDE. Aucun appel IA, aucun crédit : l'utilisateur décrit
   * sa fenêtre, voit les occasions qui y tombent, puis décide de générer.
   *
   * Séparer la création de la génération évite de facturer un plan dont les dates
   * étaient fausses — le cas le plus courant du premier essai.
   */
  async createPlan(
    userId: string,
    projectId: string,
    input: {
      name: string;
      objective?: string;
      start: string;
      end: string;
      kind?: CommunicationPlan['kind'];
      postsPerWeek?: number;
      channels?: ContentChannel[];
    }
  ): Promise<CommunicationPlan> {
    const period = this.normalisePeriod(input.start, input.end);
    // Le contexte n'est lu QUE si l'appelant n'a pas choisi ses canaux : créer une
    // période doit être instantané et gratuit, et `extractContext` est un appel de
    // modèle quand son cache est froid.
    const channels = input.channels?.length
      ? this.normaliseChannels(input.channels, undefined)
      : this.normaliseChannels(undefined, await this.extractContext(userId, projectId));

    const plan: CommunicationPlan = {
      id: `plan-${Date.now().toString(36)}-${crypto.randomInt(1e6).toString(36)}`,
      name: (input.name || '').trim() || this.defaultPlanName(period.start, period.end),
      objective: (input.objective || '').trim(),
      period,
      kind: input.kind === 'campaign' ? 'campaign' : 'regular',
      postsPerWeek: Math.min(7, Math.max(1, Math.round(input.postsPerWeek || 3))),
      channels,
      items: [],
      status: 'draft',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      plans: [...(existing.plans || []), plan],
    }));
    logger.info('[Communication] Plan created', { projectId, planId: plan.id, period });
    return plan;
  }

  /**
   * Génère le brief PUIS les contenus d'une période, en deux appels.
   *
   * Deux appels et non un : le brief décide de l'angle et des thèmes, les
   * contenus l'exécutent. Tout demander d'un coup produisait des contenus qui
   * ne servaient aucun thème — le modèle inventait l'angle en écrivant la
   * première idée, puis l'oubliait.
   */
  async generatePlan(
    userId: string,
    projectId: string,
    planId: string,
    opts: { streamCallback?: (e: CommunicationStreamEvent) => Promise<void> } = {}
  ): Promise<CommunicationPlan> {
    const stream = opts.streamCallback;
    const existingPlan = await this.getPlan(userId, projectId, planId);
    if (!existingPlan) throw new Error(`Plan not found: ${planId}`);

    await stream?.({ type: 'step-start', step: 'context' });
    const context = await this.extractContext(userId, projectId);
    await stream?.({ type: 'step-complete', step: 'context', payload: context });

    // ── Occasions de la fenêtre ET tendances du web, en parallèle : les deux
    // ancrent le plan dans le réel. Chacune est annoncée DÈS qu'elle arrive.
    await stream?.({ type: 'step-start', step: 'trends' });
    await stream?.({ type: 'step-start', step: 'occasions' });
    const [occasions, trends] = await Promise.all([
      this.getOccasions(userId, projectId, existingPlan.period.start, existingPlan.period.end).then(
        async (found) => {
          await stream?.({ type: 'step-complete', step: 'occasions', payload: found });
          return found;
        }
      ),
      this.researchPlanTrends(userId, projectId, existingPlan, context).then(async (found) => {
        await stream?.({ type: 'step-complete', step: 'trends', payload: found });
        return found;
      }),
    ]);

    // ── Le brief de la période, dérivé de la boussole et des tendances
    await stream?.({ type: 'step-start', step: 'brief' });
    const brief = await this.generatePlanBrief(userId, projectId, existingPlan, context, occasions, trends);
    await stream?.({ type: 'step-complete', step: 'brief', payload: brief });

    // ── Les contenus datés (lots parallèles, annoncés au fil de l'eau), puis le plan de chaque vidéo
    await stream?.({ type: 'step-start', step: 'content' });
    const items = await this.generatePlanContent(userId, existingPlan, context, brief, projectId, stream);
    await stream?.({ type: 'step-complete', step: 'content', payload: items.length });

    const generated: CommunicationPlan = {
      ...existingPlan,
      brief,
      // Les contenus déjà porteurs d'un visuel SURVIVENT à une régénération :
      // l'utilisateur les a payés, et c'est exactement ce que la V1 perdait.
      items: [...existingPlan.items.filter((item) => (item.flyerIds?.length ?? 0) > 0 || (item.videoIds?.length ?? 0) > 0), ...items],
      status: existingPlan.status === 'draft' ? 'active' : existingPlan.status,
      generatedAt: new Date(),
      updatedAt: new Date(),
    };

    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      plans: (existing.plans || []).map((plan) => (plan.id === planId ? generated : plan)),
    }));

    logger.info('[Communication] Plan generated', {
      projectId,
      planId,
      items: generated.items.length,
    });
    return generated;
  }

  async updatePlan(
    userId: string,
    projectId: string,
    planId: string,
    patch: {
      name?: string;
      objective?: string;
      start?: string;
      end?: string;
      postsPerWeek?: number;
      channels?: ContentChannel[];
      status?: PlanStatus;
      brief?: PlanBrief;
    }
  ): Promise<CommunicationPlan | null> {
    let updated: CommunicationPlan | null = null;
    await this.patchCommunication(userId, projectId, (existing) => {
      const plans = (existing.plans || []).map((plan) => {
        if (plan.id !== planId) return plan;
        const period =
          patch.start || patch.end
            ? this.normalisePeriod(patch.start || plan.period.start, patch.end || plan.period.end)
            : plan.period;
        updated = {
          ...plan,
          name: patch.name?.trim() || plan.name,
          objective: patch.objective !== undefined ? patch.objective : plan.objective,
          period,
          postsPerWeek:
            patch.postsPerWeek !== undefined
              ? Math.min(7, Math.max(1, Math.round(patch.postsPerWeek)))
              : plan.postsPerWeek,
          channels: patch.channels?.length ? patch.channels : plan.channels,
          status: patch.status || plan.status,
          brief: patch.brief || plan.brief,
          // Les rangs de semaine suivent la nouvelle borne de départ : sans ce
          // recalcul, décaler une période désordonnait tout son affichage.
          items: plan.items.map((item) => ({
            ...item,
            week: weekOfPeriod(period.start, (item.scheduledFor || period.start).slice(0, 10)),
          })),
          updatedAt: new Date(),
        };
        return updated;
      });
      return { ...existing, plans };
    });
    return updated;
  }

  /**
   * Archive une période. Jamais de suppression dure : les visuels déjà produits
   * y sont rattachés, et c'est précisément en effaçant un calendrier que la V1
   * les rendait inatteignables.
   */
  async archivePlan(userId: string, projectId: string, planId: string): Promise<boolean> {
    const updated = await this.updatePlan(userId, projectId, planId, { status: 'archived' });
    return !!updated;
  }

  async updatePlanItem(
    userId: string,
    projectId: string,
    planId: string,
    itemId: string,
    updates: Partial<ContentIdea>
  ): Promise<CommunicationPlan | null> {
    let updated: CommunicationPlan | null = null;
    // Format et durée posés par le calendrier : une édition ne les change pas (le minutage en dépend).
    const lockedItem = (await this.getPlan(userId, projectId, planId))?.items.find((i) => i.id === itemId);
    if (lockedItem?.formatLocked) {
      delete updates.videoDurationSec;
      delete updates.visualFormat;
      delete updates.videoFormat;
    }
    delete (updates as Partial<ContentIdea>).formatLocked;
    // Un type de vidéo inconnu ne s'enregistre pas (il casserait la génération).
    if (updates.videoType !== undefined && !VIDEO_TYPES.includes(updates.videoType as VideoType)) delete updates.videoType;
    if (updates.videoDurationSec !== undefined) {
      const duration = normaliseVideoDuration(updates.videoDurationSec);
      if (duration) updates.videoDurationSec = duration;
      else delete updates.videoDurationSec;
    }
    // Le plan de la vidéo (voix off activée ou non, ton, déroulé) : remis en forme, jamais enregistré tel quel.
    if (updates.videoPlan !== undefined) {
      const plan = normaliseVideoPlan(updates.videoPlan);
      if (plan) updates.videoPlan = plan;
      else delete updates.videoPlan;
    }
    await this.patchCommunication(userId, projectId, (existing) => {
      const plans = (existing.plans || []).map((plan) => {
        if (plan.id !== planId) return plan;
        const items = plan.items.map((item) => {
          if (item.id !== itemId) return item;
          const scheduledFor = updates.scheduledFor
            ? this.clampToPeriod(updates.scheduledFor, plan.period)
            : item.scheduledFor;
          const merged = { ...item, ...updates };
          // Le réseau change : le cadrage suit (le code le décide, l'utilisateur ne le règle pas).
          const placed =
            updates.channel && updates.channel !== item.channel && item.formatLocked
              ? placeItem(merged, isVideoFormat(merged.format))
              : merged;
          return {
            ...placed,
            id: item.id,
            planId: plan.id,
            scheduledFor,
            week: weekOfPeriod(plan.period.start, scheduledFor),
          };
        });
        updated = { ...plan, items, updatedAt: new Date() };
        return updated;
      });
      return { ...existing, plans };
    });
    return updated;
  }

  /** Ajoute un contenu à la main dans une période (sans IA). */
  async addPlanItem(
    userId: string,
    projectId: string,
    planId: string,
    input: Partial<ContentIdea> & { title: string }
  ): Promise<ContentIdea | null> {
    const plan = await this.getPlan(userId, projectId, planId);
    if (!plan) return null;

    const scheduledFor = this.clampToPeriod(
      input.scheduledFor || new Date().toISOString().slice(0, 10),
      plan.period
    );
    const item: ContentIdea = {
      id: `content-${Date.now().toString(36)}-${crypto.randomInt(1e6).toString(36)}`,
      title: input.title.trim(),
      hook: input.hook || '',
      description: input.description || '',
      format: input.format || 'post',
      channel: toContentChannel(input.channel) || plan.channels[0] || 'linkedin',
      scheduledFor,
      week: weekOfPeriod(plan.period.start, scheduledFor),
      hashtags: Array.isArray(input.hashtags) ? input.hashtags.slice(0, 6) : [],
      callToAction: input.callToAction || '',
      intent: input.intent,
      status: 'idea',
      flyerIds: [],
      planId,
      occasion: input.occasion,
      occasionDate: input.occasionDate,
      caption: input.caption,
    };

    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      plans: (existing.plans || []).map((p) =>
        p.id === planId ? { ...p, items: [...p.items, item], updatedAt: new Date() } : p
      ),
    }));
    return item;
  }

  async removePlanItem(
    userId: string,
    projectId: string,
    planId: string,
    itemId: string
  ): Promise<boolean> {
    let removed = false;
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      plans: (existing.plans || []).map((plan) => {
        if (plan.id !== planId) return plan;
        const items = plan.items.filter((item) => {
          const keep = item.id !== itemId;
          if (!keep) removed = true;
          return keep;
        });
        return { ...plan, items, updatedAt: new Date() };
      }),
    }));
    return removed;
  }

  /**
   * Occasions qui tombent dans une fenêtre de dates.
   *
   * Mis en cache par fenêtre ET par secteur : le calendrier national d'un pays
   * ne dépend pas du projet, et deux périodes qui se recouvrent ne doivent pas
   * payer deux fois la même liste.
   */
  async getOccasions(
    userId: string,
    projectId: string,
    from: string,
    to: string,
    opts: { force?: boolean } = {}
  ): Promise<MomentSuggestion[]> {
    const context = await this.extractContext(userId, projectId);
    const project = await this.getProject(projectId, userId);
    const country = (project as any)?.additionalInfos?.country || '';
    const window = this.normalisePeriod(from, to);

    const cacheKey = cacheService.generateAIKey(
      'communication-occasions',
      'shared',
      country || 'unknown',
      this.shortHash({
        businessType: context.businessType,
        start: window.start,
        end: window.end,
      })
    );
    if (!opts.force) {
      const cached = await cacheService.get<MomentSuggestion[]>(cacheKey, {
        prefix: 'ai',
        ttl: 60 * 60 * 24 * 7,
      });
      if (cached) return cached;
    }

    const systemPrompt = this.applyPlaceholders(AGENT_OCCASIONS_PROMPT, {
      WINDOW_START: window.start,
      WINDOW_END: window.end,
      TODAY: new Date().toISOString().slice(0, 10),
      COUNTRY: country || 'unspecified',
    });

    const raw = await this.promptService.runPrompt(
      promptConfigFor(AI_CONFIG.communication.occasions, userId),
      [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: JSON.stringify({
            businessType: context.businessType,
            keywords: context.keywords,
            tone: context.tone,
            targetAudience: context.targetAudience,
            language: context.language,
          }),
        },
      ]
    );

    const parsed = this.safeJson<{ suggestions: Partial<MomentSuggestion>[] }>(raw);
    const suggestions: MomentSuggestion[] = (parsed?.suggestions || [])
      .filter((item) => item && item.occasion)
      // Le filtre de fenêtre est REFAIT en code : une date hors période rendrait
      // le contenu inutilisable, et c'est exactement le genre de contrainte qu'on
      // ne laisse pas au modèle.
      .filter((item) => !item.date || (item.date >= window.start && item.date <= window.end))
      .slice(0, 8)
      .map((item, index) => ({
        id: item.id || `occasion-${index + 1}`,
        occasion: item.occasion!,
        date: item.date,
        intent: (item.intent as VisualIntent) || 'celebration',
        angle: item.angle || '',
        why: item.why,
        emoji: item.emoji,
      }))
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    await cacheService.set(cacheKey, suggestions, { prefix: 'ai', ttl: 60 * 60 * 24 * 7 });
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      occasionSuggestions: suggestions,
    }));
    return suggestions;
  }

  // ---- Internes aux périodes ----------------------------------------------

  /** Nombre de contenus attendus : la cadence × la durée, jamais demandé à l'utilisateur. */
  private expectedItemCount(plan: CommunicationPlan): number {
    const days = daysBetween(plan.period.start, plan.period.end);
    const count = Math.round((days / 7) * plan.postsPerWeek);
    // Plafond à 40 : au-delà, la sortie JSON dépasse le budget de tokens et
    // revient tronquée — donc perdue en entier.
    return Math.min(40, Math.max(1, count));
  }

  /**
   * Tendances ACTUELLES du projet, lues sur le web avant de planifier (appel fondé,
   * sources réelles). Cache 3 jours par secteur × pays × mois : deux périodes du même
   * mois ne repaient pas la recherche. Sans source ou en cas d'échec, repli sur les
   * signaux de tendance déjà en cache (sans web) — la génération n'est jamais bloquée.
   */
  private async researchPlanTrends(
    userId: string,
    projectId: string,
    plan: CommunicationPlan,
    context: CommunicationContext
  ): Promise<PlanTrend[]> {
    const project = await this.getProject(projectId, userId);
    const country = (project as any)?.additionalInfos?.country || '';
    const cacheKey = cacheService.generateAIKey(
      'communication-plan-trends',
      'shared',
      country || 'unknown',
      this.shortHash({
        businessType: context.businessType,
        keywords: (context.keywords || []).slice(0, 6),
        month: plan.period.start.slice(0, 7),
        language: context.language,
      })
    );
    const today = new Date().toISOString().slice(0, 10);
    const cached = await cacheService.get<PlanTrend[]>(cacheKey, { prefix: 'ai', ttl: 60 * 60 * 24 * 3 });
    if (cached?.length) return cached;

    try {
      const system = this.applyPlaceholders(AGENT_PLAN_TRENDS_PROMPT, {
        PERIOD_START: plan.period.start,
        PERIOD_END: plan.period.end,
      });
      const result = await this.promptService.runGroundedResearch(
        promptConfigFor(AI_CONFIG.communication.planTrends, userId),
        [
          { role: 'system', content: system },
          {
            role: 'user',
            content: JSON.stringify({
              businessType: context.businessType,
              keywords: context.keywords,
              targetAudience: context.targetAudience,
              country: country || undefined,
              channels: plan.channels,
              language: context.language,
              objective: plan.objective || undefined,
            }),
          },
        ]
      );
      const parsed = this.safeJson<{ trends: unknown }>(result.text);
      // Seules les tendances notées 7/10 au moins restent ; chacune porte sa date d'observation.
      const trends = keepTrends(parsed?.trends, today, result.sources[0]?.domain);
      if (trends.length) {
        await cacheService.set(cacheKey, trends, { prefix: 'ai', ttl: 60 * 60 * 24 * 3 });
        return trends;
      }
    } catch (error) {
      logger.warn('[Communication] Plan trends research failed, falling back', {
        projectId,
        error: (error as Error)?.message,
      });
    }

    // Repli : signaux sans web (cache sectoriel 24 h), jamais bloquant.
    try {
      const signals = await this.getTrendSignals(userId, projectId, context);
      return signals.map((s) => ({ label: s.label, description: s.description, observedAt: today }));
    } catch {
      return [];
    }
  }

  private async generatePlanBrief(
    userId: string,
    projectId: string,
    plan: CommunicationPlan,
    context: CommunicationContext,
    occasions: MomentSuggestion[],
    trends: PlanTrend[] = []
  ): Promise<PlanBrief> {
    const days = daysBetween(plan.period.start, plan.period.end);
    const systemPrompt = this.applyPlaceholders(AGENT_PLAN_BRIEF_PROMPT, {
      PLAN_NAME: plan.name,
      PERIOD_START: plan.period.start,
      PERIOD_END: plan.period.end,
      PERIOD_WEEKS: String(Math.max(1, Math.ceil(days / 7))),
      PERIOD_DAYS: String(days),
      PLAN_KIND: plan.kind,
      PLAN_OBJECTIVE: plan.objective || '(not stated — infer it from the brand compass)',
      PLAN_CHANNELS: plan.channels.join(', '),
      PERIOD_OCCASIONS:
        occasions.map((o) => `${o.date || '?'} — ${o.occasion}`).join(' · ') || '(none)',
      PERIOD_TRENDS:
        trends
          .map((t) => `${t.label}${t.description ? ` (${t.description})` : ''}${t.mechanism ? ` — mechanism: ${t.mechanism}` : ''}${t.observedAt ? ` — seen ${t.observedAt}` : ''}`)
          .join(' · ') || '(none found)',
      PRINCIPLES: EDITORIAL_PRINCIPLES,
    });

    const compass = await this.compassForPrompt(userId, projectId);
    const raw = await this.promptService.runPrompt(
      promptConfigFor(AI_CONFIG.communication.planBrief, userId),
      [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content:
            'CONTEXT:\n' +
            JSON.stringify({
              brandName: context.brandName,
              businessType: context.businessType,
              valueProposition: context.valueProposition,
              targetAudience: context.targetAudience,
              tone: context.tone,
              keywords: context.keywords,
              language: context.language,
            }) +
            '\n\nBRAND COMPASS:\n' +
            compass,
        },
      ]
    );

    const parsed = this.safeJson<Partial<PlanBrief>>(raw) ?? {};
    return {
      angle: parsed.angle || '',
      keyMessage: parsed.keyMessage || '',
      themes: Array.isArray(parsed.themes)
        ? parsed.themes
            .filter((theme) => theme && theme.label)
            .slice(0, 4)
            .map((theme) => ({ label: theme.label, why: theme.why || '' }))
        : [],
      successSignals: Array.isArray(parsed.successSignals)
        ? parsed.successSignals.filter(Boolean).slice(0, 3)
        : [],
      audience: typeof parsed.audience === 'string' ? parsed.audience.slice(0, 200) : undefined,
      // Un rendez-vous hebdomadaire n'a de sens que si la période contient plusieurs semaines.
      franchises: days >= 21 ? normaliseFranchises(parsed.franchises) : [],
      occasions: occasions
        .filter((occasion) => occasion.date)
        .map((occasion) => ({ label: occasion.occasion, date: occasion.date! })),
      trends,
    };
  }

  /** Exécute des tâches avec un plafond de parallélisme (le fournisseur limite les appels simultanés). */
  private async pool<T, R>(inputs: T[], limit: number, task: (input: T, index: number) => Promise<R>): Promise<R[]> {
    const results: R[] = new Array(inputs.length);
    let next = 0;
    const worker = async () => {
      for (let i = next++; i < inputs.length; i = next++) results[i] = await task(inputs[i], i);
    };
    await Promise.all(Array.from({ length: Math.min(limit, inputs.length) }, worker));
    return results;
  }

  /**
   * Les contenus de la période, en LOTS parallèles de ≈ 8 contenus, chacun sur sa
   * tranche de dates. Un seul gros JSON (jusqu'à 40 contenus) était lent et revenait
   * tronqué — donc perdu en entier ; des lots courts vont en parallèle (temps = celui
   * du plus long lot) et un lot raté n'en perd qu'un, rejoué une fois.
   */
  private async generatePlanContent(
    userId: string,
    plan: CommunicationPlan,
    context: CommunicationContext,
    brief: PlanBrief,
    projectId?: string,
    stream?: (e: CommunicationStreamEvent) => Promise<void>
  ): Promise<ContentIdea[]> {
    const itemCount = this.expectedItemCount(plan);
    const channelEnum = plan.channels.map((channel) => `"${channel}"`).join(' | ');
    const days = daysBetween(plan.period.start, plan.period.end);

    const CHUNK_SIZE = 8;
    const chunkCount = Math.max(1, Math.min(6, Math.ceil(itemCount / CHUNK_SIZE)));
    const slices = Array.from({ length: chunkCount }, (_, i) => {
      const from = Math.floor((i * days) / chunkCount);
      const to = Math.max(from, Math.floor(((i + 1) * days) / chunkCount) - 1);
      const share = Math.round(((i + 1) * itemCount) / chunkCount) - Math.round((i * itemCount) / chunkCount);
      return {
        index: i,
        start: addDays(plan.period.start, from),
        end: i === chunkCount - 1 ? plan.period.end : addDays(plan.period.start, to),
        count: Math.max(1, share),
      };
    });

    const contextJson =
      'CONTEXT:\n' +
      JSON.stringify({
        brandName: context.brandName,
        businessType: context.businessType,
        valueProposition: context.valueProposition,
        targetAudience: context.targetAudience,
        tone: context.tone,
        keywords: context.keywords,
        language: context.language,
      }) +
      '\n\nOBJECTIVE:\n' +
      plan.objective;
    const briefJson = JSON.stringify(brief);
    const themes = brief.themes.map((t) => t.label);
    // Les applications du projet (iCode, iDeploy) : une vidéo peut alors être une démo de l'app (`appdemo`).
    const apps = projectId ? await demoTargetsOf(userId, projectId).catch(() => []) : [];
    const appsJson = apps.length ? `\n\nCONTEXT.apps (the brand's own apps, can be filmed):\n${JSON.stringify(apps.map((a) => ({ name: a.name, url: a.url })))}` : '';
    const franchises = normaliseFranchises(brief.franchises);

    const runSlice = async (slice: (typeof slices)[number]): Promise<Partial<ContentIdea>[]> => {
      const lead = themes.length ? themes[slice.index % themes.length] : '';
      const systemPrompt = this.applyPlaceholders(AGENT_PLAN_CONTENT_PROMPT, {
        ITEM_COUNT: String(slice.count),
        PERIOD_START: plan.period.start,
        PERIOD_END: plan.period.end,
        CHUNK_START: slice.start,
        CHUNK_END: slice.end,
        POSTS_PER_WEEK: String(plan.postsPerWeek),
        CHANNEL_ENUM: channelEnum || '"linkedin"',
        PERIOD_OCCASIONS:
          (brief.occasions || [])
            .filter((o) => o.date >= slice.start && o.date <= slice.end)
            .map((o) => `${o.date} — ${o.label}`)
            .join(' · ') || '(none)',
        SLICE_NOTE:
          chunkCount > 1
            ? `you write slice ${slice.index + 1} of ${chunkCount}; start from the theme "${lead}" and rotate through the others so the whole period stays varied; never reuse the same angle twice.`
            : '(none — you write the whole period)',
        PLAN_BRIEF: briefJson,
        PRINCIPLES: EDITORIAL_PRINCIPLES,
        ARC_LINE: arcLine(
          (daysBetween(plan.period.start, slice.start) - 1) / Math.max(1, days),
          (daysBetween(plan.period.start, slice.end) / Math.max(1, days)),
          days
        ),
        PILLAR_QUOTA: quotaLine(pillarQuota(slice.count)),
        FRANCHISES: franchisesLine(franchises),
      });
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const raw = await this.promptService.runPrompt(
            promptConfigFor(AI_CONFIG.communication.planContent, userId),
            [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: contextJson + appsJson },
            ]
          );
          const parsed = this.safeJson<{ items: Partial<ContentIdea>[] }>(raw);
          const items = Array.isArray(parsed?.items) ? parsed!.items.filter((it) => it && it.title) : [];
          if (items.length) {
            // Les dates restent dans la TRANCHE : sinon deux lots se marcheraient dessus.
            const kept = items.slice(0, slice.count).map((it, k) => {
              const clamped = this.clampToPeriod(it.scheduledFor || slice.start, slice);
              // Un rendez-vous récurrent tombe SON jour de la semaine : arithmétique, donc faite ici.
              const franchise = franchises.find((f) => f.name.toLowerCase() === String(it.franchise || '').toLowerCase());
              return {
                ...it,
                id: `${it.id || 'c'}-${slice.index + 1}${k + 1}`,
                franchise: franchise?.name,
                scheduledFor: franchise ? snapToWeekday(clamped, franchise.weekday, slice) : clamped,
              };
            });
            // L'interface voit le lot arriver : chaque idée s'inscrit au calendrier dès qu'elle existe.
            await stream?.({
              type: 'step-complete',
              step: 'content-batch',
              payload: kept.map((it) => ({ id: it.id, title: it.title, format: it.format, channel: toContentChannel(it.channel) || plan.channels[0], scheduledFor: it.scheduledFor })),
            });
            return kept;
          }
        } catch (error) {
          logger.warn('[Communication] Plan content slice failed', {
            slice: slice.index,
            attempt,
            error: (error as Error)?.message,
          });
        }
      }
      return [];
    };

    const sliced = await this.pool(slices, 3, runSlice);
    const seen = new Set<string>();
    const merged = sliced.flat().filter((item, index, all) => {
      const key = (item.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      // Deux contenus qui disent la même chose reformulée : le second est du remplissage.
      return !all.slice(0, index).some((earlier) => sameAngle(earlier.title || '', item.title || ''));
    });
    if (!merged.length) throw new Error('plan_content_empty');

    const normalised = merged
      .slice(0, itemCount)
      .sort((a, b) => (a.scheduledFor || '').localeCompare(b.scheduledFor || ''))
      .map((item, index) => this.normalisePlanItem(item, index, plan, itemCount));

    // Contrôle de la période par le code : ancrage de marque, une action, hashtags, promesses interdites.
    const checked = await this.enforceEditorialQuality(userId, normalised, context);

    // Vidéos : une sur trois au moins, chacune avec son type et sa durée (cf. video.calendar.ts).
    const hasPhotos = await this.projectHasPhotos(userId, projectId);
    const shared = ensureVideoShare(checked, hasPhotos, apps);

    // Le plan de chaque vidéo, écrit à part (durée connue) et en parallèle.
    const videos = shared.filter((item) => isVideoFormat(item.format));
    await stream?.({ type: 'step-start', step: 'videos' });
    await stream?.({ type: 'step-complete', step: 'videos-count', payload: videos.map((v) => ({ id: v.id, title: v.title, durationSec: v.videoDurationSec })) });
    const plans = await this.pool(videos, 4, async (video) => {
      const written = await this.generateVideoPlan(userId, plan, context, brief, video);
      await stream?.({ type: 'step-complete', step: 'video-plan', payload: { id: video.id } });
      return written;
    });
    const planOf = new Map(videos.map((video, i) => [video.id, plans[i]]));

    return shared.map((item) => {
      const video = isVideoFormat(item.format);
      return placeItem(video ? { ...item, videoPlan: planOf.get(item.id) ?? item.videoPlan } : item, video);
    });
  }

  /**
   * Contrôle déterministe de chaque contenu (ancrage de marque, une seule action, hashtags,
   * promesse de gain, urgence factice, honte) ; les contenus qui portent une promesse interdite
   * sont réécrits en UN seul appel groupé. Le défaut qui reste est noté sur le contenu
   * (`qualityIssues`) plutôt que caché : le journal le dit, l'utilisateur peut corriger.
   */
  private async enforceEditorialQuality(userId: string, items: ContentIdea[], context: CommunicationContext): Promise<ContentIdea[]> {
    const brand = context.brandName || '';
    const reports = items.map((item) => checkItem(item, brand));
    let out = items.map((item, i) => ({ ...item, hashtags: item.hashtags.slice(0, 5), qualityIssues: reports[i].issues.length ? reports[i].issues : undefined }));

    const blocking = out.filter((_, i) => reports[i].blocking);
    if (blocking.length) {
      try {
        const raw = await this.promptService.runPrompt(promptConfigFor(AI_CONFIG.communication.planContent, userId), [
          {
            role: 'system',
            content:
              `Rewrite each content so it no longer breaks these rules, keeping its idea, language and tone. ${EDITORIAL_PRINCIPLES}\n` +
              'Output ONLY valid JSON: { "items": [ { "id": "same id", "title": "", "hook": "", "description": "", "callToAction": "", "caption": "", "anchor": "" } ] }. Never add a number, price or claim that is not already in the content.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              brand,
              language: context.language,
              items: blocking.map((item) => ({
                id: item.id,
                issues: reports[items.findIndex((x) => x.id === item.id)].issues,
                title: item.title,
                hook: item.hook,
                description: item.description,
                callToAction: item.callToAction,
                caption: item.caption,
                anchor: item.anchor,
              })),
            }),
          },
        ]);
        const fixed = new Map((this.safeJson<{ items: Partial<ContentIdea>[] }>(raw)?.items || []).map((x) => [x.id, x]));
        out = out.map((item) => {
          const patch = fixed.get(item.id);
          if (!patch) return item;
          const next = { ...item, ...Object.fromEntries(Object.entries(patch).filter(([key, value]) => key !== 'id' && typeof value === 'string' && value.trim())) } as ContentIdea;
          const again = checkItem(next, brand);
          return { ...next, qualityIssues: again.issues.length ? again.issues : undefined };
        });
      } catch (error) {
        logger.warn('[Communication] Editorial repair failed', { error: (error as Error)?.message });
      }
    }
    const left = out.filter((item) => item.qualityIssues?.length);
    if (left.length) logger.info('[Communication] Plan quality issues', { count: left.length, rules: [...new Set(left.flatMap((item) => item.qualityIssues!))] });
    return out;
  }

  /**
   * Le plan de production d'UNE vidéo. La voix off doit couvrir la durée : sous le
   * seuil, on redemande UNE fois en disant l'écart — sinon le directeur de création
   * écrira le déroulé à la génération (plan absent plutôt que plan trop court).
   */
  private async generateVideoPlan(
    userId: string,
    plan: CommunicationPlan,
    context: CommunicationContext,
    brief: PlanBrief,
    item: ContentIdea
  ): Promise<ContentIdea['videoPlan']> {
    const duration = item.videoDurationSec || 60;
    const language = context.language || 'fr';
    const { target, min } = narrationTarget(duration, language);
    const beats = beatCountFor(duration);
    const format = item.videoFormat || 'story';
    const system = this.applyPlaceholders(AGENT_PLAN_VIDEO_PROMPT, {
      DURATION: String(duration),
      VIDEO_FORMAT_LABEL: format,
      BEATS_MIN: String(beats.min),
      BEATS_MAX: String(beats.max),
      VOICE_TARGET: String(target),
      VOICE_MIN: String(min),
      VOICE_PER_BEAT: String(Math.round(target / ((beats.min + beats.max) / 2))),
      PRINCIPLES: EDITORIAL_PRINCIPLES,
    });
    const user =
      JSON.stringify({
        brandName: context.brandName,
        businessType: context.businessType,
        valueProposition: context.valueProposition,
        targetAudience: context.targetAudience,
        tone: context.tone,
        language,
        content: {
          title: item.title,
          hook: item.hook,
          description: item.description,
          callToAction: item.callToAction,
          channel: item.channel,
          videoType: item.videoType,
          intent: item.intent,
        },
        periodBrief: { angle: brief.angle, keyMessage: brief.keyMessage },
      });

    let best: ContentIdea['videoPlan'];
    let feedback = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await this.promptService.runPrompt(
          promptConfigFor(AI_CONFIG.communication.planVideo, userId),
          [
            { role: 'system', content: system },
            { role: 'user', content: user + feedback },
          ]
        );
        const parsed = normaliseVideoPlan(this.safeJson<unknown>(raw));
        if (!parsed) continue;
        if (!best || planNarrationWords(parsed) > planNarrationWords(best)) best = parsed;
        if (narrationCovers(parsed, duration, language)) return parsed;
        feedback = `\n\nPREVIOUS ATTEMPT REJECTED: the narration had ${planNarrationWords(parsed)} words, ${target} are needed to fill ${duration} seconds (${wordsPerSecondOf(language)} words per second). Rewrite the plan with longer, flowing voice lines in EVERY beat.`;
      } catch (error) {
        logger.warn('[Communication] Video plan failed', { item: item.id, attempt, error: (error as Error)?.message });
      }
    }
    // Une narration encore courte est gardée : le garde-fou de génération complète le reste.
    return best;
  }

  /**
   * Range un contenu produit par le modèle dans la période.
   *
   * Tout ce qui est calculable est calculé ICI : la date est ramenée dans la
   * fenêtre, le rang de semaine en découle, le canal est ramené à ceux que
   * l'utilisateur a retenus. Une date hors période rendrait le contenu
   * inutilisable, et une contrainte arithmétique n'a rien à faire dans un prompt.
   */
  private normalisePlanItem(
    raw: Partial<ContentIdea> & { theme?: string },
    index: number,
    plan: CommunicationPlan,
    total: number
  ): ContentIdea {
    // Date de repli : étalée sur la période, pour que N contenus sans date
    // exploitable ne s'empilent pas tous le premier jour.
    const days = daysBetween(plan.period.start, plan.period.end);
    const fallbackDate = addDays(
      plan.period.start,
      Math.min(days - 1, Math.floor((index * days) / Math.max(1, total)))
    );
    const scheduledFor = this.clampToPeriod(raw.scheduledFor || fallbackDate, plan.period);
    // Le canal du modèle est normalisé PUIS confronté à ceux que l'utilisateur a
    // retenus : proposer un contenu pour un réseau qu'il n'a pas coché n'a pas de
    // sens, et une valeur hors énumération casse l'affichage.
    const proposed = toContentChannel(raw.channel);
    const channel =
      proposed && plan.channels.includes(proposed) ? proposed : plan.channels[0] || 'linkedin';

    return {
      id: raw.id || `content-${plan.id}-${index + 1}`,
      title: (raw.title || 'Untitled content').slice(0, 120),
      hook: raw.hook || '',
      description: raw.description || '',
      format: (raw.format as ContentIdea['format']) || 'post',
      channel,
      scheduledFor,
      week: weekOfPeriod(plan.period.start, scheduledFor),
      hashtags: Array.isArray(raw.hashtags) ? raw.hashtags.slice(0, 6) : [],
      // Vide plutôt que « Learn more » : le défaut anglais de la V1 se
      // retrouvait dans des légendes françaises, et le modèle le prenait pour
      // une consigne de composition.
      callToAction: raw.callToAction || '',
      visualBrief: typeof raw.visualBrief === 'string' ? raw.visualBrief.replace(/\s+/g, ' ').trim().slice(0, 260) || undefined : undefined,
      franchise: typeof raw.franchise === 'string' && raw.franchise.trim() ? raw.franchise.trim().slice(0, 40) : undefined,
      pillar: toPillar(raw.pillar),
      audience: typeof raw.audience === 'string' ? raw.audience.trim().slice(0, 100) || undefined : undefined,
      mechanism: typeof raw.mechanism === 'string' ? raw.mechanism.trim().slice(0, 100) || undefined : undefined,
      anchor: typeof raw.anchor === 'string' ? raw.anchor.trim().slice(0, 200) || undefined : undefined,
      kpi: typeof raw.kpi === 'string' ? raw.kpi.trim().slice(0, 50) || undefined : undefined,
      trend: typeof raw.trend === 'string' ? raw.trend.trim().slice(0, 80) || undefined : undefined,
      intent: raw.intent,
      videoType: raw.videoType,
      videoDurationSec: raw.videoDurationSec,
      // Le plan de la vidéo (contenus vidéo) : nettoyé par `ensureVideoShare` (video.calendar.ts).
      videoPlan: raw.videoPlan,
      status: 'idea',
      flyerIds: [],
      planId: plan.id,
      occasion: raw.occasion,
      occasionDate: raw.occasion ? scheduledFor : undefined,
      caption: raw.caption,
    };
  }

  /** Deux dates ISO valides, dans l'ordre, bornées à un an de fenêtre. */
  private normalisePeriod(start: string, end: string): { start: string; end: string } {
    const iso = (value: string, fallback: string): string => {
      const candidate = (value || '').slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(candidate) && Number.isFinite(Date.parse(candidate))
        ? candidate
        : fallback;
    };
    const todayIso = new Date().toISOString().slice(0, 10);
    let first = iso(start, todayIso);
    let last = iso(end, addDays(first, 27));
    if (last < first) [first, last] = [last, first];
    // Un an de plafond : au-delà, la génération n'a plus de sens éditorial et le
    // nombre de contenus explose.
    if (daysBetween(first, last) > 366) last = addDays(first, 365);
    return { start: first, end: last };
  }

  private clampToPeriod(date: string, period: { start: string; end: string }): string {
    const candidate = (date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return period.start;
    if (candidate < period.start) return period.start;
    if (candidate > period.end) return period.end;
    return candidate;
  }

  private normaliseChannels(
    channels: ContentChannel[] | undefined,
    context: CommunicationContext | undefined
  ): ContentChannel[] {
    // Normalisé même quand l'appelant est le front : un projet ancien peut lui
    // avoir servi des canaux non conformes, qu'il renverrait tels quels.
    const cleaned = toContentChannels(channels);
    if (cleaned.length) return cleaned.slice(0, 6);
    const fromContext = toContentChannels(context?.channels);
    return fromContext.length ? fromContext.slice(0, 3) : ['linkedin'];
  }

  /** « Novembre 2026 » ou « 3 nov. → 18 déc. » selon que la période colle à un mois. */
  private defaultPlanName(start: string, end: string): string {
    const startDate = new Date(`${start}T00:00:00Z`);
    const endDate = new Date(`${end}T00:00:00Z`);
    const sameMonth =
      startDate.getUTCFullYear() === endDate.getUTCFullYear() &&
      startDate.getUTCMonth() === endDate.getUTCMonth();
    if (sameMonth) {
      return startDate.toLocaleDateString('fr-FR', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
    }
    const short = (date: Date) =>
      date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    return `${short(startDate)} → ${short(endDate)}`;
  }

  /** Périodes actives d'abord, puis par date de début décroissante. */
  private sortPlans(plans: CommunicationPlan[]): CommunicationPlan[] {
    const rank: Record<PlanStatus, number> = { active: 0, draft: 1, done: 2, archived: 3 };
    return [...plans].sort(
      (a, b) => rank[a.status] - rank[b.status] || b.period.start.localeCompare(a.period.start)
    );
  }

  /**
   * La période « Occasions », créée à la demande et étendue si besoin.
   *
   * Les contenus d'occasion ne suivent pas une cadence : ils tombent quand le
   * calendrier le veut. Ils ont donc leur propre période, élastique, plutôt
   * qu'une place forcée dans un plan mensuel.
   */
  private async ensureOccasionsPlan(
    userId: string,
    projectId: string,
    date: string
  ): Promise<CommunicationPlan> {
    const plans = await this.listPlans(userId, projectId);
    const existing = plans.find((plan) => plan.id.startsWith('plan-occasions'));

    if (existing) {
      // La période s'étire pour accueillir une date hors de ses bornes, au lieu
      // de ramener le contenu à l'intérieur — une fête ne se déplace pas.
      const start = date < existing.period.start ? date : existing.period.start;
      const end = date > existing.period.end ? date : existing.period.end;
      if (start !== existing.period.start || end !== existing.period.end) {
        return (await this.updatePlan(userId, projectId, existing.id, { start, end })) ?? existing;
      }
      return existing;
    }

    const created = await this.createPlan(userId, projectId, {
      name: 'Occasions',
      objective: '',
      start: date,
      end: date,
      kind: 'campaign',
      postsPerWeek: 1,
    });
    const renamed: CommunicationPlan = { ...created, id: 'plan-occasions', status: 'active' };
    await this.patchCommunication(userId, projectId, (model) => ({
      ...model,
      plans: (model.plans || []).map((plan) => (plan.id === created.id ? renamed : plan)),
    }));
    return renamed;
  }

  /** La boussole, condensée pour un prompt : résumé + blocs utiles, jamais tout. */
  private async compassForPrompt(userId: string, projectId: string): Promise<string> {
    const model = await this.getCommunication(userId, projectId);
    const strategy = model?.strategy;
    if (!strategy) {
      return '(no brand compass yet — derive the line from the brand context alone)';
    }
    const keep = ['positioning', 'pillars', 'messaging', 'channels', 'tone'];
    const blocks = (strategy.blocks || [])
      .filter((block) => keep.includes(block.kind))
      .map((block) => `## ${block.title}\n${block.body}`)
      .join('\n\n');
    return [strategy.summary, blocks].filter(Boolean).join('\n\n');
  }

  // --------------------------------------------------------------------------
  // 5. On-demand flyer generation
  // --------------------------------------------------------------------------

  async generateFlyer(
    userId: string,
    projectId: string,
    contentId: string,
    opts: { format?: FlyerFormat; force?: boolean; creativity?: CreativityLevel } = {}
  ): Promise<Flyer> {
    logger.info(`[Communication] Generating flyer`, { userId, projectId, contentId });
    const communication = await this.getCommunication(userId, projectId);
    // Un visuel se demande pour N'IMPORTE QUEL contenu, de n'importe quelle
    // période : toutes portent des `ContentIdea`, donc tout le pipeline de
    // composition est partagé.
    const located = this.findContent(communication, contentId);
    if (!located) {
      logger.error(`[Communication] Content idea not found`, { contentId });
      throw new Error(`Content idea not found: ${contentId}`);
    }
    const { content, planId } = located;
    // Sans format demandé, celui posé par le calendrier s'applique.
    const format: FlyerFormat = opts.format || content.visualFormat || 'square';
    const context = communication?.context ?? (await this.extractContext(userId, projectId));

    const cacheKey = cacheService.generateAIKey(
      'communication-flyer',
      userId,
      projectId,
      this.shortHash({ contentId, format, content, brand: context.branding, creativity: opts.creativity || 'high' })
    );
    if (!opts.force) {
      const cached = await cacheService.get<Flyer>(cacheKey, { prefix: 'ai', ttl: 7200 });
      if (cached) return cached;
    }

    const flyerId = `flyer-${contentId}-${format}-${Date.now().toString(36)}`;
    // La DÉCLINAISON : ce contenu a déjà un visuel dans un autre format — mêmes mots, même image, même idée, la
    // composition s'adapte à la nouvelle toile (une campagne garde son unité).
    const sibling = this.visualsOf(communication)
      .filter((v) => v.contentId === contentId && v.format !== format && v.spec && v.copy)
      .sort((a, b) => new Date(b.createdAt as any).getTime() - new Date(a.createdAt as any).getTime())[0];
    const composed = await this.composeFlyer(
      userId,
      projectId,
      content,
      context,
      format,
      flyerId,
      `flyer:${projectId}:${contentId}:${format}`,
      undefined,
      undefined,
      {
        creativity: opts.creativity,
        recentLayouts: this.recentVisualLayouts(communication),
        ...(sibling ? { adaptFrom: { spec: sibling.spec!, copy: sibling.copy as any, ...(sibling.photo ? { photo: sibling.photo as any } : {}), ...(sibling.idea ? { concept: sibling.idea } : {}), format: sibling.format as FlyerFormat } } : {}),
      }
    );
    const { html, parsed, sourced, intent, png, audit } = composed;
    const alternatives = await this.storeAlternatives(projectId, flyerId, composed);

    // Note: We no longer need the post-processing regex replace for {{IMAGE_URL}} 
    // because we correctly populate the system prompt now. The AI will see 
    // the real URL. We keep the logic clean and rely on the prompt quality.

    // URL de rendu SIGNÉE : l'endpoint ne peut pas être authentifié (une balise
    // <img> ne porte pas d'en-tête), mais son chemin ne doit pas être devinable.
    const renderedUrl = signedVisualImageUrl(projectId, flyerId);

    // Aucun CTA sur le visuel, quelle que soit l'intention. L'ancienne règle
    // « CTA si promotion/recrutement » laissait passer un bouton sur une part
    // des visuels ; or un post social n'est pas une landing page, et le bouton
    // dessiné dans une image n'est même pas cliquable. L'appel à l'action vit
    // dans la LÉGENDE (`content.callToAction`, publiée avec le post).
    const flyer: Flyer = {
      id: flyerId,
      contentId,
      planId,
      origin: content.occasion ? 'occasion' : 'plan',
      brief: content.title,
      format,
      intent,
      logoUsed: (parsed as Partial<Flyer>).logoUsed,
      layout: parsed.layout,
      copy: parsed.copy,
      ...(parsed.photo ? { photo: parsed.photo } : {}),
      seed: parsed.seed,
      // Le code de la page (auteur du moteur graphique) : une retouche le rejoue ou le fait réécrire.
      ...((parsed as Partial<Flyer>).spec ? { spec: (parsed as Partial<Flyer>).spec } : {}),
      creativity: (parsed as Partial<Flyer>).creativity,
      agents: (parsed as Partial<Flyer>).agents,
      concept: parsed.concept || '',
      layoutNotes: parsed.layoutNotes || '',
      marketingText: {
        headline: parsed.marketingText?.headline || content.title,
        subheadline: parsed.marketingText?.subheadline,
        body: parsed.marketingText?.body || content.description,
      },
      html,
      imageUrl: renderedUrl,
      ...(alternatives.length ? { alternatives } : {}),
      ...(composed.score !== undefined ? { score: composed.score } : {}),
      ...(composed.concept ? { idea: `${composed.concept.concept.title} — ${composed.concept.concept.idea}` } : sibling?.idea ? { idea: sibling.idea } : {}),
      backgroundImageUrl: sourced?.url,
      imageSource: sourced?.source,
      imageAnalysis: sourced?.analysis,
      imageAttribution: sourced?.attribution,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await cacheService.set(cacheKey, flyer, { prefix: 'ai', ttl: 7200 });
    // Le PNG a déjà été produit pour contrôler la composition : on le sert au
    // lieu de le jeter. L'endpoint image devient instantané au premier
    // affichage, et l'utilisateur voit exactement l'image qui a été mesurée.
    await cacheService.set(this.flyerImageCacheKey(projectId, flyerId), png.toString('base64'), {
      prefix: 'flyer',
      ttl: 86400,
    });
    if (audit.blocking) {
      logger.warn(`[Communication] Visuel livré avec des défauts de composition non réparables`, {
        flyerId,
        score: audit.score,
        defauts: audit.findings.filter((f) => !f.repaired).map((f) => f.rule),
      });
    }

    await this.persistVisual(userId, projectId, flyer);
    return flyer;
  }

  /**
   * Compose un visuel : le compositeur du moteur partagé (apps/ivision/core/src/visual), avec
   * les modèles d'IDEM (service de prompts, runtime d'agents). Aucune écriture ici : l'appelant
   * décide de ce qu'il persiste. Sert aussi la charte graphique, dont les publications doivent
   * être celles que le module Communication produira ensuite.
   */
  private async composeFlyer(
    userId: string,
    projectId: string,
    content: ContentIdea,
    context: CommunicationContext,
    format: FlyerFormat,
    tag: string,
    seedKey: string,
    sourcing?: ImageSourcingPreferences,
    skipImage?: boolean,
    creative: Parameters<typeof composeVisual>[10] = {}
  ): Promise<ComposedVisual> {
    const ports: VisualPorts = {
      runPrompt: (feature, messages) => this.runVisualPrompt(userId, feature, messages),
      agentCall: runtimeCall({ userId, projectId, element: 'flyer' }),
    };
    // Un contexte enregistré avant le plan qualité créative n'a pas de pays : relu sur le projet.
    if (!context.country) {
      const project = await this.getProject(projectId, userId).catch(() => null);
      const country = (project as any)?.additionalInfos?.country;
      if (country) context = { ...context, country };
    }
    return composeVisual(ports, userId, projectId, content, context, format, tag, seedKey, sourcing, skipImage, creative);
  }

  /**
   * Compose et REND un visuel sans l'inscrire au calendrier du projet.
   *
   * C'est ce que la charte graphique pose dans ses mockups de publications :
   * le même pipeline que les visuels du module communication, sans laisser de
   * visuel orphelin dans ce module.
   */
  async renderStandaloneVisual(
    userId: string,
    projectId: string,
    content: ContentIdea,
    format: FlyerFormat,
    sourcing?: ImageSourcingPreferences
  ): Promise<{ png: Buffer; headline: string }> {
    const context = await this.extractContext(userId, projectId);
    // Le compositeur rend déjà le visuel pour le CONTRÔLER : le photographier
    // une seconde fois ici coûterait un lancement de page pour un résultat
    // identique — et ce serait le rendu non contrôlé qui partirait dans la charte.
    const { png, parsed } = await this.composeFlyer(
      userId,
      projectId,
      content,
      context,
      format,
      `brandbook-${content.id}-${format}`,
      `brandbook:${projectId}:${content.id}:${format}`,
      sourcing
    );
    return { png, headline: parsed.marketingText?.headline || content.title };
  }

  async regenerateFlyer(
    userId: string,
    projectId: string,
    contentId: string,
    format: FlyerFormat,
    creativity?: CreativityLevel
  ): Promise<Flyer> {
    return this.generateFlyer(userId, projectId, contentId, { format, force: true, creativity });
  }

  /** Les compositions du code des derniers visuels du projet : les suivants en prennent d'autres. */
  private recentVisualLayouts(communication: { visuals?: Flyer[]; flyers?: Flyer[] } | null | undefined): string[] {
    return [...(communication?.visuals || communication?.flyers || [])]
      .slice(-6)
      .map((v) => v.layout)
      .filter((l): l is string => !!l);
  }

  // --------------------------------------------------------------------------
  // 5ter. L'ATELIER — un visuel depuis une simple phrase
  //
  // La V1 exigeait un `ContentIdea` déjà inscrit au calendrier pour composer un
  // visuel : il fallait donc une stratégie (40 crédits) puis un calendrier (15)
  // avant le premier visuel (2). Ici le brief EST la demande, et la composition
  // passe par le MÊME `composeFlyer` — donc la même charte, la même graine de
  // design, le même lint. Le branding est respecté par construction.
  // --------------------------------------------------------------------------

  /**
   * Compose, rend et PERSISTE un visuel depuis un brief en langage naturel.
   *
   * Le `ContentIdea` fabriqué ici est éphémère : il ne sert qu'à parler le
   * langage de `composeFlyer`, il n'est inscrit dans aucune période. C'est ce qui
   * permet à l'atelier de produire sans rien planifier — et `schedule_visual`
   * l'inscrit plus tard, si l'utilisateur le décide.
   */
  async createVisualFromBrief(
    userId: string,
    projectId: string,
    input: {
      brief: string;
      format?: FlyerFormat;
      intent?: VisualIntent;
      withPhoto?: boolean;
      origin?: VisualOrigin;
      /** Rattachement optionnel, quand le visuel naît déjà planifié. */
      contentId?: string;
      planId?: string;
      /** Différencie les tirages d'un même brief (variantes). */
      variantIndex?: number;
      /** Cran de la jauge de créativité. */
      creativity?: CreativityLevel;
      /** DÉCLINAISON : le visuel d'origine, dont les mots, l'image et l'idée sont repris (seule la composition change). */
      adaptFrom?: Flyer;
      /** Photo fournie par l'utilisateur : c'est elle qui est posée dans le visuel, jamais une photo de banque. */
      photoUrl?: string;
      /** Modèle fourni par l'utilisateur : sa mise en page est reproduite à la charte, ni ses textes ni ses images. */
      reference?: ReferenceImage & { url?: string };
    }
  ): Promise<Flyer> {
    const brief = (input.brief || '').trim();
    if (!brief) throw new Error('A brief is required to create a visual');

    const format = input.format || 'square';
    const context = await this.extractContext(userId, projectId);
    const visualId = `visual-${Date.now().toString(36)}-${crypto.randomInt(1e6).toString(36)}`;
    const content = this.syntheticContent(visualId, brief, input.intent, format);

    const from = input.adaptFrom;
    const composed = await this.composeFlyer(
      userId,
      projectId,
      content,
      context,
      format,
      visualId,
      // La graine inclut l'index de variante : sans lui, trois variantes du même
      // brief retomberaient sur la même composition, et l'utilisateur paierait
      // trois fois le même visuel.
      `studio:${projectId}:${this.shortHash(brief)}:${format}:${input.variantIndex ?? 0}`,
      undefined,
      // Une photo fournie s'impose ; un modèle sans photo donne un visuel typographique.
      !input.photoUrl && (input.withPhoto === false || input.reference?.hasPhoto === false),
      {
        creativity: input.creativity,
        ...(input.photoUrl ? { image: { url: input.photoUrl } } : {}),
        ...(input.reference ? { reference: input.reference } : {}),
        recentLayouts: this.recentVisualLayouts(await this.getCommunication(userId, projectId).catch(() => null)),
        ...(from?.spec && from.copy ? { adaptFrom: { spec: from.spec, copy: from.copy as any, ...(from.photo ? { photo: from.photo as any } : {}), ...(from.idea ? { concept: from.idea } : {}), format: from.format as FlyerFormat } } : {}),
      }
    );
    const { html, parsed, sourced, intent, png, audit } = composed;
    const alternatives = await this.storeAlternatives(projectId, visualId, composed);

    const visual: Flyer = {
      id: visualId,
      contentId: input.contentId,
      planId: input.planId,
      origin: input.origin || 'studio',
      brief,
      format,
      intent,
      logoUsed: (parsed as Partial<Flyer>).logoUsed,
      layout: parsed.layout,
      copy: parsed.copy,
      ...(parsed.photo ? { photo: parsed.photo } : {}),
      seed: parsed.seed,
      // Le code de la page (auteur du moteur graphique) : une retouche le rejoue ou le fait réécrire.
      ...((parsed as Partial<Flyer>).spec ? { spec: (parsed as Partial<Flyer>).spec } : {}),
      creativity: (parsed as Partial<Flyer>).creativity,
      agents: (parsed as Partial<Flyer>).agents,
      concept: parsed.concept || '',
      layoutNotes: parsed.layoutNotes || '',
      marketingText: {
        headline: parsed.marketingText?.headline || brief.slice(0, 80),
        subheadline: parsed.marketingText?.subheadline,
        body: parsed.marketingText?.body || '',
      },
      html,
      imageUrl: signedVisualImageUrl(projectId, visualId),
      ...(alternatives.length ? { alternatives } : {}),
      ...(composed.score !== undefined ? { score: composed.score } : {}),
      ...(composed.concept ? { idea: `${composed.concept.concept.title} — ${composed.concept.concept.idea}` } : from?.idea ? { idea: from.idea } : {}),
      backgroundImageUrl: sourced?.url ?? from?.backgroundImageUrl,
      imageSource: sourced?.source,
      imageAnalysis: sourced?.analysis,
      imageAttribution: sourced?.attribution,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Le PNG a déjà été produit pour contrôler la composition : le mettre en
    // cache évite un second lancement de page au premier affichage.
    await cacheService.set(this.flyerImageCacheKey(projectId, visualId), png.toString('base64'), {
      prefix: 'flyer',
      ttl: 86400,
    });
    if (audit.blocking) {
      logger.warn('[Communication] Visuel d\'atelier livré avec des défauts non réparables', {
        visualId,
        score: audit.score,
      });
    }

    await this.persistVisual(userId, projectId, visual);
    return visual;
  }

  /**
   * Plusieurs tirages du MÊME brief, pour que l'utilisateur choisisse.
   *
   * Menés en parallèle : trois compositions séquentielles, c'est trois minutes
   * d'attente. Les échecs partiels sont tolérés — deux variantes valent mieux
   * qu'une erreur.
   */
  async createVisualVariants(
    userId: string,
    projectId: string,
    input: {
      brief: string;
      format?: FlyerFormat;
      intent?: VisualIntent;
      withPhoto?: boolean;
      count?: number;
      creativity?: CreativityLevel;
      photoUrl?: string;
      reference?: ReferenceImage & { url?: string };
    }
  ): Promise<Flyer[]> {
    const count = Math.min(3, Math.max(1, input.count || 3));
    const results = await Promise.allSettled(
      Array.from({ length: count }, (_unused, index) =>
        this.createVisualFromBrief(userId, projectId, { ...input, variantIndex: index })
      )
    );

    const visuals = results
      .filter(
        (result): result is PromiseFulfilledResult<Flyer> => result.status === 'fulfilled'
      )
      .map((result) => result.value);

    if (!visuals.length) {
      const reason = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
      throw new Error(reason?.reason?.message || 'Visual generation failed');
    }

    // Les variantes se connaissent entre elles : l'interface peut les présenter
    // comme un lot, et une retouche sait qu'il existe des sœurs.
    const ids = visuals.map((visual) => visual.id);
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      visuals: (existing.visuals || []).map((visual) =>
        ids.includes(visual.id)
          ? { ...visual, siblingIds: ids.filter((id) => id !== visual.id) }
          : visual
      ),
    }));

    return visuals.map((visual) => ({
      ...visual,
      siblingIds: ids.filter((id) => id !== visual.id),
    }));
  }

  /**
   * Décline un visuel existant dans d'autres formats.
   *
   * Le brief et l'intention sont repris du visuel d'origine : ce n'est pas une
   * nouvelle création, c'est la même idée recomposée pour une autre surface. La
   * graine change avec le format (une story n'est pas un carré rogné).
   */
  async declinateVisual(
    userId: string,
    projectId: string,
    visualId: string,
    formats: FlyerFormat[]
  ): Promise<Flyer[]> {
    const source = await this.getVisual(userId, projectId, visualId);
    if (!source) throw new Error(`Visual not found: ${visualId}`);

    const wanted = Array.from(new Set(formats)).filter((format) => format !== source.format);
    if (!wanted.length) return [];

    const brief =
      source.brief ||
      [source.marketingText?.headline, source.marketingText?.body].filter(Boolean).join(' — ') ||
      source.concept;

    const results = await Promise.allSettled(
      wanted.map((format) =>
        this.createVisualFromBrief(userId, projectId, {
          brief,
          format,
          intent: source.intent,
          withPhoto: !!source.backgroundImageUrl,
          origin: source.origin || 'studio',
          contentId: source.contentId,
          planId: source.planId,
          // La même idée, les mêmes mots et la même image : seule la composition s'adapte au format.
          adaptFrom: source,
        })
      )
    );

    const created = results
      .filter((result): result is PromiseFulfilledResult<Flyer> => result.status === 'fulfilled')
      .map((result) => result.value);

    if (created.length) {
      const family = [visualId, ...created.map((visual) => visual.id)];
      await this.patchCommunication(userId, projectId, (existing) => ({
        ...existing,
        visuals: (existing.visuals || []).map((visual) =>
          family.includes(visual.id)
            ? { ...visual, siblingIds: family.filter((id) => id !== visual.id) }
            : visual
        ),
      }));
    }
    return created;
  }

  /**
   * La bibliothèque : tous les visuels, SANS leur HTML.
   *
   * Le HTML (5 à 15 ko par visuel) n'a rien à faire dans une liste qui n'affiche
   * que des vignettes — c'est lui qui faisait peser 400 ko l'ouverture du module.
   */
  async listVisuals(
    userId: string,
    projectId: string,
    filters: { planId?: string; format?: FlyerFormat; origin?: VisualOrigin } = {}
  ): Promise<Flyer[]> {
    const model = await this.getCommunication(userId, projectId);
    return this.visualsOf(model)
      .filter((visual) => !filters.planId || visual.planId === filters.planId)
      .filter((visual) => !filters.format || visual.format === filters.format)
      .filter((visual) => !filters.origin || (visual.origin || 'plan') === filters.origin)
      .map((visual) => ({ ...this.withSignedUrl(projectId, visual), html: '' }))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /** Un visuel, HTML compris — pour l'éditeur et le rendu. */
  async getVisual(userId: string, projectId: string, visualId: string): Promise<Flyer | null> {
    const model = await this.getCommunication(userId, projectId);
    const visual = this.visualsOf(model).find((item) => item.id === visualId);
    return visual ? this.withSignedUrl(projectId, visual) : null;
  }

  /**
   * Supprime un visuel, définitivement.
   *
   * C'est la seule suppression dure du module, et elle est assumée : un visuel
   * raté encombre la bibliothèque, et on ne « range » pas une image — on la jette.
   * Les périodes, elles, s'archivent, parce qu'elles portent l'historique.
   *
   * Le lien est défait dans les DEUX sens : sans cela, le contenu propriétaire
   * garderait un `flyerIds` pointant vers un visuel disparu, et son aperçu
   * resterait cassé.
   */
  async deleteVisual(userId: string, projectId: string, visualId: string): Promise<boolean> {
    let removed = false;

    await this.patchCommunication(userId, projectId, (existing) => {
      const library = existing.visuals || existing.flyers || [];
      const visuals = library.filter((visual) => {
        const keep = visual.id !== visualId;
        if (!keep) removed = true;
        return keep;
      });

      const unlink = (ids: string[] | undefined) =>
        ids?.length ? ids.filter((id) => id !== visualId) : ids;

      return {
        ...existing,
        visuals,
        plans: (existing.plans || []).map((plan) => ({
          ...plan,
          items: plan.items.map((item) =>
            item.flyerIds?.includes(visualId)
              ? { ...item, flyerIds: unlink(item.flyerIds) }
              : item
          ),
        })),
        // Une publication préparée à partir de ce visuel perd son image, mais garde
        // sa légende : elle reste publiable à la main.
        publications: (existing.publications || []).map((publication) =>
          publication.flyerId === visualId
            ? { ...publication, flyerId: undefined, imageUrl: undefined }
            : publication
        ),
      };
    });

    if (removed) {
      await this.patchCommunication(userId, projectId, (existing) => ({
        ...existing,
        visuals: (existing.visuals || []).map((visual) =>
          visual.siblingIds?.includes(visualId)
            ? { ...visual, siblingIds: visual.siblingIds.filter((id) => id !== visualId) }
            : visual
        ),
      }));
      await this.invalidateFlyerImage(projectId, visualId);
      logger.info('[Communication] Visual deleted', { projectId, visualId });
    }
    return removed;
  }

  /**
   * Inscrit un visuel au calendrier d'une période.
   *
   * Un visuel d'atelier n'a pas de contenu propriétaire : on en crée un à ce
   * moment-là, porteur de la légende déjà écrite. C'est le pont entre « je
   * fabrique » et « je planifie ».
   */
  async scheduleVisual(
    userId: string,
    projectId: string,
    input: {
      visualId: string;
      planId: string;
      date: string;
      channel?: ContentChannel;
      caption?: string;
    }
  ): Promise<ContentIdea | null> {
    const visual = await this.getVisual(userId, projectId, input.visualId);
    if (!visual) throw new Error(`Visual not found: ${input.visualId}`);
    const plan = await this.getPlan(userId, projectId, input.planId);
    if (!plan) throw new Error(`Plan not found: ${input.planId}`);

    // Déjà rattaché à un contenu : on ne duplique pas, on déplace la date.
    if (visual.contentId) {
      const located = await this.findContentById(userId, projectId, visual.contentId);
      // `planId` peut manquer sur un contenu V1 lu hors période : on le laisse
      // alors suivre le chemin normal, qui lui en crée une.
      if (located?.planId) {
        const updated = await this.updatePlanItem(
          userId,
          projectId,
          located.planId,
          visual.contentId,
          { scheduledFor: input.date, status: 'scheduled' }
        );
        return updated?.items.find((item) => item.id === visual.contentId) ?? null;
      }
    }

    const item = await this.addPlanItem(userId, projectId, input.planId, {
      title: visual.marketingText?.headline || visual.brief || 'Visuel',
      hook: visual.marketingText?.subheadline || '',
      description: visual.marketingText?.body || '',
      format: 'post',
      channel: toContentChannel(input.channel) || plan.channels[0] || 'linkedin',
      scheduledFor: input.date,
      intent: visual.intent,
      caption: input.caption,
    });
    if (!item) return null;

    // Le lien est posé dans les DEUX sens : le contenu connaît son visuel, le
    // visuel connaît son contenu. Sans cela, la bibliothèque et le calendrier
    // racontent deux histoires différentes.
    await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      plans: (existing.plans || []).map((p) =>
        p.id === input.planId
          ? {
              ...p,
              items: p.items.map((it) =>
                it.id === item.id ? { ...it, flyerIds: [visual.id] } : it
              ),
              updatedAt: new Date(),
            }
          : p
      ),
      visuals: (existing.visuals || []).map((v) =>
        v.id === visual.id
          ? { ...v, contentId: item.id, planId: input.planId, origin: 'plan', updatedAt: new Date() }
          : v
      ),
    }));

    return { ...item, flyerIds: [visual.id] };
  }

  // ---- Internes aux visuels ------------------------------------------------

  /**
   * Réécrit l'URL de rendu d'un visuel avec sa signature.
   *
   * Appliqué sur TOUTES les lectures : les visuels produits avant la signature
   * portent en base une URL sans jeton, et c'est ainsi qu'ils continuent de
   * s'afficher sans migration de données.
   */
  private withSignedUrl(projectId: string, visual: Flyer): Flyer {
    return { ...visual, imageUrl: signedVisualImageUrl(projectId, visual.id), ...(visual.alternatives?.length ? { alternatives: visual.alternatives.map((a) => ({ ...a, imageUrl: signedVisualImageUrl(projectId, a.id) })) } : {}) };
  }

  /** Les visuels du projet, quelle que soit la version du schéma. */
  private visualsOf(model: CommunicationModel | null | undefined): Flyer[] {
    return model?.visuals || model?.flyers || [];
  }

  /** Un contenu, cherché dans toutes les périodes (puis dans les champs V1). */
  private findContent(
    model: CommunicationModel | null | undefined,
    contentId: string
  ): { content: ContentIdea; planId?: string } | null {
    for (const plan of model?.plans || []) {
      const content = plan.items.find((item) => item.id === contentId);
      if (content) return { content, planId: plan.id };
    }
    // Repli V1 : un projet lu juste avant sa migration, ou une route dépréciée.
    const legacy =
      model?.calendar?.items.find((item) => item.id === contentId) ||
      model?.moments?.find((moment) => moment.id === contentId);
    return legacy ? { content: legacy } : null;
  }

  private async findContentById(
    userId: string,
    projectId: string,
    contentId: string
  ): Promise<{ content: ContentIdea; planId?: string } | null> {
    const model = await this.getCommunication(userId, projectId);
    return this.findContent(model, contentId);
  }

  /**
   * Écrit un visuel dans la bibliothèque et le rattache à son contenu.
   *
   * Un seul point d'écriture pour les trois origines (période, atelier, occasion) :
   * c'est ce qui garantit qu'aucun visuel ne se retrouve orphelin — le défaut qui
   * rendait les visuels de la V1 inatteignables dès que le calendrier changeait.
   */
  private async persistVisual(userId: string, projectId: string, visual: Flyer): Promise<void> {
    await this.patchCommunication(userId, projectId, (existing) => {
      const visuals = [...(existing.visuals || existing.flyers || []), visual];
      const plans = visual.contentId
        ? (existing.plans || []).map((plan) => ({
            ...plan,
            items: plan.items.map((item) =>
              item.id === visual.contentId
                ? { ...item, flyerIds: Array.from(new Set([...(item.flyerIds || []), visual.id])) }
                : item
            ),
          }))
        : existing.plans;
      return { ...existing, visuals, plans };
    });
  }

  /**
   * Le `ContentIdea` éphémère d'un visuel d'atelier.
   *
   * Il n'est jamais persisté : il ne sert qu'à faire parler le brief de
   * l'utilisateur dans le langage de `composeFlyer`. L'intention est déduite du
   * texte quand l'atelier ne l'a pas décidée.
   */
  private syntheticContent(
    id: string,
    brief: string,
    intent: VisualIntent | undefined,
    format: FlyerFormat
  ): ContentIdea {
    return {
      id,
      title: brief.slice(0, 120),
      hook: '',
      description: brief,
      format: format === 'story' ? 'story' : 'post',
      channel: 'instagram',
      scheduledFor: new Date().toISOString().slice(0, 10),
      week: 0,
      hashtags: [],
      // Volontairement vide : le CTA vit dans la légende, jamais sur le visuel.
      callToAction: '',
      intent: intent || this.inferVisualIntent({ title: brief, description: brief }),
      status: 'idea',
      flyerIds: [],
    };
  }

  // --------------------------------------------------------------------------
  // 5bis. Moments — timely, one-off, occasion-driven content
  // --------------------------------------------------------------------------

  /**
   * Suggest a short list of upcoming occasions relevant to the brand (national
   * holidays of the project country, awareness days, hiring, anniversary, promos).
   * Cached per project + month so we never pay for it twice in a billing cycle.
   */
  /**
   * @deprecated Conservé pour l'ancienne route `moments/suggestions`. Délègue à
   * `getOccasions` sur une fenêtre de 8 semaines — l'ancien comportement, mais
   * par le chemin qui sait aussi répondre pour une période à venir.
   */
  async getMomentSuggestions(
    userId: string,
    projectId: string,
    opts: { force?: boolean } = {}
  ): Promise<MomentSuggestion[]> {
    const from = new Date().toISOString().slice(0, 10);
    return this.getOccasions(userId, projectId, from, addDays(from, 56), opts);
  }

  /**
   * Turn an occasion (from a suggestion or a free-form request) into a stored
   * MomentIdea with a ready-to-publish caption. The visual is generated later,
   * on demand, through the shared generateFlyer() pipeline (a moment IS a
   * ContentIdea, so it reuses everything).
   */
  async createMoment(
    userId: string,
    projectId: string,
    input: {
      occasion: string;
      occasionDate?: string;
      message?: string;
      intent?: VisualIntent;
      channel?: ContentIdea['channel'];
      source?: 'suggestion' | 'custom';
    }
  ): Promise<MomentIdea> {
    if (!input.occasion || !input.occasion.trim()) {
      throw new Error('An occasion is required to create a moment');
    }
    const context = await this.extractContext(userId, projectId);
    const intent =
      input.intent || this.inferVisualIntent({ title: input.occasion, description: input.message });
    const channel =
      toContentChannel(input.channel) || toContentChannels(context.channels)[0] || 'linkedin';

    const systemPrompt = AGENT_MOMENT_CONTENT_PROMPT.replace(
      /\{\{LANGUAGE\}\}/g,
      context.language || 'fr'
    );
    const messages: AIChatMessage[] = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: JSON.stringify({
          BRAND: {
            name: context.brandName,
            businessType: context.businessType,
            tone: context.tone,
            keywords: context.keywords,
            targetAudience: context.targetAudience,
            language: context.language,
          },
          OCCASION: { label: input.occasion, date: input.occasionDate },
          MESSAGE: input.message || '',
          INTENT: intent,
          CHANNEL: channel,
        }),
      },
    ];
    const raw = await this.promptService.runPrompt(
      promptConfigFor(AI_CONFIG.communication.moment, userId),
      messages
    );
    const parsed =
      this.safeJson<{
        title: string;
        hook: string;
        description: string;
        caption: string;
        hashtags: string[];
        callToAction: string;
      }>(raw) ?? ({} as Record<string, never>);

    const moment: MomentIdea = {
      id: `moment-${Date.now().toString(36)}-${crypto.randomInt(1e6).toString(36)}`,
      title: parsed.title || input.occasion,
      hook: parsed.hook || '',
      description: parsed.description || input.message || '',
      caption: parsed.caption || '',
      format: 'post',
      channel,
      scheduledFor: input.occasionDate || new Date().toISOString().slice(0, 10),
      week: 0,
      hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.slice(0, 6) : [],
      callToAction: parsed.callToAction || '',
      intent,
      status: 'idea',
      flyerIds: [],
      occasion: input.occasion,
      occasionDate: input.occasionDate,
      source: input.source || 'custom',
    };

    // Un « moment » n'est plus un type à part : c'est un contenu porteur d'une
    // occasion, rangé dans une période dédiée. Sans cela il vivrait hors de
    // toute période et resterait invisible dans la nouvelle interface.
    const plan = await this.ensureOccasionsPlan(userId, projectId, moment.scheduledFor);
    const item = await this.addPlanItem(userId, projectId, plan.id, {
      ...moment,
      title: moment.title,
    });
    return { ...moment, ...(item || {}), occasion: moment.occasion, source: moment.source };
  }

  // --------------------------------------------------------------------------
  // 5ter. Publishing (assisted — no OAuth in phase 1)
  // --------------------------------------------------------------------------

  /**
   * Prepare an assisted publication for a content/moment on a given network:
   * builds the caption, resolves the visual, produces a deep link to the network
   * composer, and stores a Publication in the queue. Returns the record plus the
   * assisted-share payload the UI needs (deep link + caption + image).
   */
  async preparePublication(
    userId: string,
    projectId: string,
    input: { contentId: string; network: SocialNetwork; flyerId?: string; scheduledFor?: string }
  ): Promise<{ publication: Publication; share: AssistedShare }> {
    const communication = await this.getCommunication(userId, projectId);
    const located = this.findContent(communication, input.contentId);
    if (!located) {
      throw new Error(`Content not found: ${input.contentId}`);
    }
    const { content } = located;

    const connector = getSocialConnector(input.network);
    const { caption, hashtags } = this.buildPublishCaption(content);
    const library = this.visualsOf(communication);
    const flyer = input.flyerId
      ? library.find((visual) => visual.id === input.flyerId)
      : library.filter((visual) => visual.contentId === content.id).slice(-1)[0];
    // Signée à la volée : une publication préparée avant la mise en place des
    // jetons porte encore une URL non signée, que le réseau social ne pourrait
    // plus charger.
    const imageUrl = flyer ? signedVisualImageUrl(projectId, flyer.id) : undefined;

    const share = connector.buildAssistedShare({ caption, hashtags, imageUrl });

    const publication: Publication = {
      id: `pub-${Date.now().toString(36)}-${crypto.randomInt(1e6).toString(36)}`,
      contentId: content.id,
      network: input.network,
      status: input.scheduledFor ? 'scheduled' : 'draft',
      caption,
      hashtags,
      imageUrl,
      flyerId: flyer?.id,
      shareUrl: share.shareUrl,
      scheduledFor: input.scheduledFor,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await this.patchCommunication(userId, projectId, (existing) => {
      const withPub = { ...existing, publications: [...(existing.publications || []), publication] };
      return input.scheduledFor
        ? this.reflectContentStatus(withPub, content.id, 'scheduled')
        : withPub;
    });

    return { publication, share };
  }

  /** Update a queued publication (schedule, mark published, set external url). */
  async updatePublication(
    userId: string,
    projectId: string,
    publicationId: string,
    patch: { status?: PublicationStatus; externalUrl?: string; scheduledFor?: string }
  ): Promise<Publication | null> {
    let updated: Publication | null = null;
    await this.patchCommunication(userId, projectId, (existing) => {
      const publications = (existing.publications || []).map((p) => {
        if (p.id !== publicationId) return p;
        updated = {
          ...p,
          ...patch,
          publishedAt:
            patch.status === 'published'
              ? p.publishedAt || new Date().toISOString()
              : p.publishedAt,
          updatedAt: new Date(),
        };
        return updated;
      });
      let next: CommunicationModel = { ...existing, publications };
      if (updated) {
        next = this.reflectContentStatus(next, updated.contentId, this.contentStatusFor(updated.status));
      }
      return next;
    });
    return updated;
  }

  /** Compose the caption to publish for a content idea or moment. */
  private buildPublishCaption(content: ContentIdea): { caption: string; hashtags: string[] } {
    const hashtags = Array.isArray(content.hashtags) ? content.hashtags : [];
    const momentCaption = (content as MomentIdea).caption;
    let base =
      momentCaption && momentCaption.trim()
        ? momentCaption.trim()
        : [content.hook, content.description].filter(Boolean).join('\n\n');
    const tagLine = hashtags.map((t) => `#${String(t).replace(/^#/, '')}`).join(' ');
    if (tagLine && !base.includes('#')) {
      base = `${base}\n\n${tagLine}`;
    }
    return { caption: base, hashtags };
  }

  private contentStatusFor(status: PublicationStatus): ContentIdea['status'] {
    if (status === 'published') return 'published';
    if (status === 'scheduled') return 'scheduled';
    return 'approved';
  }

  /** Reflect a publication status onto the owning content (calendar or moment). */
  private reflectContentStatus(
    model: CommunicationModel,
    contentId: string,
    status: ContentIdea['status']
  ): CommunicationModel {
    return {
      ...model,
      plans: (model.plans || []).map((plan) => ({
        ...plan,
        items: plan.items.map((item) => (item.id === contentId ? { ...item, status } : item)),
      })),
    };
  }

  // --------------------------------------------------------------------------
  // 6. Get Flyer Image (On-the-fly rendering + cache)
  // --------------------------------------------------------------------------

  /**
   * Clé du PNG rendu. `v2` : le rendu corrige désormais la déclinaison du logo
   * par mesure du contraste. Sans changer la clé, les PNG déjà en cache (24 h)
   * resteraient servis avec l'ancien logo illisible.
   */
  private flyerImageCacheKey(projectId: string, flyerId: string): string {
    return flyerImageCacheKey(projectId, flyerId);
  }

  private async invalidateFlyerImage(projectId: string, flyerId: string): Promise<void> {
    await invalidateVisualImage(projectId, flyerId);
  }

  /**
   * Les variantes écartées d'un visuel (déjà payées) : leur PNG est mis en cache sous leur propre id, servi par la
   * même route signée que le visuel. Le client les voit et peut en choisir une.
   */
  private async storeAlternatives(projectId: string, flyerId: string, composed: ComposedVisual): Promise<NonNullable<Flyer['alternatives']>> {
    const list = composed.alternatives ?? [];
    return Promise.all(
      list.slice(0, 3).map(async (alt, i) => {
        const id = `${flyerId}--alt${i + 1}`;
        await cacheService.set(this.flyerImageCacheKey(projectId, id), alt.png.toString('base64'), { prefix: 'flyer', ttl: 86400 });
        return { id, html: alt.html, spec: alt.spec, score: alt.score, imageUrl: signedVisualImageUrl(projectId, id) };
      })
    );
  }

  /**
   * Le CLIENT CHOISIT une autre composition : elle devient le visuel, l'ancienne rejoint les propositions. Le choix
   * est journalisé avec les scores du code (`visual.variant_chosen`) : ces préférences réelles régleront un jour les
   * poids du score (`IDEM_QUALITY_WEIGHTS`) sur le goût des clients.
   */
  async chooseFlyerVariant(userId: string, projectId: string, flyerId: string, variantId: string): Promise<Flyer | null> {
    const current = await this.getFlyer(userId, projectId, flyerId);
    const chosen = current?.alternatives?.find((a) => a.id === variantId);
    if (!current || !chosen) return null;
    const demoted = { id: variantId, html: current.html, ...(current.spec ? { spec: current.spec } : {}), ...(current.score !== undefined ? { score: current.score } : {}), imageUrl: signedVisualImageUrl(projectId, variantId) };
    const patched = await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      visuals: (existing.visuals || existing.flyers || []).map((visual) =>
        visual.id === flyerId
          ? { ...visual, html: chosen.html, ...(chosen.spec ? { spec: chosen.spec } : {}), ...(chosen.score !== undefined ? { score: chosen.score } : {}), alternatives: (visual.alternatives || []).map((a) => (a.id === variantId ? demoted : a)), updatedAt: new Date() }
          : visual
      ),
    }));
    const updated = this.visualsOf(patched).find((visual) => visual.id === flyerId) ?? null;
    if (!updated) return null;
    // Les deux images changent de place : le cache de chacune est recalculé à la demande.
    const [mainPng, altPng] = await Promise.all([cacheService.get<string>(this.flyerImageCacheKey(projectId, variantId), { prefix: 'flyer' }), cacheService.get<string>(this.flyerImageCacheKey(projectId, flyerId), { prefix: 'flyer' })]);
    await this.invalidateFlyerImage(projectId, flyerId);
    await this.invalidateFlyerImage(projectId, variantId);
    if (mainPng) await cacheService.set(this.flyerImageCacheKey(projectId, flyerId), mainPng, { prefix: 'flyer', ttl: 86400 });
    if (altPng) await cacheService.set(this.flyerImageCacheKey(projectId, variantId), altPng, { prefix: 'flyer', ttl: 86400 });
    logger.info('visual.variant_chosen', { event: 'visual.variant_chosen', projectId, flyerId, variantId, chosenScore: chosen.score, keptScore: current.score });
    // Les adresses signées ne changent pas d'un rendu à l'autre : une version les distingue, sans quoi le navigateur
    // remontrerait l'image d'avant le choix.
    const v = `&v=${Date.now().toString(36)}`;
    const signed = this.withSignedUrl(projectId, updated);
    return { ...signed, imageUrl: `${signed.imageUrl}${v}`, ...(signed.alternatives ? { alternatives: signed.alternatives.map((a) => ({ ...a, imageUrl: `${a.imageUrl}${v}` })) } : {}) };
  }

  async getFlyerImage(projectId: string, flyerId: string): Promise<Buffer> {
    const cacheKey = this.flyerImageCacheKey(projectId, flyerId);
    const cachedBase64 = await cacheService.get<string>(cacheKey, { prefix: 'flyer', ttl: 86400 });
    if (cachedBase64) {
      return Buffer.from(cachedBase64, 'base64');
    }

    // Use findOne instead of findById to bypass the repository cache.
    // The cache key used by findById('projects') is disjoint from the cache
    // invalidated during patchCommunication('users/userId/projects').
    const project = await this.projectRepository.findOne({ _id: projectId }, 'projects');
    if (!project) throw new Error(`Project not found: ${projectId}`);
    
    const communication = (project.analysisResultModel as any)?.communication;
    const library: any[] = communication?.visuals || communication?.flyers || [];
    // Une VARIANTE (`<id>--altN`) : son HTML est gardé dans le visuel dont elle est une proposition.
    const flyer = library.find((f: any) => f.id === flyerId) ?? (() => {
      const base = library.find((f: any) => flyerId.startsWith(`${f.id}--alt`));
      const alt = base?.alternatives?.find((a: any) => a.id === flyerId);
      return alt ? { ...alt, format: base.format } : undefined;
    })();
    if (!flyer || !flyer.html) {
      const availableFlyers = library.map((f: any) => f.id);
      logger.error(`Flyer not found or missing HTML: ${flyerId}`, { availableFlyers, flyerId, projectId });
      throw new Error(`Flyer not found or missing HTML: ${flyerId}`);
    }

    const branding = (project.analysisResultModel as any)?.branding;
    const typography = branding?.typography;

    // Le visuel tel qu'il est enregistré (après une éventuelle retouche dans l'éditeur) : une page du
    // moteur graphique est photographiée telle quelle, à ses cotes ; un visuel plus ancien reste lisible.
    const buffer = await renderVisualHtml(flyer.html, flyer.format, {
      primaryFont: typography?.primaryFont,
      secondaryFont: typography?.secondaryFont,
      url: typography?.url,
    });
    await cacheService.set(cacheKey, buffer.toString('base64'), { prefix: 'flyer', ttl: 86400 });

    return buffer;
  }

  // --------------------------------------------------------------------------
  // 7. Flyer editing (WYSIWYG editor + AI retouch)
  //
  // Même logique que les trois documents (business plan, pitch deck, charte) :
  // le HTML est la source de vérité, l'éditeur le renvoie tel quel, et l'IA
  // retouche la même chaîne. La seule différence tient au support : un visuel
  // n'est pas une section de `analysisResultModel`, il vit dans
  // `communication.flyers[]` et son rendu est un PNG produit à la demande — d'où
  // l'invalidation du cache image à chaque écriture, en lieu et place du cache
  // PDF invalidé par `SectionEditingService`.
  // --------------------------------------------------------------------------

  /** Un visuel du projet, par son id. */
  async getFlyer(userId: string, projectId: string, flyerId: string): Promise<Flyer | null> {
    const communication = await this.getCommunication(userId, projectId);
    const found = this.visualsOf(communication).find((visual) => visual.id === flyerId);
    return found ? this.withSignedUrl(projectId, found) : null;
  }

  /** Sauvegarde le HTML retouché à la main dans l'éditeur WYSIWYG. */
  async updateFlyerHtml(
    userId: string,
    projectId: string,
    flyerId: string,
    html: string
  ): Promise<Flyer | null> {
    const cleaned = sanitizeSectionHtml(html);
    if (!cleaned) {
      logger.warn(`[Communication] Refusing to save an empty HTML for flyer ${flyerId}`);
      return null;
    }

    const existingFlyer = await this.getFlyer(userId, projectId, flyerId);
    if (!existingFlyer) {
      logger.warn(`[Communication] Flyer ${flyerId} not found on updateFlyerHtml`);
      return null;
    }

    const patched = await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      visuals: (existing.visuals || existing.flyers || []).map((visual) =>
        visual.id === flyerId ? { ...visual, html: cleaned, updatedAt: new Date() } : visual
      ),
    }));
    const updated = this.visualsOf(patched).find((visual) => visual.id === flyerId) ?? null;
    if (!updated) {
      logger.warn(`[Communication] Failed to persist flyer ${flyerId}`);
      return null;
    }

    await this.invalidateFlyerImage(projectId, flyerId);
    logger.info(`[Communication] Flyer ${flyerId} updated from the editor`, { projectId });
    return updated;
  }

  /**
   * Retouche IA d'un visuel — le même code qu'iVision (`editVisual`) : les mots ou la photo changent, la page
   * gardée est rejouée sans modèle ; la forme change, l'auteur du moteur graphique réécrit SA page avec la
   * consigne ; une autre mise en page est demandée, la page est réécrite. Renvoie le visuel, déjà persisté.
   */
  async aiEditFlyer(
    userId: string,
    projectId: string,
    flyerId: string,
    instruction: string,
    language?: SupportedLanguage
  ): Promise<Flyer | null> {
    const communication = await this.getCommunication(userId, projectId);
    const flyer = this.visualsOf(communication).find((visual) => visual.id === flyerId);
    if (!flyer) {
      logger.warn(`[Communication] Flyer ${flyerId} not found on aiEditFlyer`);
      return null;
    }

    const context = communication?.context ?? (await this.extractContext(userId, projectId));
    const lang = language || context.language || 'fr';
    // Les mots du visuel : ceux enregistrés par le moteur, sinon (visuel plus ancien) ceux de son texte.
    const previous: WrittenCopy = flyer.copy ?? {
      headline: flyer.marketingText?.headline || flyer.brief || context.brandName,
      ...(flyer.marketingText?.subheadline ? { sub: flyer.marketingText.subheadline } : {}),
      facts: [],
    };
    const photo = flyer.photo ?? (flyer.backgroundImageUrl ? { url: flyer.backgroundImageUrl } : undefined);

    const result = await editVisual(
      {
        text: async (system, user) =>
          this.promptService.getCleanAIText(
            await withAiUsage({ userId, projectId, feature: 'communication', element: flyerId, operation: 'edit' }, () =>
              this.promptService.runPrompt(
                // Retouche, pas composition : config dédiée, moins chère (cf. AI_CONFIG.communication.flyerEdit).
                promptConfigFor(AI_CONFIG.communication.flyerEdit, userId, { language }),
                [
                  { role: 'system', content: system },
                  { role: 'user', content: user },
                ]
              )
            )
          ),
      },
      {
        instruction,
        language: lang,
        context,
        format: flyer.format,
        level: normalizeCreativity(flyer.creativity),
        copy: previous,
        ...(photo ? { photo } : {}),
        ...(flyer.spec ? { spec: flyer.spec } : {}),
        seed: flyer.seed ?? flyer.id,
        userId,
        projectId,
        tag: `communication:${projectId}`,
        imageColors: flyer.imageAnalysis?.dominantColors,
      }
    );
    if ((result.outcome !== 'edited' && result.outcome !== 'recomposed') || !result.out) {
      logger.warn(`[Communication] AI edit not applied to flyer ${flyerId}`, { outcome: result.outcome });
      return null;
    }
    const out = result.out;
    const edit = { copy: result.copy, layout: result.outcome === 'recomposed' ? 'change' : 'keep', photo: result.photo ? 'keep' : 'remove' };
    const keptPhoto = result.photo;
    const seed = result.seed;
    const html = sectionHtml(out);

    markRevisionAsAI(`Édition IA – visuel ${flyerId}: ${instruction}`.slice(0, 280));
    const patched = await this.patchCommunication(userId, projectId, (existing) => ({
      ...existing,
      visuals: (existing.visuals || existing.flyers || []).map((visual) =>
        visual.id === flyerId
          ? {
              ...visual,
              html,
              copy: edit.copy,
              seed,
              layout: out.spec.pattern.id,
              spec: out.spec,
              photo: keptPhoto,
              ...(keptPhoto ? {} : { backgroundImageUrl: undefined }),
              marketingText: { headline: edit.copy.headline, subheadline: edit.copy.sub, body: edit.copy.facts.map((f) => f.text).join(' · ') },
              updatedAt: new Date(),
            }
          : visual
      ),
    }));
    const updated = this.visualsOf(patched).find((visual) => visual.id === flyerId) ?? null;
    if (!updated) return null;
    await this.invalidateFlyerImage(projectId, flyerId);
    if (out.png) {
      await cacheService.set(this.flyerImageCacheKey(projectId, flyerId), out.png.toString('base64'), { prefix: 'flyer', ttl: 86400 });
    }
    logger.info(`[Communication] Flyer ${flyerId} AI-edited`, { projectId, instruction, layout: edit.layout, photo: edit.photo });
    return updated;
  }

  // --------------------------------------------------------------------------
  // Internals
  // --------------------------------------------------------------------------

  private async patchCommunication(
    userId: string,
    projectId: string,
    patcher: (existing: CommunicationModel) => CommunicationModel
  ): Promise<CommunicationModel | null> {
    const project = await this.projectRepository.findById(projectId, this.collection(userId), { bypassCache: true });
    if (!project) {
 logger.error(`patchCommunication: Project ${projectId} not found`);
      return null;
    }

    const analysis = (project.analysisResultModel as any) || {};
    // Migrer AVANT de patcher : sans cela un patch V2 écrirait ses `plans` à
    // côté d'un `calendar` V1 jamais converti, et les deux se contrediraient.
    const { model: existing } = migrateLegacyCommunication(
      (analysis.communication as CommunicationModel) || {}
    );
    const patched = patcher(existing);

    logger.info(`patchCommunication: updating project ${projectId} with new communication data (flyers count: ${patched.flyers?.length || 0})`);

    const updatedProject = await this.projectRepository.update(
      projectId,
      {
        ...project,
        analysisResultModel: {
          ...analysis,
          communication: patched,
        },
      },
      this.collection(userId)
    );

    if (!updatedProject) {
      logger.error(`patchCommunication: Failed to update project ${projectId} in database`);
    } else {
      logger.info(`patchCommunication: Successfully updated project ${projectId} in database`);
    }

    return updatedProject ? patched : null;
  }

  private buildProjectSummary(project: ProjectModel): string {
    // Intentionally SMALL — we do not send the full business plan.
    const parts = [
      `Project Name: ${project.name}`,
      `Description: ${project.longDescription || project.description}`,
      `Type: ${project.type}`,
      `Scope: ${project.scope}`,
      `Targets: ${project.targets}`,
    ];
    const branding = project.analysisResultModel?.branding;
    if (branding) {
      const primaryColors = branding.colors?.colors;
      parts.push(`Brand Colors: ${primaryColors ? JSON.stringify(primaryColors) : 'unspecified'}`);
      const primaryTypography = branding.typography;
      if (primaryTypography) {
        parts.push(
          `Typography: ${primaryTypography.primaryFont || ''} / ${
            primaryTypography.secondaryFont || ''
          }`
        );
      }
    }

    // Les deux livrables dont la stratégie DÉRIVE. Le résumé du projet ne
    // portait que sa fiche : la proposition de valeur et la cible extraites
    // décrivaient donc une marque, jamais un commerce — elles ignoraient ce qui
    // est vendu, à quel prix, et avec quels moyens.
    const foundations = this.buildStrategyFoundations(project);
    if (foundations) parts.push(`\n${foundations}`);

    return parts.join('\n');
  }

  /**
   * Le business plan et les prévisions financières, en quelques lignes.
   *
   * Envoyé à l'extraction du contexte ET à l'écriture de la stratégie : le
   * premier appel en tire une proposition de valeur et une cible justes, le
   * second a besoin des CHIFFRES eux-mêmes — un contexte tient en dix champs,
   * il ne transporte ni prix ni budget. `assertStrategyInputs` garantit que ces
   * deux blocs sont là quand la stratégie s'écrit.
   */
  private buildStrategyFoundations(project: ProjectModel): string | null {
    const blocks: string[] = [];

    const plan = this.summarizeBusinessPlanForStrategy(project);
    if (plan) blocks.push(`BUSINESS PLAN (what is actually sold, to whom):\n${plan}`);

    const finance = this.summarizeFinanceForStrategy(project);
    if (finance) blocks.push(`FINANCIAL FORECAST (the means and the figures):\n${finance}`);

    return blocks.length > 0 ? blocks.join('\n\n') : null;
  }

  /**
   * Les sections du business plan qui disent à qui l'on parle et de quoi.
   *
   * On ne prend QUE les résumés, et seulement des sections utiles à une
   * stratégie de communication : le document entier pèse plusieurs dizaines de
   * milliers de caractères, et la trésorerie prévisionnelle n'apprend rien à
   * qui doit choisir un ton et des canaux.
   */
  private summarizeBusinessPlanForStrategy(project: ProjectModel): string | null {
    const plan = findDocument(project.analysisResultModel ?? null, 'businessPlan');
    if (!plan) return null;

    const wanted =
      /(r[ée]sum[ée]|synth[èe]se|executive|march[ée]|client|concurrence|offre|produit|service|proposition|valeur|business model|mod[èe]le|strat[ée]gie|commercial|marketing)/i;
    const lines: string[] = [];
    for (const section of plan.sections ?? []) {
      const summary = String(section?.summary ?? '').trim();
      if (!summary || !wanted.test(section?.name ?? '')) continue;
      lines.push(`- ${section.name}: ${summary.slice(0, 600)}`);
      if (lines.length >= 8) break;
    }
    return lines.length > 0 ? lines.join('\n') : null;
  }

  /**
   * Les chiffres qu'une stratégie de communication doit respecter.
   *
   * Un panier moyen de 2 000 F et un panier de 2 000 000 F n'appellent ni le
   * même ton, ni les mêmes canaux, ni la même cadence — et une stratégie qui
   * ignore le budget de communication réellement provisionné propose des
   * campagnes que le projet ne peut pas payer. Les tableaux mensuels ne partent
   * jamais : seulement les totaux.
   */
  private summarizeFinanceForStrategy(project: ProjectModel): string | null {
    const finance = project.analysisResultModel?.finance;
    if (!finance) return null;

    const currency = finance.meta?.currency || project.currency || 'XAF';
    const lines: string[] = [];

    const products = (finance.products ?? []).slice(0, 6);
    if (products.length > 0) {
      lines.push(
        `- Offer and prices (${currency}): ${products
          .map((product: any) => `${product?.name ?? 'produit'} @ ${product?.unitPrice ?? '?'}`)
          .join(' · ')}`
      );
    }

    const yearlyRevenue = finance.computed?.revenue?.yearlyTotal;
    if (Array.isArray(yearlyRevenue) && yearlyRevenue.length > 0) {
      lines.push(`- Projected yearly revenue (${currency}): ${yearlyRevenue.join(' · ')}`);
    }

    // Le poste de communication, quand il existe dans les charges fixes : c'est
    // la borne de ce que la stratégie peut proposer.
    const marketingBudget = this.marketingBudgetOf(finance);
    if (marketingBudget !== null) {
      lines.push(`- Monthly marketing / communication budget (${currency}): ${marketingBudget}`);
    }

    return lines.length > 0 ? lines.join('\n') : null;
  }

  /**
   * Le budget de communication lu dans les charges fixes, `null` s'il n'y en a
   * pas. Reconnu sur le libellé : le modèle Finance n'a pas de poste dédié.
   */
  private marketingBudgetOf(finance: any): number | null {
    const lines = Object.values(finance?.fixedCharges ?? {})
      .flat()
      .filter((line): line is Record<string, unknown> => !!line && typeof line === 'object');

    let total = 0;
    let found = false;
    for (const line of lines) {
      const label = String(line['label'] ?? line['name'] ?? '');
      if (!/(communicat|marketing|publicit|pub\b|advertis)/i.test(label)) continue;
      const amount = Number(line['monthlyAmount'] ?? line['amount'] ?? 0);
      if (!Number.isFinite(amount)) continue;
      total += amount;
      found = true;
    }
    return found ? Math.round(total) : null;
  }

  /**
   * Refuse d'écrire une stratégie de communication sans ses deux entrées.
   *
   * Ce n'est pas une précaution de forme. Une stratégie produite sur la seule
   * fiche du projet est plausible et creuse : elle invente un positionnement
   * sans savoir ce qui est vendu, et propose des campagnes sans savoir ce qui
   * peut être dépensé. Or tout le module en DÉRIVE — chaque période y prend son
   * angle, chaque visuel son ton. Une boussole fausse fait dévier tout ce qui
   * la suit, et l'utilisateur paie chacune de ces dérives.
   *
   * @throws MissingProjectInputsError avec la liste, pour que l'interface
   * nomme ce qui manque et y conduise.
   */
  private assertStrategyInputs(project: ProjectModel): void {
    const { inputs } = assessProjectInputs(project);
    const missing = missingAmong(inputs, STRATEGY_REQUIRED_INPUTS);
    if (missing.length === 0) return;

    logger.info(`[Communication] Strategy refused, missing inputs: ${missing.join(', ')}`, {
      projectId: project.id,
    });
    throw new MissingProjectInputsError(
      missing,
      "La stratégie de communication se déduit du business plan et des prévisions financières. Générez-les d'abord : sans eux, la stratégie décrirait une marque, pas votre activité."
    );
  }

  private hashProjectForContext(project: ProjectModel): string {
    const logo = project.analysisResultModel?.branding?.logo as any;
    // Fingerprint the logo declensions so that generating logos AFTER the first
    // context extraction invalidates the cache and re-runs extraction — otherwise
    // context.branding.logoUrls stays empty and visuals never receive the logo.
    const logoFingerprint = logo
      ? {
          primary: logo.assetUrls?.primary,
          icon: logo.assetUrls?.icon,
          withText: logo.assetUrls?.withText,
          iconOnly: logo.assetUrls?.iconOnly,
          hasVariations: !!logo.variations,
          // Le contenu, pas la longueur : changer une couleur du logo garde la
          // même longueur, et le contexte (en cache trente jours) serait resté sur l'ancien.
          svg: crypto.createHash('sha256').update(logo.svg || '').digest('hex').slice(0, 16),
        }
      : null;
    return crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          name: project.name,
          description: project.longDescription || project.description,
          type: project.type,
          scope: project.scope,
          targets: project.targets,
          colors: project.analysisResultModel?.branding?.colors?.colors,
          typo: project.analysisResultModel?.branding?.typography,
          // Changer de direction artistique doit invalider le contexte : sans
          // cela, les visuels continuaient d'être composés sur l'ancien parti
          // pris pendant deux heures.
          artDirection: project.analysisResultModel?.branding?.artDirection?.styleId,
          logo: logoFingerprint,
          // Le business plan et les prévisions nourrissent désormais le résumé
          // envoyé au modèle : sans eux dans l'empreinte, compléter son plan
          // laissait le contexte — donc la stratégie et le ton des visuels —
          // calé sur la fiche projet seule pendant deux heures.
          plan: this.businessPlanFingerprint(project),
          finance: this.financeFingerprint(project),
        })
      )
      .digest('hex')
      .substring(0, 16);
  }

  /**
   * Empreinte du business plan : ce qui change quand son contenu change.
   *
   * On ne hache pas le document — plusieurs dizaines de milliers de caractères
   * à chaque lecture de contexte. Le nombre de sections remplies et la date de
   * dernière écriture suffisent à dater une régénération.
   */
  private businessPlanFingerprint(project: ProjectModel): string | null {
    const plan = findDocument(project.analysisResultModel ?? null, 'businessPlan');
    if (!plan) return null;
    const filled = (plan.sections ?? []).filter(
      (section) => String(section?.summary ?? '').trim().length > 0
    ).length;
    return `${filled}:${new Date(plan.updatedAt ?? 0).getTime()}`;
  }

  /** Même principe pour les prévisions financières. */
  private financeFingerprint(project: ProjectModel): string | null {
    const finance = project.analysisResultModel?.finance;
    if (!finance) return null;
    return [
      (finance.products ?? []).length,
      (finance.salesObjectives ?? []).length,
      new Date(finance.updatedAt ?? 0).getTime(),
    ].join(':');
  }

  /** L'intention d'un visuel (ton de la composition) : règle du moteur partagé. */
  private inferVisualIntent(content: { intent?: VisualIntent; title?: string; hook?: string; description?: string; callToAction?: string }): VisualIntent {
    return coreInferVisualIntent(content);
  }

  /**
   * Substitue les `{{MARQUEURS}}` d'un prompt en un seul passage.
   *
   * Un marqueur absent de la table est laissé tel quel ET signalé : un `{{…}}`
   * qui atteint le modèle est un réglage qu'on croyait transmis et qui ne l'est
   * pas — le genre de bug qui ne casse rien et dégrade tout.
   */
  private applyPlaceholders(template: string, values: Record<string, string>): string {
    const missing = new Set<string>();
    const rendered = template.replace(/\{\{([A-Za-z0-9_.]+)\}\}/g, (match, key: string) => {
      if (key in values) return values[key];
      missing.add(key);
      return match;
    });
    if (missing.size) {
      logger.warn('[Communication] Unresolved placeholders in the flyer prompt', {
        placeholders: [...missing],
      });
    }
    return rendered;
  }

  /**
   * Aplatit une arborescence d'URLs (les déclinaisons de logo sont imbriquées
   * par usage puis par fond) en une simple liste de chaînes.
   */
  private collectStringValues(source: unknown): string[] {
    if (typeof source === 'string') return [source];
    if (!source || typeof source !== 'object') return [];
    return Object.values(source as Record<string, unknown>).flatMap((value) =>
      this.collectStringValues(value)
    );
  }

  private shortHash(data: unknown): string {
    return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex').substring(0, 16);
  }

  private trendBucketKey(context: CommunicationContext): string {
    // Cache trends per industry bucket, not per project, so multiple users
    // in the same vertical share the signal cache.
    const bucket = (context.businessType || 'generic')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 48);
    return `signals:${bucket}`;
  }

  private safeJson<T>(raw: string): T | null {
    if (!raw) return null;
    const cleaned = raw
      .replace(/^```(json)?\s*/i, '')
      .replace(/```$/g, '')
      .trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch (err) {
      // Try to recover the first {...} or [...] block.
      const match = cleaned.match(/[\[{][\s\S]*[\]}]/);
      if (match) {
        try {
          return JSON.parse(match[0]) as T;
        } catch {
          /* ignore */
        }
      }
      logger.warn('CommunicationService: failed to parse JSON output', {
        preview: cleaned.slice(0, 200),
      });
      return null;
    }
  }

  private normaliseContentIdea(raw: Partial<ContentIdea>, index: number): ContentIdea {
    const id = raw.id || `content-${index + 1}`;
    return {
      id,
      title: raw.title || 'Untitled content',
      hook: raw.hook || '',
      description: raw.description || '',
      format: (raw.format as ContentIdea['format']) || 'post',
      channel: (raw.channel as ContentIdea['channel']) || 'linkedin',
      scheduledFor:
        raw.scheduledFor ||
        new Date(Date.now() + index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      week: typeof raw.week === 'number' ? raw.week : Math.floor(index / 3) + 1,
      hashtags: Array.isArray(raw.hashtags) ? raw.hashtags!.slice(0, 6) : [],
      callToAction: raw.callToAction || 'Learn more',
      status: (raw.status as ContentIdea['status']) || 'idea',
      flyerIds: Array.isArray(raw.flyerIds) ? raw.flyerIds : [],
    };
  }


}
