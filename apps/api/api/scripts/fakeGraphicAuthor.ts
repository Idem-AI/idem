import { AgentCall, configureGraphicEngine } from '@idem/graphic-engine';

export const fakeAuthorCall: AgentCall = async ({ role, user }) => {
  if (role === 'graphic.director')
    return /PAGES:/.test(user)
      ? `IDEA: Calm editorial grid, figures first.\n${[...user.matchAll(/^(\d+)\. /gm)].map((m) => `PAGE ${m[1]}: title band, then the content in reading order`).join('\n')}`
      : 'LANGUAGE:\n- A brand-primary rule under every title, ink text on the ground, generous margins, logo bottom-left.';
  if (role === 'graphic.explore') return 'TRACK 1: Market stage — the stall is a stage, the trader the hero of each page.\nTRACK 2: One big number — one huge figure per page, the rest whispers.';
  const many = user.match(/(\d+) different picks/);
  if (many) return JSON.stringify({ picks: Array.from({ length: Number(many[1]) }, (_, i) => ({ pick: String.fromCharCode(65 + i) })) });
  return '{"pick":"A"}';
};

/** Branche le modèle simulé sur le moteur graphique (à appeler avant toute page). */
export function useFakeGraphicAuthor(): void {
  configureGraphicEngine({
    agentCall: () => fakeAuthorCall,
    logger: { info: () => undefined, warn: (message, meta) => (/catalog/.test(message) ? console.warn(`  ! ${message} ${JSON.stringify(meta).slice(0, 1200)}`) : undefined), error: () => undefined },
  });
}
