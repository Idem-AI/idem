/**
 * LES FICHES DES DIRECTIONS ARTISTIQUES — édition communautaire : deux fiches intégrées, lisibles et complètes.
 *
 * Une édition hébergée peut remplacer ce fichier par une source plus riche (même interface : `directionsSync`,
 * `directionCatalog`, `refreshDirections`, `resetDirections`). Ajoutez une fiche en suivant le format de `./schema`.
 */
import { applyToStyleData, build, type DirectionNode, type LoadedDirections } from './schema';

const v = <T extends object>(items: T[]) => items.map((item, i) => ({ id: `v${i + 1}`, ...item }));

const EDITORIAL = {
  id: 'editorial',
  version: 1,
  kind: 'direction',
  medium: 'direction',
  doc: { title: 'Editorial', summary: 'Magazine-like pages: strong serif headlines, generous margins, thin rules.' },
  name: { fr: 'Éditorial', en: 'Editorial' },
  essence: { fr: 'La page d’un beau magazine : un titre fort, du blanc, des filets fins.', en: 'A fine magazine page: a strong headline, white space and thin rules.' },
  fitsBrands: { fr: 'Conseil, média, culture, services professionnels, marques qui racontent.', en: 'Consulting, media, culture, professional services, storytelling brands.' },
  surface: 'light',
  radius: 0,
  typeRatio: 1.5,
  selectable: true,
  tags: { mood: ['editorial', 'sober'], density: 'balanced', energy: 2 },
  neighbors: ['swiss'],
  rules: {
    layout: 'Asymmetric columns on a clear grid; one dominant headline per page; generous outer margins.',
    color: 'Mostly ink on a light ground; the brand colour used as a single accent (rules, numbers, one word).',
    typography: 'A contrasted display face for headlines, a calm text face for reading; large scale contrast.',
    devices: 'Thin horizontal rules, small caps labels, page numbers, pull quotes.',
    imagery: 'Documentary photography, natural light, honest crops.',
  },
  image: { modifier: 'documentary editorial photography, natural light, honest composition', negative: 'oversaturated, plastic, clip art, heavy filters' },
  bans: ['Neon colours on dark grounds', 'More than one accent colour per page'],
  engine: { strategies: ['monochrome-accent', 'duotone'], moods: ['weight-clash', 'staggered'], tensions: ['ruled', 'hero-space'], densities: ['balanced', 'dense'], accents: ['underline', 'border'], pairings: ['Newsreader + Public Sans', 'Instrument Serif + Work Sans'] },
  variants: {
    tagline: v([{ text: 'Les faits, bien racontés.' }, { text: 'Une idée par page.' }]),
    keywords: v([{ items: ['clair', 'posé', 'précis'] }, { items: ['narratif', 'élégant', 'sobre'] }]),
    grid: v([{ text: 'Douze colonnes, texte sur sept, marge large à gauche.', density: 'balanced' }, { text: 'Deux colonnes égales, filet entre elles.', density: 'dense' }]),
    whitespace: v([{ text: 'Grandes marges extérieures, respiration sous le titre.' }, { text: 'Blanc concentré en tête de page.' }]),
    signatureMove: v([{ text: 'Un chiffre très grand, en couleur de marque, à côté d’un texte court.' }, { text: 'Une citation en grand corps entre deux filets.' }]),
    recipes: v([{ items: [{ name: 'Ouverture', use: 'couverture', zones: 'Titre en haut sur toute la largeur, image dessous.' }] }, { items: [{ name: 'Chiffre clé', use: 'donnée', zones: 'Chiffre à gauche, explication à droite.' }] }]),
    color: v([{ distribution: '90 / 10', application: 'Encre sur fond clair, couleur de marque en accent.', contrast: 'Élevé' }, { distribution: '80 / 20', application: 'Un aplat de couleur pour les intertitres.', contrast: 'Élevé' }]),
    typography: v([{ scaleContrast: 'Fort : titres très grands, texte courant sobre.', caseAndTracking: 'Petites capitales espacées pour les surtitres.', treatment: 'Titres en romain, accents en italique.' }, { scaleContrast: 'Moyen.', caseAndTracking: 'Casse normale partout.', treatment: 'Graisse forte pour les chiffres.' }]),
    imagery: v([{ medium: 'photography', treatment: 'Couleurs naturelles.', lighting: 'Lumière du jour.', framing: 'Cadrages francs, sujet au tiers.' }, { medium: 'photography', treatment: 'Noir et blanc contrasté.', lighting: 'Lumière latérale.', framing: 'Plans serrés.' }]),
    graphicDevices: v([{ items: ['filets fins', 'numéros de page'] }, { items: ['citations encadrées de filets', 'surtitres en capitales'] }]),
  },
  dos: ['Laisser respirer le titre', 'Aligner sur la grille', 'Garder une seule couleur d’accent'],
  donts: ['Empiler les effets', 'Centrer tous les textes', 'Écrire en capitales de longs textes'],
  inspirations: [
    { title: 'Grid Systems in Graphic Design', author: 'Josef Müller-Brockmann', year: 1981, note: 'La grille comme ossature de la page.' },
    { title: 'The Elements of Typographic Style', author: 'Robert Bringhurst', year: 1992, note: 'Proportions et rythme du texte.' },
    { title: 'Designing Books', author: 'Jost Hochuli', year: 1996, note: 'La mise en page au service de la lecture.' },
    { title: 'Thinking with Type', author: 'Ellen Lupton', year: 2004, note: 'Hiérarchie et contraste typographiques.' },
    { title: 'Making and Breaking the Grid', author: 'Timothy Samara', year: 2002, note: 'Quand quitter la grille, et pourquoi.' },
  ],
};

const SWISS = {
  ...EDITORIAL,
  id: 'swiss',
  doc: { title: 'Swiss', summary: 'Grotesque type, strict grid, flat colour, information first.' },
  name: { fr: 'Suisse', en: 'Swiss' },
  essence: { fr: 'L’information d’abord : une grille stricte, une linéale, des aplats.', en: 'Information first: a strict grid, a grotesque typeface, flat colour.' },
  fitsBrands: { fr: 'Technologie, industrie, finance, institutions, marques qui veulent paraître nettes.', en: 'Technology, industry, finance, institutions, brands that want to look precise.' },
  radius: 0,
  typeRatio: 1.25,
  tags: { mood: ['sober', 'institutional'], density: 'balanced', energy: 3 },
  neighbors: ['editorial'],
  rules: {
    layout: 'A strict modular grid; flush-left text; content aligned to a few strong axes.',
    color: 'Flat brand colour fields and ink; no gradients.',
    typography: 'One grotesque family in several weights; tight headlines, clear hierarchy by size and weight.',
    devices: 'Thick rules, numbered sections, flat colour blocks.',
    imagery: 'Clean product or architecture photography, neutral backgrounds.',
  },
  image: { modifier: 'clean neutral photography, even light, simple background', negative: 'busy backgrounds, heavy vignettes, ornaments' },
  engine: { strategies: ['monochrome-accent', 'inverse'], moods: ['tight-display', 'neutral'], tensions: ['ruled', 'corner-anchor'], densities: ['balanced', 'dense'], accents: ['border', 'none'], pairings: ['Archivo + IBM Plex Sans', 'Schibsted Grotesk + Public Sans'] },
};

const RAW: unknown[] = [EDITORIAL, SWISS];
let current: LoadedDirections | null = null;

function load(): LoadedDirections {
  if (!current) {
    current = build(RAW, { version: 'community-1', source: 'snapshot' });
    applyToStyleData(current);
  }
  return current;
}

export function directionsSync(): Map<string, DirectionNode> {
  return load().nodes;
}

export async function directionCatalog(): Promise<LoadedDirections> {
  return load();
}

export async function refreshDirections(): Promise<{ version: string; source: string; directions: number; rejected: number }> {
  const d = load();
  return { version: d.version, source: d.source, directions: d.nodes.size, rejected: d.rejected.length };
}

export function resetDirections(): void {
  current = null;
}
