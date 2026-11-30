/**
 * LE POINT D'EXTENSION DE LA MISE EN PAGE.
 *
 * Le moteur prépare le contenu (textes à clés, médias, primitives), rend une page et vérifie qu'elle s'affiche. La
 * DISPOSITION de chaque page — quel HTML porte ces clés — vient d'un « compositeur » : le module `./catalog`.
 * L'édition communautaire en fournit un, simple et lisible ; une édition hébergée peut en fournir un autre, avec la
 * même interface. Le moteur ne sait rien de la façon dont un compositeur décide.
 */
import type { CreativityLevel, Issue } from './contracts/common';
import type { SectionContent } from './contracts/content-model';
import type { SectionSpec } from './contracts/design-spec';
import type { DesignTokens } from './design-system/tokens';
import type { FormatDef } from './design-system/formats';
import type { AgentCall, FingerprintScope } from './host';
import type { TraceRecorder } from './observability/traces';
import type { ContentMap } from './runtime/content-map';
import type { QualityFrame } from './runtime/check';
import type { DocumentContext, DocumentPlan } from './author/prompts';
import type { PageMetrics, VariantScore } from '@idem/design-tools';
import type { DocumentOptions } from './engine';

/** Une page rendue par le moteur. */
export interface Rendered {
  template: string;
  html: string;
  head: string;
  png?: Buffer;
  width?: number;
  height?: number;
  issues: Issue[];
  /** Les mesures de la page (quand plusieurs variantes sont départagées). */
  metrics?: PageMetrics;
  /** Les variantes écartées (la meilleure étant celle-ci), avec leur score. */
  alternatives?: Array<{ page: Rendered; score: number }>;
  score?: number;
}

/** Le résultat d'un rendu : la page, ou la raison de l'échec (et une page presque bonne, gardée en repli). */
export type RenderAttempt =
  | { ok: true; page: Rendered; zoneFits?: Record<string, number> }
  | { ok: false; error: string; template: string; partial?: Rendered; zoneFits?: Record<string, number> };

/** La disposition retenue pour une page : opaque pour le moteur, gardée avec la page pour la rejouer ou la retoucher. */
export type LayoutChoice = Record<string, unknown>;

/** Ce qu'une disposition demande à l'image de la page (cadre, sujet, orientation, taille). */
export interface ImageNeeds {
  shape: 'rect' | 'circle' | 'arch' | 'blob' | 'torn' | 'window' | 'polaroid';
  subject: 'person' | 'object' | 'scene' | 'texture' | 'any';
  framing: 'centered' | 'thirds' | 'wide';
  cutout?: boolean;
  calm?: boolean;
  /** Largeur / hauteur de la zone de l'image. */
  aspect: number;
  /** Taille de la zone sur la toile, en pixels. */
  width: number;
  height: number;
  orientation: 'portrait' | 'landscape' | 'square';
  /** La zone touche le bord de la toile (photo à fond perdu). */
  bleed: boolean;
  component?: string;
}
export type ImageNeedsSpec = Pick<ImageNeeds, 'shape' | 'subject' | 'framing' | 'cutout' | 'calm'>;

/** Ce que la planification d'une page rend : la disposition retenue et ce qu'elle demande à son image. */
export interface PagePlan {
  config: LayoutChoice;
  /** `null` : la disposition ne pose aucune image. */
  image: ImageNeeds | null;
  /** Les directions artistiques que sert la disposition, pour l'hôte. */
  directions?: string[];
}

/** Ce que le moteur prête au compositeur : le document, ses agents, et ses outils de rendu et de mesure. */
export interface ComposerHost {
  readonly options: DocumentOptions;
  readonly tokens: DesignTokens;
  readonly level: CreativityLevel;
  /** Les portées de mémoire du document (la principale d'abord). */
  readonly scopes: FingerprintScope[];
  agent(): AgentCall | undefined;
  language(recorder: TraceRecorder): Promise<string | undefined>;
  plan(recorder: TraceRecorder, language: string | undefined): Promise<DocumentPlan | undefined>;
  /** La ligne du plan pour cette page (ou l'idée d'un visuel). */
  planLine(sectionId: string, index: number): string | undefined;
  context(format?: FormatDef): DocumentContext;
  /** Une ligne sur la marque (nom, style, mots, rapport à l'image). */
  brandLine(): string;
  /** Vrai pour un document en flux composé en pages A4 par le moteur. */
  pagedFlow(format: FormatDef): boolean;
  render(raw: string, map: ContentMap, sectionId: string, recorder: TraceRecorder, quality?: QualityFrame, format?: FormatDef, measure?: boolean, autoFit?: boolean, partial?: boolean): Promise<RenderAttempt>;
  renderPaged(template: string, map: ContentMap, sectionId: string, recorder: TraceRecorder, quality: QualityFrame | undefined, format: FormatDef): Promise<RenderAttempt>;
  /** Le score mesuré d'une page rendue (et son empreinte d'image). */
  evaluate(page: Rendered): Promise<{ score: VariantScore; vector?: Float32Array }>;
  /** Garde l'empreinte de la page retenue (les prochains documents feront autrement). */
  keepRenderVector(vector: Float32Array): void;
}

export interface ComposeRequest {
  section: SectionContent;
  map: ContentMap;
  recorder: TraceRecorder;
  index: number;
  total: number;
  format: FormatDef;
  quality: QualityFrame;
  /** Une retouche écrite (« le titre plus grand ») de la page actuelle. */
  revise?: { spec?: SectionSpec; instruction: string };
  /** Planifier seulement (disposition et besoins d'image), sans rendre. */
  planOnly?: boolean;
}

export type ComposeOutcome = { page: Rendered; config: LayoutChoice; version: string; summary: string } | { plan: PagePlan } | null;

/** Le compositeur d'UN document (ouvert par le moteur à la création du document). */
export interface PageComposer {
  compose(request: ComposeRequest): Promise<ComposeOutcome>;
  /** Une empreinte stable de la disposition (provenance du rendu). */
  fingerprint(config: LayoutChoice): string;
  /** Les identifiants de ce qui compose la disposition (trace). */
  parts(config: LayoutChoice): string[];
  /** Ce que le compositeur veut garder dans la mémoire du document, une fois celui-ci livré. */
  remember(): Promise<string[]>;
}

/** Ouvre le compositeur d'un document. `memory` : les marques relues dans chaque portée (la principale d'abord). */
export type OpenComposer = (host: ComposerHost, memory: string[][]) => Promise<PageComposer>;

/** L'état et l'entretien du compositeur, pour l'hôte (page d'état, rafraîchissement). */
export interface ComposerAdmin {
  status(): Promise<Record<string, unknown>>;
  refresh(): Promise<Record<string, unknown>>;
}
