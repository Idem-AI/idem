
/** Public visé par un modèle — sert au filtrage dans le sélecteur. */
export type BusinessPlanAudience = 'bank' | 'investor' | 'grant' | 'internal' | 'general';

/** Famille d'une section — sert au regroupement dans le composeur. */
export type BusinessPlanSectionCategory =
  | 'opening'
  | 'company'
  | 'market'
  | 'offer'
  | 'strategy'
  | 'operations'
  | 'finance'
  | 'impact'
  | 'closing';

export interface BusinessPlanTemplate {
  id: string;
  audience: BusinessPlanAudience;
  /** Origine de la structure (SBA, guide bancaire…), affichée telle quelle. */
  source?: string;
  /** Fourchette de pages A4 attendue, ex: "20-30". */
  estimatedPages: string;
  isDefault: boolean;
  /** Clés de sections, DANS L'ORDRE de lecture du document. */
  sectionKeys: string[];
}

export interface BusinessPlanCatalogSection {
  key: string;
  /** Nom canonique backend — c'est la clé i18n du libellé. */
  name: string;
  category: BusinessPlanSectionCategory;
  /** La section déclenche une phase de recherche web sourcée. */
  needsResearch: boolean;
  /** Section non retirable (la page de couverture). */
  required: boolean;
}

export interface BusinessPlanStructureCatalog {
  defaultTemplateId: string;
  customTemplateId: string;
  limits: { min: number; max: number };
  templates: BusinessPlanTemplate[];
  sections: BusinessPlanCatalogSection[];
}

export interface BusinessPlanStructure {
  templateId: string;
  sectionKeys: string[];
  updatedAt?: string;
}

export interface BusinessPlanStructureSelection {
  structure: BusinessPlanStructure;
  sectionNames: string[];
  /** Plan qui porte la structure — créé à la confirmation quand il est nouveau. */
  documentId: string;
}

/** Ordre d'affichage des familles dans le composeur. */
export const SECTION_CATEGORY_ORDER: BusinessPlanSectionCategory[] = [
  'opening',
  'company',
  'market',
  'offer',
  'strategy',
  'operations',
  'finance',
  'impact',
  'closing',
];
