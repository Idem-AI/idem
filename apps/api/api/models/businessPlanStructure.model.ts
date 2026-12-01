
/**
 * @openapi
 * components:
 *   schemas:
 *     BusinessPlanStructure:
 *       type: object
 *       properties:
 *         templateId:
 *           type: string
 *           description: Identifiant du modèle choisi, ou "custom".
 *         sectionKeys:
 *           type: array
 *           items:
 *             type: string
 *           description: Clés de sections retenues, dans l'ordre du document.
 *         updatedAt:
 *           type: string
 *           format: date-time
 *       required:
 *         - templateId
 *         - sectionKeys
 */
export interface BusinessPlanStructure {
  /** Identifiant du modèle retenu, ou `custom` si l'utilisateur l'a composé. */
  templateId: string;
  /** Clés de sections retenues, DANS L'ORDRE de lecture du document. */
  sectionKeys: string[];
  updatedAt?: Date;
}
