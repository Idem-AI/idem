/**
 * ResearchTeamService — moteur mutualisé "équipe d'agents".
 *
 * Un orchestrateur pilote, pour chaque section d'un livrable, une petite équipe:
 *   1. Chercheur(s)  — interrogent le web via le grounding Google Search, ne
 *      retiennent que des faits appuyés par de vraies sources (URLs réelles).
 *   2. Rédacteur     — compose la section UNIQUEMENT à partir des faits sourcés,
 *      avec citations inline [sN] et une liste de sources.
 *   3. Vérificateur  — contrôle que chaque donnée chiffrée porte une source; les
 *      affirmations non sourcées sont signalées (et, si critique, corrigées).
 *
 * Chaque micro-action est diffusée en temps réel via `emit` pour alimenter la
 * "salle de contrôle" côté UI. Le service est agnostique du livrable: business
 * plan, prévisions financières… lui passent une liste de DeliverableSection.
 */

import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import logger from '../../config/logger';
import { AI_CONFIG, LLMProvider, ROLE_MODELS } from '../../config/ai.config';
import { contentContract, sectionFromModel, SectionContent, systemSection, volumeDirective } from '@idem/graphic-engine';
import { parseLlmJson } from '../../utils/llm-json.util';
import { checkCitations, stripUncited } from './citation-check';
import { cacheService } from '../cache.service';
import {
  PromptService,
  PromptConfig,
  AIChatMessage,
  GroundedSourceRaw,
  GroundedSupport,
  promptService,
  WEB_RESULTS_PER_CALL,
} from '../prompt.service';
import { ISIC_SECTIONS } from './sector-classifier';
import {
  AgentEvent,
  AgentEventPayload,
  AgentRole,
  DeliverableSection,
  ResearchEmit,
  ResearchFinding,
  ResearchSource,
  ResearchedSection,
  StoredResearch,
  VerificationVerdict,
} from './research.types';

/** Résultat interne d'un brief de recherche fondé (conserve les index de grounding). */
interface BriefResult {
  brief: string;
  queries: string[];
  sources: GroundedSourceRaw[];
  supports: GroundedSupport[];
  narrative: string;
}

export interface ResearchTeamContext {
  /** Contexte projet compact (nom, description, cible, pays…). */
  projectContext: string;
  /**
   * Identité STABLE du projet, pour le cache des recherches.
   *
   * Distincte de `projectContext`, qui est du texte destiné au modèle et peut
   * changer pour des raisons de sérialisation. Une clé de cache doit changer
   * quand les faits à chercher changent, jamais autrement.
   */
  projectId?: string;
  /**
   * Nom de la page de bibliographie à ajouter en fin de livrable.
   *
   * Renseigné, l'équipe rassemble toutes les sources vérifiées sur une page
   * finale, groupées par section. Absent, aucune page n'est ajoutée — un deck
   * ne veut pas de bibliographie.
   */
  resourcesSectionName?: string;
  /** Contexte de marque optionnel (couleurs, langue…). */
  brandContext?: string;
  /** Langue de sortie ('French' | 'English'). */
  language: string;
  userId: string;
  /** Devise, pour ancrer les données financières (optionnel). */
  currency?: string;
  /**
   * Les recherches DÉJÀ faites pour ce livrable, enregistrées avec ses sections (nom de section → recherche).
   * Une régénération change la forme, jamais les faits : une section qui en a une n'interroge pas le web.
   */
  storedResearch?: Record<string, StoredResearch>;
  /**
   * RÉGÉNÉRATION : aucun appel web, en aucun cas. Les sections relisent `storedResearch` (ou le cache) ;
   * celle qui n'a rien d'enregistré est écrite sans données web. Régénérer refait la FORME, jamais la
   * collecte — l'utilisateur ne paie pas deux fois la même recherche.
   */
  reuseOnly?: boolean;
  /**
   * PLAFOND DE RECHERCHE WEB de la génération, en résultats (`WEB_RESULT_BUDGETS`). Le greffon facture chaque
   * résultat : au-delà, les sections relisent la recherche partagée du secteur et du pays, ou s'écrivent sans web.
   * Absent : pas de plafond.
   */
  webResultBudget?: number;
  /** Section CITI rév. 4 du projet (`classifySector`), pour la recherche partagée par secteur et par pays. */
  sector?: string | null;
  /** Pays du projet, pour la recherche partagée par secteur et par pays. */
  country?: string;

  /**
   * La PAGE : le moteur graphique (@idem/graphic-engine) compose la section DANS le document du
   * livrable — même charte, même plan, même mémoire de diversité que ses autres pages, sinon le
   * document aurait deux identités visuelles. Absent (recherche de marché du module Finance), la
   * section rend son texte.
   */
  renderPage?: (sectionName: string, section: SectionContent, index: number) => Promise<string>;
}

const RESEARCH_CONFIG: PromptConfig = {
  provider: LLMProvider.OPENROUTER,
  // Synthétiser des résultats de recherche est une tâche mécanique : on résume
  // ce qui est là, on n'invente pas de raisonnement. Mesuré sur une section,
  // l'étage mécanique rend la même synthèse 1,5× plus vite (4,2 s contre 6,5 s).
  modelName: ROLE_MODELS.mechanical,
  promptType: 'research',
  // Une seule synthèse factuelle et concise par section: on borne la sortie
  // pour réduire coût et latence sans sacrifier les faits chiffrés.
  llmOptions: { temperature: 0.3, maxOutputTokens: 1536 },
};

const WRITER_CONFIG: PromptConfig = {
  provider: AI_CONFIG.businessPlan.provider,
  modelName: AI_CONFIG.businessPlan.modelName,
  promptType: 'research-writer',
  // Le rédacteur produit désormais du CONTENU STRUCTURÉ (`SectionContent`), pas
  // du HTML : c'est le gabarit qui compose la page. Trois conséquences, et
  // c'est ici qu'elles se règlent.
  //
  //  · RAISONNEMENT COUPÉ. Il servait à arbitrer une mise en page et à tenir la
  //    charte ; le gabarit et le linter ont repris les deux. Ce qui restait
  //    n'était plus de la réflexion utile mais du budget consommé — et les
  //    tokens de réflexion se décomptent de `maxOutputTokens`. C'est ce qui
  //    tronquait les sections : celles issues de la recherche sont les plus
  //    longues du livrable, donc les premières à toucher le plafond. Trois
  //    pages d'un business plan livré sont ainsi sorties en JSON brut.
  //  · MODE JSON. La sortie est un objet ; l'exiger évite le préambule en prose
  //    que certains modèles ajoutent et qui fait échouer l'analyse.
  //  · BUDGET INCHANGÉ à 10 000, volontairement large. La réflexion ne le
  //    grignote plus, le contenu réel tient sous 3 000, et la marge restante ne
  //    coûte rien : ce sont les tokens PRODUITS qui font la latence, pas le
  //    plafond autorisé. Cette marge est ce qui rend la troncature improbable.
  llmOptions: {
    maxOutputTokens: 10000,
    temperature: 0.55,
    thinkingBudget: 0,
    jsonMode: true,
    extraBody: { thinking: { type: 'disabled' } },
  },
};

// Le vérificateur n'appelle plus de modèle (diagnostic RS2) : `citation-check.ts` applique la règle par le code.

/**
 * Concurrence max de sections traitées en parallèle.
 *
 * ⚠️ NE PAS AUGMENTER sans mesurer. Monter à 5 paraît évident — neuf sections
 * en deux vagues au lieu de trois — et donne l'inverse : mesuré sur le pipeline
 * complet, 162 s contre 121 s. Chaque section lance quatre recherches et trois
 * appels ; à cinq de front, la file d'attente côté fournisseur coûte plus que
 * la vague économisée.
 */
const SECTION_CONCURRENCY = 3;
/** Nombre max d'axes de recherche fusionnés dans l'unique appel grounded. */
const MAX_BRIEFS_PER_SECTION = 3;

/**
 * Durée de vie du CACHE DES RECHERCHES — ce que le web a réellement répondu.
 *
 * ── POURQUOI C'EST LONG, ET POURQUOI CE N'EST PAS LA MÊME CHOSE ─────────────
 *
 * Les deux durées partageaient la même constante de deux heures. C'était une
 * confusion coûteuse : un cache de contexte fournisseur et un corpus de faits
 * collectés sur le web n'ont ni le même usage ni la même péremption. Deux
 * heures après, régénérer un business plan relançait quatre recherches par
 * section — la partie la plus lente du livrable, refaite pour rien.
 *
 * Or la recherche est le seul poste qui ne dépend pas de nous : appels réseau,
 * latence du moteur, quotas. Le rédacteur, lui, retravaille à chaque fois — ce
 * qui est voulu, puisque le contenu doit suivre le projet.
 *
 * Sept jours : assez long pour que toute une phase d'itération sur la mise en
 * page réutilise les mêmes faits, assez court pour qu'une donnée de marché ne
 * vieillisse pas dans un document qu'on présentera. Réutiliser les mêmes
 * sources d'une génération à l'autre a un second effet, non recherché mais
 * bienvenu : le document devient reproductible, et deux exports du même projet
 * citent les mêmes références.
 *
 * La clé porte le projet, la langue, la section et les axes de recherche : elle
 * change d'elle-même dès que l'un d'eux change, ce qui relance la recherche
 * exactement quand il le faut. Modifier la description du projet suffit donc à
 * forcer une collecte fraîche, sans purge manuelle.
 */
const RESEARCH_CACHE_TTL = Number(process.env.IDEM_RESEARCH_CACHE_TTL ?? 7 * 24 * 3600);
/** Borne de la synthèse de recherche transmise au rédacteur. */
const MAX_DIGEST_CHARS = 4000;

export class ResearchTeamService {
  constructor(private readonly promptService: PromptService) {}

  /**
   * Exécute l'équipe pour un ensemble de sections. Retourne les sections
   * finalisées. `persistSection` est appelé après chaque section (persistance
   * incrémentale, comme le flux business plan existant).
   */
  async runResearchTeam(
    sections: DeliverableSection[],
    ctx: ResearchTeamContext,
    emit: ResearchEmit,
    persistSection?: (section: ResearchedSection) => Promise<void>
  ): Promise<ResearchedSection[]> {
    const runId = uuidv4();
    logger.info(`ResearchTeam run ${runId} started for ${sections.length} sections`);

    await this.safeEmit(emit, {
      type: 'agent_event',
      timestamp: new Date().toISOString(),
      agentEvent: this.event(runId, 'orchestrator', 'orchestrator', {
        kind: 'agent_status',
        status: 'planning',
        message: `Constitution de l'équipe et répartition de ${sections.length} sections`,
      }),
    });

    const runCtx: ResearchTeamContext & { webCalls?: { remaining: number }; sectorResearch?: StoredResearch } = { ...ctx };
    if (ctx.webResultBudget !== undefined && !ctx.reuseOnly) {
      runCtx.webCalls = { remaining: Math.floor(ctx.webResultBudget / WEB_RESULTS_PER_CALL) };
      runCtx.sectorResearch = (await this.sectorResearch(runCtx)) ?? undefined;
      logger.info(
        `ResearchTeam run ${runId} : plafond de ${ctx.webResultBudget} résultats web ` +
          `(${runCtx.webCalls.remaining} appel(s) restant(s) après la recherche sectorielle).`
      );
    }

    const results: ResearchedSection[] = [];
    // Sources retenues par section, dans l'ordre de citation : c'est cette
    // table qui alimente la page « Ressources » en fin de livrable.
    const sourcesBySection: Array<{ section: string; sources: ResearchSource[] }> = [];
    try {
    // Exécution par vagues avec concurrence limitée.
    for (let i = 0; i < sections.length; i += SECTION_CONCURRENCY) {
      const batch = sections.slice(i, i + SECTION_CONCURRENCY);
      const settled = await Promise.all(
        batch.map((section) => this.runSection(runId, section, runCtx, emit, sections.indexOf(section)))
      );
      for (const section of settled) {
        results.push(section);
        if (section.sources.length > 0) {
          sourcesBySection.push({ section: section.name, sources: section.sources });
        }
        if (persistSection) {
          try {
            await persistSection(section);
          } catch (err: any) {
            logger.error(`persistSection failed for "${section.name}": ${err.message}`);
          }
        }
        await this.safeEmit(emit, {
          type: 'section_completed',
          section,
          timestamp: new Date().toISOString(),
        });
      }
    }

    await this.safeEmit(emit, {
      type: 'agent_event',
      timestamp: new Date().toISOString(),
      agentEvent: this.event(runId, 'orchestrator', 'orchestrator', {
        kind: 'agent_status',
        status: 'done',
        message: 'Livrable finalisé et vérifié',
      }),
    });
    // PAGE « RESSOURCES » — construite par le code, aucun appel de modèle.
    // Elle est ajoutée en dernier pour disposer des sources de TOUTES les
    // sections, y compris celles traitées dans la dernière vague.
    if (ctx.resourcesSectionName && sourcesBySection.length > 0) {
      const resources = await this.buildResourcesSection(
        ctx.resourcesSectionName,
        sourcesBySection,
        runCtx,
        sections.length + 1
      );
      results.push(resources);
      if (persistSection) {
        try {
          await persistSection(resources);
        } catch (error) {
          logger.warn(`ResearchTeam : page « ${ctx.resourcesSectionName} » non persistée: ${error}`);
        }
      }
    }

    await this.safeEmit(emit, {
      type: 'run_completed',
      sectionCount: results.length,
      timestamp: new Date().toISOString(),
    });

    logger.info(`ResearchTeam run ${runId} completed (${results.length} sections)`);
    return results;
    } finally {
      // Rien à libérer : plus de cache de contexte serveur.
    }
  }

  /** Bloc de contexte partagé mis en cache et réutilisé par les rédacteurs. */
  private buildSharedContext(ctx: ResearchTeamContext): string {
    return (
      `CONTEXTE PROJET:\n${ctx.projectContext}\n` +
      (ctx.brandContext ? `\nCONTEXTE MARQUE:\n${ctx.brandContext}\n` : '') +
      (ctx.currency ? `\nDEVISE: ${ctx.currency}\n` : '')
    );
  }

  // -------------------------------------------------------------------------
  // Pipeline d'une section
  // -------------------------------------------------------------------------

  private async runSection(
    runId: string,
    section: DeliverableSection,
    ctx: ResearchTeamContext,
    emit: ResearchEmit,
    /** Rang de la section dans le livrable — certains archétypes en font un élément graphique. */
    sectionIndex: number
  ): Promise<ResearchedSection> {
    try {
      // Page fabriquée par le code (la couverture) : rien à chercher ni à
      // vérifier, le rendu est le livrable.
      if (section.compose) {
        const data = await section.compose();
        await this.emitAgent(emit, runId, 'writer', `writer:${section.name}`, section.name, {
          kind: 'agent_status',
          status: 'done',
          message: 'Section finalisée',
        });
        return { name: section.name, data, summary: section.name, sources: [] };
      }

      let sources: ResearchSource[] = [];
      let researchDigest = '';
      /** La trace entière de la recherche, enregistrée avec la section (relue par une régénération). */
      let collected: StoredResearch | undefined;

      if (section.needsResearch) {
        collected = await this.research(runId, section, ctx, emit);
        sources = collected.sources;
        researchDigest = collected.digest;
      }

      const draft = await this.write(runId, section, ctx, sources, researchDigest, emit);
      const verdict = await this.verify(runId, section, ctx, draft, sources, emit);

      let finalData = draft;
      // Des données chiffrées sans citation valide : le CODE retire ces phrases de la prose (diagnostic RS1). Plus de
      // réécriture par le modèle — elle refaisait toute la section en HTML et perdait tableaux et séries.
      if (!verdict.passed) finalData = this.removeUncited(section, ctx, draft, sources);

      const finalizedHtml = await this.finalizeResearchedSection(finalData, ctx, section, sectionIndex + 1);
      const result: ResearchedSection = {
        name: section.name,
        data: finalizedHtml,
        summary: `${section.name} — ${sources.length} source(s) vérifiée(s)`,
        sources,
        verdict,
        // La trace ENTIÈRE voyage avec la section : sources non citées, faits écartés et texte complet compris.
        ...(collected ? { research: collected } : {}),
      };

      await this.emitAgent(emit, runId, 'writer', `writer:${section.name}`, section.name, {
        kind: 'agent_status',
        status: 'done',
        message: 'Section finalisée',
      });
      return result;
    } catch (err: any) {
      logger.error(`ResearchTeam section "${section.name}" failed: ${err.message}`, {
        stack: err.stack,
      });
      await this.emitAgent(emit, runId, 'orchestrator', 'orchestrator', section.name, {
        kind: 'agent_status',
        status: 'error',
        message: `Échec sur "${section.name}": ${err.message}`,
      });
      // On renvoie une section dégradée (HTML) plutôt que d'interrompre tout le run. Marquée `data-idem-failed` :
      // l'application la montre (avec « régénérer »), le PDF livré ne l'imprime jamais.
      return {
        name: section.name,
        data:
          '<div data-idem-failed="1" class="w-[210mm] min-h-[297mm] p-[12mm] flex items-center justify-center">' +
          '<p class="text-sm text-gray-500">⚠️ La génération sourcée de cette section a échoué. ' +
          'Vous pouvez la régénérer.</p></div>',
        summary: `${section.name} — échec de génération`,
        sources: [],
      };
    }
  }

  // -------------------------------------------------------------------------
  // Agent chercheur (grounding)
  // -------------------------------------------------------------------------

  private async research(
    runId: string,
    section: DeliverableSection,
    ctx: ResearchTeamContext,
    emit: ResearchEmit
  ): Promise<StoredResearch> {
    const agentId = `researcher:${section.name}`;
    const briefs = (section.researchBriefs && section.researchBriefs.length > 0
      ? section.researchBriefs
      : this.deriveBriefs(section, ctx)
    ).slice(0, MAX_BRIEFS_PER_SECTION);

    // La recherche enregistrée avec le livrable passe d'abord (elle ne périme pas) ; puis le cache : une
    // reprise/régénération ne relance pas des recherches identiques.
    const cacheKey = this.researchCacheKey(ctx, section.name, briefs);
    const stored = ctx.storedResearch?.[section.name];
    const cached =
      stored && Array.isArray(stored.sources) && stored.digest
        ? stored
        : await cacheService.get<StoredResearch>(cacheKey, {
            prefix: 'ai',
            ttl: RESEARCH_CACHE_TTL,
          });
    if (cached && Array.isArray(cached.sources)) {
      // Tracé explicitement : sans cette ligne, personne ne peut dire si le
      // cache sert réellement, et une régénération lente reste inexplicable.
      logger.info(
        `ResearchTeam « ${section.name} » : recherche RÉUTILISÉE ${cached === stored ? 'du livrable' : 'du cache'} ` +
          `(${cached.sources.length} source(s), ${cached.findings?.length ?? 0} fait(s), aucun appel web).`
      );
      await this.emitAgent(emit, runId, 'researcher', agentId, section.name, {
        kind: 'agent_status',
        status: 'searching',
        message: `Réutilisation de ${cached.sources.length} source(s) déjà collectée(s)`,
      });
      for (const source of cached.sources) {
        await this.emitAgent(emit, runId, 'researcher', agentId, section.name, {
          kind: 'source_found',
          source,
        });
      }
      // Les faits relevés la première fois sont rejoués : la page régénérée dispose de la même matière, y
      // compris de ce que la version précédente n'avait pas repris.
      for (const finding of cached.findings ?? []) {
        await this.emitAgent(emit, runId, 'researcher', agentId, section.name, { kind: 'finding', finding });
      }
      await this.emitAgent(emit, runId, 'researcher', agentId, section.name, {
        kind: 'agent_status',
        status: 'done',
        message: `${cached.sources.length} source(s) réutilisée(s)`,
      });
      // Le résumé est reconstruit depuis le TEXTE INTÉGRAL gardé : une recherche relue vaut la première,
      // jamais une version déjà rognée d'elle-même.
      return cached.narrative
        ? { ...cached, digest: this.buildResearchDigest([cached.narrative], cached.sources) }
        : cached;
    }

    // RÉGÉNÉRER NE CHERCHE PAS. Sans trace à relire, la section est écrite sans données web plutôt que de
    // relancer une collecte que l'utilisateur a explicitement exclue de la régénération (05/11/2026).
    if (ctx.reuseOnly) {
      logger.warn(
        `ResearchTeam « ${section.name} » : régénération sans recherche enregistrée — écrite SANS données web (aucun appel).`
      );
      await this.emitAgent(emit, runId, 'researcher', agentId, section.name, {
        kind: 'agent_status',
        status: 'done',
        message: 'Aucune recherche enregistrée pour cette section — régénérée sans appel web',
      });
      return { sources: [], digest: this.buildResearchDigest([], []) };
    }

    // PLAFOND DE LA GÉNÉRATION : un appel se réserve AVANT d'être lancé (sections en parallèle).
    const webCalls = (ctx as { webCalls?: { remaining: number } }).webCalls;
    if (webCalls) {
      if (webCalls.remaining <= 0) {
        const shared = (ctx as { sectorResearch?: StoredResearch }).sectorResearch;
        logger.info(
          `ResearchTeam « ${section.name} » : plafond web atteint, ` +
            (shared ? `recherche du secteur et du pays relue (${shared.sources.length} source(s)).` : 'écrite sans données web.')
        );
        await this.emitAgent(emit, runId, 'researcher', agentId, section.name, {
          kind: 'agent_status',
          status: 'done',
          message: shared ? `${shared.sources.length} source(s) du secteur réutilisée(s)` : 'Rédigée à partir des données du projet',
        });
        return shared ?? { sources: [], digest: this.buildResearchDigest([], []) };
      }
      webCalls.remaining -= 1;
    }

    logger.info(
      `ResearchTeam « ${section.name} » : aucune recherche en cache (clé ${cacheKey}), collecte web.`
    );

    await this.emitAgent(emit, runId, 'researcher', agentId, section.name, {
      kind: 'agent_status',
      status: 'searching',
      message: `Recherche de données réelles pour « ${section.name} »`,
    });

    // UN SEUL appel grounded consolidé pour toute la section (le modèle lance
    // lui-même plusieurs recherches web internes pour couvrir chaque axe).
    const result = await this.runGrounded(runId, agentId, section.name, briefs, ctx, emit);

    const globalSources: ResearchSource[] = [];
    const urlToId = new Map<string, string>();
    const localIdxToGlobalId = new Map<number, string>();
    for (const src of result.sources) {
      let id = urlToId.get(src.url);
      if (!id) {
        id = `s${globalSources.length + 1}`;
        urlToId.set(src.url, id);
        const source: ResearchSource = {
          id,
          title: src.title,
          url: src.url,
          domain: src.domain,
          retrievedAt: new Date().toISOString(),
        };
        globalSources.push(source);
        await this.emitAgent(emit, runId, 'researcher', agentId, section.name, {
          kind: 'source_found',
          source,
        });
      }
      localIdxToGlobalId.set(src.index, id);
    }

    // Tous les faits relevés sont GARDÉS, pas seulement diffusés : une régénération les relit (le rédacteur
    // n'en reprend qu'une partie, le reste se perdait avec le flux).
    const findings: ResearchFinding[] = [];
    for (const support of result.supports) {
      const sourceIds = support.sourceIndexes
        .map((idx) => localIdxToGlobalId.get(idx))
        .filter((v): v is string => !!v);
      if (sourceIds.length === 0) continue;
      const finding: ResearchFinding = { claim: support.text, sourceIds };
      findings.push(finding);
      await this.emitAgent(emit, runId, 'researcher', agentId, section.name, {
        kind: 'finding',
        finding,
      });
    }

    await this.emitAgent(emit, runId, 'researcher', agentId, section.name, {
      kind: 'agent_status',
      status: 'done',
      message: `${globalSources.length} source(s) réelle(s) collectée(s)`,
    });

    const narrative = result.narrative.trim();
    const digest = this.buildResearchDigest(narrative ? [narrative] : [], globalSources);
    // La TRACE ENTIÈRE : le texte complet (le résumé en est une version bornée), les faits et les axes lancés.
    const payload: StoredResearch = {
      sources: globalSources,
      digest,
      ...(narrative ? { narrative } : {}),
      ...(findings.length ? { findings } : {}),
      briefs,
      collectedAt: new Date().toISOString(),
    };
    logger.info(
      `ResearchTeam : ${globalSources.length} source(s) collectée(s) et mises en cache ` +
        `pour ${Math.round(RESEARCH_CACHE_TTL / 3600)} h.`
    );
    await cacheService.set(cacheKey, payload, { prefix: 'ai', ttl: RESEARCH_CACHE_TTL });
    return payload;
  }

  /**
   * La recherche PARTAGÉE du secteur et du pays : une mission sans aucune donnée du projet (le secteur et le pays
   * seulement), donc réutilisable par tous les projets du même secteur et du même pays sans rien révéler de l'un à
   * l'autre. Gardée 30 jours ; elle consomme un appel du plafond seulement quand elle n'existe pas encore.
   */
  private async sectorResearch(
    ctx: ResearchTeamContext & { webCalls?: { remaining: number } }
  ): Promise<StoredResearch | null> {
    const sector = ctx.sector ? ISIC_SECTIONS[ctx.sector] : undefined;
    const country = ctx.country?.trim();
    if (!sector || !country) return null;
    const key = `research-sector:${ctx.sector}:${country.toLowerCase()}:${ctx.language}`;
    const ttl = 30 * 24 * 3600;
    const cached = await cacheService.get<StoredResearch>(key, { prefix: 'ai', ttl });
    if (cached && Array.isArray(cached.sources)) return cached;
    if (!ctx.webCalls || ctx.webCalls.remaining <= 0) return null;
    ctx.webCalls.remaining -= 1;
    const briefs = [
      `Market size and growth of the sector "${sector}" in ${country}`,
      `Main players, typical prices and margins of the sector "${sector}" in ${country}`,
      `Customers: purchasing power, payment habits and demand drivers for the sector "${sector}" in ${country}`,
      `Regulation, taxes and start-up costs for a small business in the sector "${sector}" in ${country}`,
    ];
    const messages: AIChatMessage[] = [
      {
        role: 'system',
        content:
          'You are a rigorous research analyst. Use web search to find FACTUAL and RECENT data. Never state a figure that ' +
          'does not come from the search results; cite each figure with its year and geographic scope. ' +
          `Write in ${ctx.language}.`,
      },
      {
        role: 'user',
        content: `DATA TO FIND:\n${briefs.map((b, i) => `${i + 1}. ${b}`).join('\n')}\n\nWhen a data point cannot be found, write 'Data not found'.`,
      },
    ];
    try {
      const grounded = await this.promptService.runGroundedResearch(
        { ...RESEARCH_CONFIG, userId: ctx.userId, language: ctx.language },
        messages
      );
      const sources: ResearchSource[] = [];
      const ids = new Map<number, string>();
      for (const src of grounded.sources) {
        const existing = sources.find((s) => s.url === src.url);
        const id = existing?.id ?? `s${sources.length + 1}`;
        if (!existing) sources.push({ id, title: src.title, url: src.url, domain: src.domain, retrievedAt: new Date().toISOString() });
        ids.set(src.index, id);
      }
      const findings: ResearchFinding[] = grounded.supports
        .map((support) => ({ claim: support.text, sourceIds: support.sourceIndexes.map((i) => ids.get(i)).filter((v): v is string => !!v) }))
        .filter((finding) => finding.sourceIds.length > 0);
      const narrative = grounded.text.trim();
      const payload: StoredResearch = {
        sources,
        digest: this.buildResearchDigest(narrative ? [narrative] : [], sources),
        ...(narrative ? { narrative } : {}),
        ...(findings.length ? { findings } : {}),
        briefs,
        collectedAt: new Date().toISOString(),
      };
      await cacheService.set(key, payload, { prefix: 'ai', ttl });
      return payload;
    } catch (error) {
      logger.warn(`Recherche sectorielle impossible : ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  /**
   * Un unique appel grounded pour toute la section: tous les axes sont fusionnés
   * en une seule mission. Le plugin web exécute plusieurs recherches internes, ce
   * qui divise par 2–3 le nombre d'appels (donc latence + coût) à couverture égale.
   */
  private async runGrounded(
    runId: string,
    agentId: string,
    sectionName: string,
    briefs: string[],
    ctx: ResearchTeamContext,
    emit: ResearchEmit
  ): Promise<BriefResult> {
    const mission = briefs.map((b, i) => `${i + 1}. ${b}`).join('\n');

    const messages: AIChatMessage[] = [
      {
        role: 'system',
        content:
          'You are a rigorous research analyst. You use web search to find FACTUAL and RECENT data. ' +
          'Absolute rule: never state a figure, statistic, market share, market size, rate or amount that does NOT come from the search results. ' +
          'When a data point cannot be found, say so explicitly rather than estimating it. Always cite figures with their year and their geographic scope. ' +
          'Write your synthesis in the language of the project context.',
      },
      {
        role: 'user',
        content:
          `PROJECT CONTEXT:\n${ctx.projectContext}\n\n` +
          `DATA TO FIND (run as many web searches as needed to cover every point):\n${mission}\n\n` +
          'Provide a factual, concise synthesis covering EVERY point (figures with their year and geographic scope). ' +
          "Invent nothing. When a data point cannot be found, write 'Data not found'.",
      },
    ];

    const grounded = await this.promptService.runGroundedResearch(
      { ...RESEARCH_CONFIG, userId: ctx.userId, language: ctx.language },
      messages
    );

    for (const query of grounded.queries) {
      await this.emitAgent(emit, runId, 'researcher', agentId, sectionName, {
        kind: 'search_query',
        query,
      });
    }

    return {
      brief: sectionName,
      queries: grounded.queries,
      sources: grounded.sources,
      supports: grounded.supports,
      narrative: grounded.text,
    };
  }

  /** Clé de cache stable pour la recherche d'une section. */
  /**
   * Clé du cache des recherches.
   *
   * ── CE QUI DOIT LA FAIRE CHANGER, ET CE QUI NE DOIT PAS ────────────────────
   *
   * Elle reposait sur `ctx.projectContext` — un bloc de texte libre incluant
   * `JSON.stringify(additionalInfos)`. Deux relevés du même projet observés en
   * cache portaient des empreintes DIFFÉRENTES : la clé bougeait sans que les
   * faits à chercher aient bougé, et chaque régénération relançait donc la
   * partie la plus lente du livrable. Un blob de texte est une mauvaise
   * identité : il change pour des raisons de sérialisation, pas de contenu.
   *
   * La clé porte désormais l'identité STABLE du projet, la langue, la section
   * et les axes de recherche normalisés. Les axes contiennent déjà un extrait de
   * la description : modifier le projet les modifie, ce qui relance la collecte
   * — exactement quand il le faut, et seulement alors.
   *
   * Les axes sont normalisés (espaces réduits, casse ignorée) pour qu'une
   * différence de mise en forme ne se prenne pas pour une différence de sens.
   */
  private researchCacheKey(
    ctx: ResearchTeamContext,
    sectionName: string,
    briefs: string[]
  ): string {
    const identity = ctx.projectId ?? ctx.projectContext.slice(0, 200);
    const normalized = briefs
      .map((brief) => brief.replace(/\s+/g, ' ').trim().toLowerCase())
      .join('||');
    const hash = crypto
      .createHash('sha256')
      .update(`${identity}|${ctx.language}|${sectionName}|${normalized}`)
      .digest('hex')
      .slice(0, 20);
    return cacheService.generateAIKey('research', ctx.userId, sectionName.replace(/\s+/g, '-'), hash);
  }

  // -------------------------------------------------------------------------
  // Agent rédacteur
  // -------------------------------------------------------------------------

  private async write(
    runId: string,
    section: DeliverableSection,
    ctx: ResearchTeamContext,
    sources: ResearchSource[],
    researchDigest: string,
    emit: ResearchEmit
  ): Promise<string> {
    const agentId = `writer:${section.name}`;
    await this.emitAgent(emit, runId, 'writer', agentId, section.name, {
      kind: 'agent_status',
      status: 'writing',
      message: `Rédaction de « ${section.name} » à partir des faits sourcés`,
    });

    const sourceList = this.renderSourceList(sources);
    const groundingRules = section.needsResearch
      ? 'DATA AND CITATION RULES (STRICT):\n' +
        '- Every figure, statistic, market size or share, rate or amount MUST carry an inline citation marker of the form [sN], pointing at the numbered source list below. Write it in the text itself: "2,3 Md FCFA [s0]".\n' +
        '- A "chart" block may carry ONLY real numbers taken from the research synthesis or the supplied financial data. When no sourced series exists, use a "table", a "metrics" row or prose instead — never an invented chart.\n' +
        '- Use ONLY the facts present in the research synthesis. When a data point is missing, say so explicitly rather than estimating.\n' +
        '- Never invent a source identifier: use only the [sN] listed.\n' +
        '- Do NOT emit a "sources" block: the reference list is attached from the real URLs, which you do not have.'
      : 'This section is qualitative (no web research): do not invent market statistics or external figures. A "chart" block may only plot elements internal to the plan (milestones, objective breakdown), never invented market figures.';

    const sharedBlock = this.buildSharedContext(ctx);

    const messages: AIChatMessage[] = [
      {
        role: 'system',
        content:
          'You write one section of an investor-grade business plan, from verified facts. ' +
          'You write in the requested language, in a professional and concrete style.\n\n' +
          groundingRules,
      },
      {
        role: 'user',
        content:
          sharedBlock +
          `\nSECTION À RÉDIGER : ${section.name}\n\n` +
          `INSTRUCTIONS DE CONTENU ET DE MISE EN PAGE (À SUIVRE STRICTEMENT) :\n${section.instructions}\n` +
          (section.needsResearch
            ? // La liste des sources figure déjà à la fin de la synthèse (`buildResearchDigest`) : une seule fois (RS4).
              `\n--- SYNTHÈSE DE RECHERCHE (faits réels collectés — SEULE source de chiffres autorisée ; les ids [sN] des sources sont listés à la fin) ---\n${researchDigest}\n` +
              (researchDigest.includes('[s') ? '' : `\n--- SOURCES DISPONIBLES (utilise ces ids pour les citations [sN]) ---\n${sourceList}\n`)
            : '') +
          `\n${volumeDirective('7 to 9')}\n\n${contentContract({ deliverable: 'business-plan' })}`,
      },
    ];

    // Streaming: l'aperçu du texte s'affiche pendant la rédaction (latence
    // perçue). Émission throttlée (~300 ms) de la fin du texte en cours.
    let lastEmitAt = 0;
    const onDelta = (text: string): void => {
      const now = Date.now();
      if (now - lastEmitAt < 300) return;
      lastEmitAt = now;
      void this.safeEmit(emit, {
        type: 'writer_delta',
        section: section.name,
        preview: text.slice(-240),
        timestamp: new Date().toISOString(),
      });
    };

    const content = this.promptService.getCleanAIText(
      await this.promptService.runPromptStream(
        {
          ...WRITER_CONFIG,
          userId: ctx.userId,
          language: ctx.language,
          // La section est un OBJET JSON (contrat du catalogue, `jsonMode` de
          // WRITER_CONFIG), même en flux. Le budget reste large : une section
          // qui se coupe en plein milieu ne se rattrape pas.
          llmOptions: WRITER_CONFIG.llmOptions,
        },
        messages,
        onDelta
      )
    );

    // Une section sous gabarit DOIT repartir en contenu structuré. Quand elle
    // ne l'est pas, on redemande — une fois, et sans streaming, le temps que le
    // mode JSON s'applique de bout en bout. C'est la réparation la moins
    // destructrice : elle conserve les citations, les tableaux et les séries de
    // graphique que la récupération HTML, elle, ne saurait pas reconstituer.
    const finalContent = await this.ensureStructured(content, section, ctx, agentId, runId, emit);

    await this.emitAgent(emit, runId, 'writer', agentId, section.name, {
      kind: 'section_drafted',
      section: section.name,
      wordCount: this.countWords(finalContent),
      sourceCount: sources.length,
    });

    return finalContent;
  }

  /**
   * Redemande le contenu structuré quand la première sortie n'en est pas.
   *
   * Renvoie la sortie d'origine si la reprise échoue : la récupération HTML du
   * rendu prendra alors le relais. Aucune de ces deux étapes ne peut faire
   * perdre la section — c'est tout leur objet.
   */
  private async ensureStructured(
    content: string,
    section: DeliverableSection,
    ctx: ResearchTeamContext,
    agentId: string,
    runId: string,
    emit: ResearchEmit
  ): Promise<string> {
    if (sectionFromModel(parseLlmJson(content), { id: 'section', fallbackTitle: section.name }).section) return content;

    logger.warn(
      `ResearchTeam « ${section.name} » : première sortie non structurée — reprise en mode JSON.`
    );
    await this.emitAgent(emit, runId, 'writer', agentId, section.name, {
      kind: 'agent_status',
      status: 'writing',
      message: `Reprise de « ${section.name} » au format attendu`,
    });

    try {
      const repaired = this.promptService.getCleanAIText(
        await this.promptService.runPrompt(
          {
            ...WRITER_CONFIG,
            userId: ctx.userId,
            language: ctx.language,
            llmOptions: { ...WRITER_CONFIG.llmOptions, temperature: 0.2 },
          },
          [
            {
              role: 'system',
              content:
                'You convert an already-written business plan section into the required JSON object. ' +
                'You keep EVERY fact, figure and [sN] citation marker exactly as written — this is a ' +
                'reformatting task, not a rewriting one. You never add a fact that is not in the input.',
            },
            {
              role: 'user',
              content:
                `SECTION ALREADY WRITTEN (to convert, not to rewrite):\n${content}\n\n` +
                contentContract({ deliverable: 'business-plan' }),
            },
          ]
        )
      );
      if (sectionFromModel(parseLlmJson(repaired), { id: 'section', fallbackTitle: section.name }).section) {
        logger.info(`ResearchTeam « ${section.name} » : reprise réussie, section structurée.`);
        return repaired;
      }
      logger.warn(
        `ResearchTeam « ${section.name} » : reprise infructueuse — récupération du texte au rendu.`
      );
    } catch (err: any) {
      logger.warn(`ResearchTeam « ${section.name} » : reprise en erreur (${err.message}).`);
    }
    return content;
  }

  // -------------------------------------------------------------------------
  // Agent vérificateur
  // -------------------------------------------------------------------------

  private async verify(
    runId: string,
    section: DeliverableSection,
    ctx: ResearchTeamContext,
    draft: string,
    sources: ResearchSource[],
    emit: ResearchEmit
  ): Promise<VerificationVerdict> {
    const agentId = `verifier:${section.name}`;
    await this.emitAgent(emit, runId, 'verifier', agentId, section.name, {
      kind: 'agent_status',
      status: 'verifying',
      message: `Contrôle des sources de « ${section.name} »`,
    });

    // Section qualitative sans recherche: on ne bloque pas, verdict neutre.
    if (!section.needsResearch) {
      const verdict: VerificationVerdict = {
        passed: true,
        citedClaims: 0,
        uncitedClaims: 0,
        issues: [],
      };
      await this.emitAgent(emit, runId, 'verifier', agentId, section.name, {
        kind: 'verification',
        section: section.name,
        verdict,
      });
      return verdict;
    }

    // Optimisation tokens: on ne soumet au vérificateur que les phrases
    // contenant des chiffres (les seules à devoir porter une citation). Si la
    // section n'avance aucun chiffre, rien à vérifier → aucun appel LLM.
    // IMPORTANT: le draft est du HTML → on ne vérifie que le TEXTE VISIBLE
    // (les classes Tailwind `w-[210mm]`, couleurs `#2563eb` et scripts Chart.js
    // regorgent de nombres qui ne sont PAS des données à sourcer).
    // Le brouillon est désormais du CONTENU structuré, pas du HTML : le texte
    // visible s'en extrait par les valeurs de chaînes, sans passer par un
    // dépouillement de balises.
    const numeric = this.extractNumericSentences(visibleTextOf(draft));
    if (!numeric) {
      const verdict: VerificationVerdict = {
        passed: true,
        citedClaims: 0,
        uncitedClaims: 0,
        issues: [],
      };
      await this.emitAgent(emit, runId, 'verifier', agentId, section.name, {
        kind: 'verification',
        section: section.name,
        verdict,
      });
      return verdict;
    }

    // La règle est lexicale : une expression régulière suffit (0 jeton, 0 ms — diagnostic RS2).
    const verdict: VerificationVerdict = checkCitations(numeric, sources.map((src) => src.id));

    await this.emitAgent(emit, runId, 'verifier', agentId, section.name, {
      kind: 'verification',
      section: section.name,
      verdict,
    });
    return verdict;
  }

  /**
   * Retire par le code les phrases chiffrées sans citation valide (diagnostic RS1). Le contenu reste un objet JSON :
   * tableaux, chiffres du plan et séries de graphiques sont gardés tels quels.
   */
  private removeUncited(section: DeliverableSection, ctx: ResearchTeamContext, draft: string, sources: ResearchSource[]): string {
    const parsed = parseLlmJson(draft);
    if (!parsed || typeof parsed !== 'object') return draft;
    const { content, removed } = stripUncited(JSON.stringify(parsed), sources.map((src) => src.id), ctx.language);
    if (removed.length) logger.info(`ResearchTeam « ${section.name} » : ${removed.length} phrase(s) chiffrée(s) non sourcée(s) retirée(s).`);
    return removed.length ? content : draft;
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private deriveBriefs(section: DeliverableSection, ctx: ResearchTeamContext): string[] {
    // Briefs génériques dérivés du nom de section + contexte. Volontairement
    // simples et déterministes (pas d'appel LLM supplémentaire).
    const base = section.name;
    return [
      `Données de marché récentes et chiffrées liées à « ${base} » pour ce projet: ${ctx.projectContext.slice(0, 300)}`,
      `Statistiques sectorielles, tendances et benchmarks concurrentiels pertinents pour « ${base} »`,
    ];
  }

  private buildResearchDigest(narratives: string[], sources: ResearchSource[]): string {
    if (narratives.length === 0) {
      return 'No sourced data could be collected. Write the section without stating unverifiable figures.';
    }
    // Borne le digest transmis au rédacteur (économie de tokens en entrée).
    const joined = narratives.join('\n\n');
    const body =
      joined.length > MAX_DIGEST_CHARS ? `${joined.slice(0, MAX_DIGEST_CHARS)}\n…` : joined;
    return body + '\n\n' + this.renderSourceList(sources);
  }

  /** Extrait les phrases contenant au moins un chiffre (borné), pour la vérif. */
  private extractNumericSentences(text: string): string {
    return text
      .split(/(?<=[.!?\n])\s+/)
      .filter((s) => /\d/.test(s))
      .join('\n')
      .slice(0, 6000);
  }

  private renderSourceList(sources: ResearchSource[]): string {
    if (sources.length === 0) return '(aucune source disponible)';
    return sources
      .map((s) => `[${s.id}] ${s.title}${s.domain ? ` (${s.domain})` : ''} — ${s.url}`)
      .join('\n');
  }

  /**
   * Finalise le HTML d'une section :
   *  1. convertit les marqueurs de citation `[sN]` en exposants HTML discrets
   *     (les ids inconnus sont retirés) — au format inline non capté par le
   *     sanitizer PDF (qui supprimerait les `[sN]` bruts et un bloc markdown) ;
   *  2. ajoute un bloc « Sources » déterministe (généré côté serveur à partir de
   *     `sources`, donc TOUJOURS présent dans le document et jamais halluciné).
   */
  private async buildResourcesSection(
    sectionName: string,
    grouped: Array<{ section: string; sources: ResearchSource[] }>,
    ctx: ResearchTeamContext,
    index: number
  ): Promise<ResearchedSection> {
    const total = grouped.reduce((sum, group) => sum + group.sources.length, 0);
    const french = (ctx.language ?? 'French').toLowerCase().startsWith('fr');
    const section = systemSection({
      id: 'resources',
      role: 'appendix',
      title: sectionName,
      lede: french
        ? `${total} source${total > 1 ? 's' : ''} consultée${total > 1 ? 's' : ''} et vérifiée${total > 1 ? 's' : ''}. Les numéros renvoient aux appels de note de chaque section.`
        : `${total} source${total > 1 ? 's' : ''} consulted and verified. Numbers match the note markers in each section.`,
      blocks: grouped.map((group) => ({
        kind: 'sources',
        label: group.section,
        items: group.sources.map((source, position) => ({
          // Le numéro CITÉ dans la section, pour que l'exposant se retrouve.
          index: Number.parseInt(source.id.replace(/^s/i, ''), 10) || position + 1,
          title: source.title,
          url: source.url,
          // ⚠️ Jamais l'hôte de l'URL : certains moteurs renvoient un redirecteur
          // que personne ne reconnaît et qui ne dit rien de l'éditeur.
          ...(source.domain ? { domain: source.domain } : {}),
          ...(this.describeSource(source, group.section) ? { description: this.describeSource(source, group.section) } : {}),
        })),
      })),
    });
    if (!section) throw new Error(`page « ${sectionName} » : aucune référence exploitable`);
    const data = ctx.renderPage ? await ctx.renderPage(sectionName, section, index) : this.sectionText(section);

    logger.info(
      `ResearchTeam : page « ${sectionName} » construite (${total} source(s), ${grouped.length} section(s), aucun appel de modèle).`
    );

    return {
      name: sectionName,
      data,
      summary: `${sectionName} — ${total} source(s)`,
      sources: grouped.flatMap((group) => group.sources),
    };
  }

  /** Une phrase disant ce que la source apporte. Jamais inventée. */
  private describeSource(source: ResearchSource, sectionName: string): string | undefined {
    const snippet = source.snippet?.replace(/\s+/g, ' ').trim();
    if (snippet && snippet.length > 20) {
      return snippet.length > 180 ? `${snippet.slice(0, 177)}…` : snippet;
    }
    return `Consultée pour la section « ${sectionName} ».`;
  }

  /**
   * Rend la section AU FORMAT DU DOCUMENT : le rédacteur produit du CONTENU structuré, comme partout
   * ailleurs, et le moteur graphique fabrique la page — même grille, même palette, même typographie que
   * les autres sections ; seuls s'y ajoutent les appels de note. Une sortie mal formatée ne coûte pas la
   * section : un JSON abîmé est réparé, une page HTML rendue par erreur voit son texte récupéré. La page
   * n'est abandonnée que s'il n'y a rien à écrire dessus — jamais publiée en JSON brut.
   *
   * Les sources ne sont plus en pied de section : elles sont rassemblées sur la page « Ressources » en
   * fin de document (`buildResourcesSection`), numérotées comme dans le texte.
   */
  private async finalizeResearchedSection(content: string, ctx: ResearchTeamContext, spec: DeliverableSection, index: number): Promise<string> {
    const sectionName = spec.name;
    const read = sectionFromModel(parseLlmJson(content) ?? content, {
      id: 'section',
      fallbackTitle: sectionName,
      // Les chiffres du module Finance sont posés par le code, en tête ; l'intention appelle l'image de la page.
      ...(spec.prependBlocks?.length ? { prepend: spec.prependBlocks } : {}),
      ...(spec.image ? { intent: { visualStrategy: 'illustration' as const } } : {}),
    });
    // Le sujet de l'image vient du code (décrit pour ce projet) quand le rédacteur n'en a pas donné.
    if (read.section && spec.image && read.section.intent && !read.section.intent.image) read.section.intent = { ...read.section.intent, image: spec.image };
    if (!read.section) {
      const head = content.slice(0, 160).replace(/\s+/g, ' ');
      logger.error(`ResearchTeam « ${sectionName} » : sortie vide de tout contenu exploitable, même après récupération. Début : ${head}`);
      throw new Error(`section de recherche « ${sectionName} » : contenu structuré illisible`);
    }
    if (read.salvaged) {
      logger.warn(`ResearchTeam « ${sectionName} » : le rédacteur a renvoyé du HTML au lieu du contenu structuré. Section RÉCUPÉRÉE (${read.section.blocks.length} bloc(s)) et recomposée par le moteur.`);
    }
    return ctx.renderPage ? ctx.renderPage(sectionName, read.section, index) : this.sectionText(read.section);
  }

  /** Le texte d'une section, sans mise en page (recherche de marché consommée par un autre agent). */
  private sectionText(section: SectionContent): string {
    const parts: string[] = [section.title, section.lede ?? ''];
    for (const block of section.blocks) {
      const record = block as unknown as Record<string, unknown>;
      const walk = (value: unknown): void => {
        if (typeof value === 'string') parts.push(value);
        else if (typeof value === 'number') parts.push(String(value));
        else if (Array.isArray(value)) value.forEach(walk);
        else if (value && typeof value === 'object') Object.entries(value).forEach(([key, v]) => key !== 'id' && key !== 'kind' && key !== 'origin' && walk(v));
      };
      walk(record);
    }
    return parts.filter(Boolean).join('\n');
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private countWords(text: string): number {
    return text.trim().split(/\s+/).filter(Boolean).length;
  }

  private parseJSON(raw: string): any {
    const cleaned = this.promptService
      .getCleanAIText(raw)
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          return JSON.parse(match[0]);
        } catch {
          /* ignore */
        }
      }
      return {};
    }
  }

  // -------------------------------------------------------------------------
  // Émission d'événements
  // -------------------------------------------------------------------------

  private event(
    runId: string,
    role: AgentRole,
    agentId: string,
    payload: AgentEventPayload,
    section?: string
  ): AgentEvent {
    return {
      ts: new Date().toISOString(),
      runId,
      agentId,
      role,
      section,
      ...payload,
    } as AgentEvent;
  }

  private async emitAgent(
    emit: ResearchEmit,
    runId: string,
    role: AgentRole,
    agentId: string,
    section: string | undefined,
    payload: AgentEventPayload
  ): Promise<void> {
    await this.safeEmit(emit, {
      type: 'agent_event',
      timestamp: new Date().toISOString(),
      agentEvent: this.event(runId, role, agentId, payload, section),
    });
  }

  private async safeEmit(emit: ResearchEmit, event: Parameters<ResearchEmit>[0]): Promise<void> {
    try {
      await emit(event);
    } catch (err: any) {
      logger.warn(`ResearchTeam emit failed: ${err.message}`);
    }
  }
}

export const researchTeamService = new ResearchTeamService(promptService);

/**
 * Texte visible d'une sortie de rédacteur.
 *
 * Le rédacteur produit du JSON de contenu : le texte vit dans les valeurs de
 * chaînes. On les concatène, ce qui suffit au vérificateur — qui cherche des
 * phrases chiffrées, pas une mise en page.
 *
 * Repli sur un dépouillement de balises quand la sortie n'est pas du JSON
 * (repli du rendu, ancien format en cache).
 */
function visibleTextOf(raw: string): string {
  try {
    const parsed = JSON.parse(raw.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim());
    const parts: string[] = [];
    const walk = (node: unknown): void => {
      if (typeof node === 'string') parts.push(node);
      else if (Array.isArray(node)) node.forEach(walk);
      else if (node && typeof node === 'object') Object.values(node).forEach(walk);
    };
    walk(parsed);
    return parts.join(' ');
  } catch {
    return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}
