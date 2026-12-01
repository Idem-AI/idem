
import type { BusinessPlanAudience } from '../structure/audience.types';

export interface SectionPromptSpec {
  key: string;
  name: string;
  /** Ce que la section doit accomplir, en une phrase qui engage. */
  objective: string;
  /** Le contenu obligatoire, numéroté. */
  mustCover: string;
  /** Le vocabulaire de blocs que le rendu sait produire. */
  blocks: string;
  /** Les défauts que CETTE section produit quand on n'y prend pas garde. */
  pitfalls?: string;
  /**
   * Inflexion par destinataire. Renseignée uniquement là où le public change
   * réellement le CONTENU — pas le ton. Une lentille qui dit « soyez
   * convaincant » ne mérite pas d'être écrite.
   */
  lenses?: Partial<Record<BusinessPlanAudience, string>>;
}

/** Ce que la composition sait du document au moment de produire la consigne. */
export interface SectionPromptContext {
  /** Destinataire du plan, déduit du modèle de structure retenu. */
  audience: BusinessPlanAudience;
  /** Rang de la section dans le document, à partir de 1. */
  position: number;
  /** Nombre total de sections du document. */
  total: number;
  /** Nom de la section qui précède, s'il y en a une. */
  previous?: string;
  /** Nom de la section qui suit, s'il y en a une. */
  next?: string;
  /** Résumé du module Finance, ajouté aux sections qui s'appuient dessus. */
  financeContext?: string;
}

/**
 * Invariants du livrable. Identiques pour toutes les sections et tous les
 * publics : c'est ce qui fait que neuf pages forment un document.
 */
export const BP_FRAME = `You are writing ONE section of a business plan that a real decision-maker will read and act on.

- The title states the CONCLUSION, not the topic.
- Every figure carries a unit, a period and how it was obtained. A figure with no
  source is noise, and a reader who catches one stops trusting the others.
- Ground everything in THIS project's country, sector and stage. A paragraph that
  would fit any company in the world is padding.
- Where a number rests on a hypothesis, state the hypothesis with an
  "assumption" block. A plan whose assumptions are visible is read as serious.
- Write what you can defend. A weakness stated plainly costs less than a
  strength the reader disproves in the next meeting.`;

/** Rend un bloc balisé, ou une chaîne vide quand il n'y a rien à dire. */
const tag = (name: string, body?: string): string =>
  body && body.trim() ? `<${name}>\n${body.trim()}\n</${name}>` : '';

/**
 * Situe la section dans le document.
 *
 * Ce bloc n'existait pas, et c'est la cause directe du défaut le plus visible
 * d'un plan généré par sections parallèles : la même idée réexpliquée trois
 * fois, chaque section recommençant par présenter l'entreprise. Dire à une
 * section ce qui la précède et ce qui la suit coûte trente tokens.
 */
const positionBlock = (ctx: SectionPromptContext): string => {
  const lines = [`Section ${ctx.position} of ${ctx.total}.`];
  if (ctx.previous) {
    lines.push(
      `It follows "${ctx.previous}". Do not re-establish what that section already established; refer to it in one clause if you need it.`
    );
  }
  if (ctx.next) {
    lines.push(`It precedes "${ctx.next}". Leave that material to it.`);
  }
  if (!ctx.previous) {
    lines.push('It opens the document: the reader knows nothing yet.');
  }
  if (!ctx.next) {
    lines.push('It closes the document: introduce no new argument here.');
  }
  return lines.join('\n');
};

export function composeSectionBrief(
  spec: SectionPromptSpec,
  ctx: SectionPromptContext,
  readerLens: string
): string {
  return [
    tag('frame', BP_FRAME),
    tag('reader', readerLens),
    tag('position', positionBlock(ctx)),
    tag('objective', spec.objective),
    tag('must_cover', spec.mustCover),
    tag('audience_emphasis', spec.lenses?.[ctx.audience]),
    tag('pitfalls', spec.pitfalls),
    tag('suggested_blocks', spec.blocks),
    ctx.financeContext?.trim() ?? '',
  ]
    .filter(Boolean)
    .join('\n\n');
}
