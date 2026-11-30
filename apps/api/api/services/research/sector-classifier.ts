/**
 * Secteur d'activité d'un projet, au sens des sections de la CITI rév. 4 (ISIC Rev. 4, Nations unies).
 *
 * Sert de clé STABLE pour réutiliser une recherche web entre projets du même secteur et du même pays : deux
 * restaurants de Douala n'ont pas besoin de payer deux fois les mêmes chiffres de marché. Le secteur est lu par
 * un agent (rôle mécanique), jamais déduit de mots-clés, puis gardé en cache par projet.
 */
import logger from '../../config/logger';
import { LLMProvider, ROLE_MODELS } from '../../config/ai.config';
import { cacheService } from '../cache.service';
import { parseLlmJson } from '../../utils/llm-json.util';
import type { PromptService } from '../prompt.service';

/** Sections de la CITI rév. 4. */
export const ISIC_SECTIONS: Record<string, string> = {
  A: 'Agriculture, sylviculture et pêche',
  B: 'Activités extractives',
  C: 'Activités de fabrication',
  D: "Production et distribution d'électricité et de gaz",
  E: "Distribution d'eau, assainissement, gestion des déchets",
  F: 'Construction',
  G: 'Commerce de gros et de détail, réparation de véhicules',
  H: 'Transport et entreposage',
  I: 'Hébergement et restauration',
  J: 'Information et communication',
  K: "Activités financières et d'assurance",
  L: 'Activités immobilières',
  M: 'Activités professionnelles, scientifiques et techniques',
  N: 'Activités de services administratifs et de soutien',
  O: 'Administration publique et défense',
  P: 'Enseignement',
  Q: 'Santé humaine et action sociale',
  R: 'Arts, spectacles et activités récréatives',
  S: 'Autres activités de services',
  T: 'Activités des ménages en tant qu’employeurs',
  U: 'Activités des organisations extraterritoriales',
};

const TTL_SECONDS = 30 * 24 * 3600;

/** La section CITI du projet, ou `null` si l'agent n'a pas pu trancher. */
export async function classifySector(
  promptService: PromptService,
  input: { projectId?: string; projectContext: string; userId: string }
): Promise<string | null> {
  const key = cacheService.generateAIKey('sector', input.userId, input.projectId ?? input.projectContext.slice(0, 120));
  const cached = await cacheService.get<{ section: string | null }>(key, { prefix: 'ai', ttl: TTL_SECONDS });
  if (cached) return cached.section;

  const list = Object.entries(ISIC_SECTIONS)
    .map(([letter, label]) => `${letter}: ${label}`)
    .join('\n');
  let section: string | null = null;
  try {
    const raw = await promptService.runPrompt(
      {
        provider: LLMProvider.OPENROUTER,
        modelName: ROLE_MODELS.mechanical,
        promptType: 'sector_classification',
        userId: input.userId,
        llmOptions: { temperature: 0, maxOutputTokens: 60, jsonMode: true },
      },
      [
        {
          role: 'system',
          content:
            'Classify the main activity of the business described below into ONE section of ISIC Rev. 4. ' +
            'Answer with JSON only: {"section": "<letter>"}. If the activity cannot be determined, answer {"section": null}.',
        },
        { role: 'user', content: `${input.projectContext.slice(0, 4000)}\n\nISIC Rev. 4 sections:\n${list}` },
      ]
    );
    const parsed = parseLlmJson(raw) as { section?: unknown } | null;
    const letter = typeof parsed?.section === 'string' ? parsed.section.trim().toUpperCase() : '';
    section = letter in ISIC_SECTIONS ? letter : null;
  } catch (error) {
    logger.warn(`Classification sectorielle impossible : ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
  await cacheService.set(key, { section }, { prefix: 'ai', ttl: TTL_SECONDS });
  return section;
}
