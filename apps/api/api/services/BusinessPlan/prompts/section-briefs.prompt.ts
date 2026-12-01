
import { composeBrief, NEUTRAL_CONTEXT, SECTION_PROMPT_SPECS } from './section-prompt.registry';

export const BP_SECTION_BRIEFS: Record<string, string> = Object.fromEntries(
  SECTION_PROMPT_SPECS.map((spec) => [spec.name, composeBrief(spec.key, NEUTRAL_CONTEXT)!])
);
