/**
 * LES FILMS « DÉMO DE L'APP » — les contrats.
 *
 * Un film qui présente le logiciel ou l'application mobile d'un utilisateur à partir de VRAIES captures : la caméra
 * se promène sur l'écran, un curseur clique, le texte se tape, des cartes d'étape séparent les fonctions, une carte
 * de fin pose le logo. Les cartes sont des scènes ordinaires du compositeur ; les scènes d'écran portent une `DemoSceneSpec`
 * que le compositeur pose sur une scène (cadre) et que le runtime `__demo` joue.
 *
 * Les identifiants d'un compte de démo ne figurent dans AUCUN de ces types persistés : ils restent en mémoire le temps
 * de la connexion (`DemoLogin`), résolus par l'hôte depuis une référence à usage unique.
 */

export type DemoDevice = 'desktop' | 'mobile';

/** L'application à filmer : une app construite/déployée avec IDEM, ou une adresse publique donnée par l'utilisateur. */
export interface DemoTarget {
  source: 'idem-app' | 'url';
  url: string;
  device: DemoDevice;
  /** Le nom affiché (app IDEM : son nom ; adresse : son domaine). */
  name?: string;
  /** L'utilisateur a déclaré avoir le droit de filmer cette application (obligatoire pour une adresse externe). */
  consent?: { at: string };
}

/** Le compte de démo, en clair : jamais persisté, jamais journalisé, jamais montré à un modèle. */
export interface DemoLogin {
  loginUrl?: string;
  username: string;
  password: string;
}

/** Une action filmée dans une scène d'écran. */
export type DemoActionKind = 'click' | 'type' | 'scroll' | 'show';

/** Une boîte en pixels CSS de la PAGE capturée (pas de la fenêtre). */
export interface DemoBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Une scène d'écran, telle que le runtime la joue : la capture pleine page, les actions datées (s, depuis le début de
 * la scène), la planche de saisie. Toutes les coordonnées sont en pixels CSS de la page capturée.
 */
export interface DemoSceneSpec {
  device: DemoDevice;
  /** La capture pleine page : identifiant de média du film, et sa taille CSS. */
  screen: string;
  page: { width: number; height: number };
  /** La fenêtre de l'appareil (ce que l'écran montre sans défiler). */
  viewport: { width: number; height: number };
  /** L'adresse affichée dans la barre du cadre navigateur (sans le protocole). */
  address?: string;
  actions: DemoSceneAction[];
  /** L'écran d'arrivée après le dernier clic (média du film), montré par un raccord sur le clic. */
  after?: string;
}

export interface DemoSceneAction {
  kind: DemoActionKind;
  /** Début de l'action dans la scène (s). */
  at: number;
  /** Durée du geste (déplacement du curseur, saisie, défilement). */
  duration: number;
  box?: DemoBox;
  /** Saisie : la planche des images de la zone (média du film), une case toutes les `every` lettres. */
  typing?: { sprite: string; frames: number; cols: number; cell: { w: number; h: number }; every: number; box: DemoBox };
  /** Défilement : jusqu'où descend la caméra (y CSS du haut de la fenêtre). */
  scrollTo?: number;
}

/** Une scène du scénario, écrite par l'agent (références de la carte, jamais de coordonnées). */
export interface DemoScriptScene {
  id: string;
  /** L'adresse de la page où se joue la scène (même origine que la cible). */
  page: string;
  /** Le titre de la carte d'étape qui précède la scène (court, dans la langue du film). */
  card: string;
  /** La phrase de voix off de la scène, avec sa transition (« Ensuite, pour… »). */
  line: string;
  actions: Array<{ kind: DemoActionKind; ref: number | null; label: string; text?: string }>;
}

export interface DemoScript {
  title: string;
  /** La phrase d'ouverture (voix off de la première scène, avant toute carte). */
  intro: string;
  scenes: DemoScriptScene[];
  outro: { line: string; tagline: string };
}

/** Ce que l'enregistreur rend : les médias (déjà téléversés) et la scène jouable de chaque scène du scénario. */
export interface DemoCapture {
  scenes: Array<{ id: string; spec: DemoSceneSpec; ok: boolean; reason?: string }>;
  /** Pages vues (pour le journal) et raison d'un arrêt anticipé. */
  pages: number;
  stopped?: string;
  /** La connexion a-t-elle réussi (quand un compte était donné) ? */
  login?: 'ok' | 'failed' | 'unsupported';
}

/** Les bornes d'une démo, fixées dans le code (jamais par une variable). */
export const DEMO_LIMITS = {
  scenes: 8,
  minScenes: 3,
  pages: 12,
  actions: 30,
  wallMs: 180_000,
  pageHeight: 6000,
  typeEvery: 2,
} as const;
