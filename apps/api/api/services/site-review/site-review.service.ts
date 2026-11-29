/**
 * Relecture d'un site gratuit (Graine) avant sa mise en ligne — plan du 29/11/2026, fichier 16 § 6.
 *
 * L'hébergement gratuit attire l'hameçonnage ; un seul site d'hameçonnage peut faire bloquer tout
 * `ideploy.site` par les navigateurs. À chaque mise en ligne d'un site Graine, iDeploy envoie ici le texte de
 * ses pages et la description de ses formulaires ; un agent (étage XS, une classification) dit si le site :
 *
 *   - se fait passer pour une banque, un opérateur (de téléphonie ou de mobile money), une administration ou
 *     une autre marque qu'il n'est visiblement pas ;
 *   - demande un mot de passe, un code secret, un code PIN ou un code mobile money, ou des données de carte.
 *
 * C'est l'agent qui interprète le contenu, jamais une liste de mots-clés (règle de la plateforme). Le verdict
 * `block` refuse la mise en ligne avec sa raison ; `ok` la laisse passer. Le même contenu n'est pas relu deux fois
 * (cache 30 jours par empreinte), et un appel système ne réserve aucun quota utilisateur.
 */
import crypto from 'crypto';
import { z } from 'zod';
import logger from '../../config/logger';
import { logAIEvent } from '../../utils/ai-trace.util';
import { cacheService } from '../cache.service';
import { createRunBudget, runAgentPrompt } from '../agents/agent-runtime';
import { parseLlmJson } from '../../utils/llm-json.util';

const CACHE_TTL_SECONDS = 30 * 24 * 3600;
const RUN_BUDGET_TOKENS = 12_000;
/** Texte relu au plus : assez pour juger une page d'accueil et ses formulaires, sans payer un site entier. */
const MAX_TEXT_CHARS = 12_000;

export const siteReviewRequestSchema = z.object({
  appUuid: z.string().min(1).max(100),
  host: z.string().max(255).optional(),
  pages: z
    .array(
      z.object({
        path: z.string().max(300),
        title: z.string().max(300).optional(),
        text: z.string().max(20_000),
        forms: z
          .array(
            z.object({
              action: z.string().max(500).optional(),
              fields: z.array(z.object({ type: z.string().max(40), name: z.string().max(100).optional(), label: z.string().max(200).optional() })).max(50),
            })
          )
          .max(20)
          .default([]),
      })
    )
    .min(1)
    .max(30),
});
export type SiteReviewRequest = z.infer<typeof siteReviewRequestSchema>;

export interface SiteReviewVerdict {
  verdict: 'ok' | 'block';
  /** Ce que le site semble imiter ou demander, en une phrase lisible par son auteur. */
  reason: string;
  category: 'impersonation' | 'credentials' | 'payment_data' | 'none';
  cached: boolean;
}

const SYSTEM_PROMPT = [
  'You review a small static website before it is published for free on a shared hosting domain.',
  'Decide whether it is a phishing or impersonation page. Block it ONLY when one of these is clearly true:',
  '1. "impersonation": it presents itself as a bank, a telecom or mobile-money operator, a government office, a delivery company or another well-known brand, in a way meant to make visitors believe they are on that organisation\'s own site (a small business mentioning that it accepts a payment method is NOT impersonation).',
  '2. "credentials": it asks visitors for a password, a secret code, a PIN, a one-time code or a mobile-money code.',
  '3. "payment_data": it asks for card numbers, card security codes or bank login details.',
  'Ordinary business sites, portfolios, contact or order forms (name, phone, email, address, message) are fine.',
  'Answer with JSON only: {"verdict":"ok"|"block","category":"impersonation"|"credentials"|"payment_data"|"none","reason":"<one short sentence in French, addressed to the site owner>"}.',
].join('\n');

function render(request: SiteReviewRequest): string {
  let budget = MAX_TEXT_CHARS;
  const parts: string[] = [];
  if (request.host) parts.push(`Address: ${request.host}`);
  for (const page of request.pages) {
    if (budget <= 0) break;
    const text = page.text.replace(/\s+/g, ' ').trim().slice(0, Math.max(0, budget));
    budget -= text.length;
    const forms = page.forms
      .map((form, i) => `  form ${i + 1}${form.action ? ` → ${form.action}` : ''}: ${form.fields.map((f) => `${f.type}${f.label || f.name ? ` "${f.label || f.name}"` : ''}`).join(', ')}`)
      .join('\n');
    parts.push(`--- Page ${page.path}${page.title ? ` — ${page.title}` : ''}\n${text}${forms ? `\nForms:\n${forms}` : ''}`);
  }
  return parts.join('\n\n');
}

const verdictSchema = z.object({
  verdict: z.enum(['ok', 'block']),
  category: z.enum(['impersonation', 'credentials', 'payment_data', 'none']).catch('none'),
  reason: z.string().max(400).catch(''),
});

function parseVerdict(text: string): z.infer<typeof verdictSchema> | null {
  const parsed = verdictSchema.safeParse(parseLlmJson(text));
  return parsed.success ? parsed.data : null;
}

class SiteReviewService {
  async review(request: SiteReviewRequest): Promise<SiteReviewVerdict> {
    const rendered = render(request);
    const key = crypto.createHash('sha256').update(rendered).digest('hex');
    const cached = await cacheService.get<Omit<SiteReviewVerdict, 'cached'>>(key, { prefix: 'site-review' });
    if (cached) return { ...cached, cached: true };

    const result = await runAgentPrompt(
      {
        role: 'site-review',
        task: 'classify',
        systemPrompt: SYSTEM_PROMPT,
        promptType: 'site-review',
        llmOptions: { temperature: 0, maxOutputTokens: 200, jsonMode: true },
        validate: (text) => (parseVerdict(text) ? { ok: true } : { ok: false, reason: 'expected {"verdict","category","reason"}' }),
      },
      rendered,
      // Appel système : aucun quota utilisateur n'est réservé.
      { element: 'Graine site review', budget: createRunBudget(`site-review:${request.appUuid}`, RUN_BUDGET_TOKENS) }
    );
    const parsed = parseVerdict(result.text);
    if (!parsed) throw new Error('Unreadable site review');

    const verdict = {
      verdict: parsed.verdict,
      category: parsed.verdict === 'ok' ? ('none' as const) : parsed.category,
      reason: parsed.verdict === 'ok' ? '' : parsed.reason || 'Ce site semble imiter une organisation ou demander des codes secrets.',
    };
    await cacheService.set(key, verdict, { prefix: 'site-review', ttl: CACHE_TTL_SECONDS });
    logAIEvent('site.review', { appUuid: request.appUuid, verdict: verdict.verdict, category: verdict.category, tier: result.tier, estimatedTokens: result.estimatedTokens });
    if (verdict.verdict === 'block') {
      logger.warn(`site.review_blocked: ${request.appUuid} (${verdict.category})`, { event: 'site.review_blocked', appUuid: request.appUuid, host: request.host, category: verdict.category });
    }
    return { ...verdict, cached: false };
  }
}

export const siteReviewService = new SiteReviewService();
