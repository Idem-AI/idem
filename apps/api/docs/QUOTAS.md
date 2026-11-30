# Quotas IA par fonctionnalité

> Généré par `npm run quotas:matrix` le 2026-11-29 — ne pas modifier à la main : corriger `config/generation-budgets.ts` ou `models/usage-quota.model.ts`, puis relancer.

## Comment lire ce document

Chaque génération IA a une **enveloppe** : ses étapes, le modèle de chacune, le nombre d’appels et les jetons d’entrée et de sortie, en valeur **typique** et en **plafond** (les `maxOutputTokens` configurés, le nombre maximal de sections ou de scènes, les reprises bornées). Multipliée par le tarif OpenRouter du modèle choisi pour la fonctionnalité, elle donne le coût d’une génération à chaque cran de la jauge de créativité.

- Taux de conversion : **1 $ = 577 F CFA** (`XAF_USD_RATE`).
- Valeur nette d’un franc de prix (modèle au portefeuille) : **plancher 0,85 F** (pire grille pays, bonus de recharge maximal, frais) et **référence 0,97 F** (frais seuls). Un livrable rapporte sa part du Kit plafonné (2 500 F pour 7 500 F) ; une esquisse, une aide ou la génération initiale iCode ne rapportent rien et sont bornées par les quotas.
- **R1 · jamais à perte** : coût plafond ≤ prix × valeur plancher (« marge au plafond » ≥ 0).
- **R2 · très rentable** : coût typique ≤ 25 % du prix × valeur de référence (« marge typique » ≥ 75 %).
- Unités hors jetons : résultat web $0.0040, image FLUX.2 $0.0034, image Gemini $0.077, seconde de clip $0.120, voix 0,62 $ par million de caractères.

Les **quotas** comptent les générations par groupe de fonctionnalités, par jour (UTC), semaine (ISO, lundi) et mois. Un **plafond de dépense IA** par compte complète le comptage : il arrête le pire cas (une suite de générations au coût plafond) avant qu’il ne coûte plus que ce que l’offre rapporte. Enfin chaque génération a un **budget d’exécution** : au-delà, elle est signalée (mode `log`) ou arrêtée et remboursée (mode `enforce`).

## 1. Quotas par offre — jour / semaine / mois

| Groupe | Gratuit (Découverte / Hobby) | Essentiel / Starter | Croissance / Pro | Cabinet / Studio / Scale | Bêta premium (offerte) |
|---|---|---|---|---|---|
| Aides IA | 30 / 120 / 300 | 80 / 400 / 1 200 | 150 / 800 / 2 500 | 300 / 1 500 / 5 000 | 60 / 300 / 800 |
| Retouches IA | 30 / 120 / 300 | 120 / 600 / 1 800 | 250 / 1 200 / 3 500 | 500 / 2 500 / 8 000 | 80 / 400 / 1 000 |
| Créations | 15 / 40 / 80 | 40 / 200 / 500 | 80 / 400 / 1 200 | 200 / 1 000 / 3 000 | 30 / 120 / 300 |
| Livrables complets | 5 / 10 / 20 | 8 / 25 / 60 | 15 / 50 / 120 | 40 / 150 / 400 | 4 / 12 / 25 |
| Vidéos | 2 / 4 / 8 | 4 / 12 / 25 | 8 / 25 / 60 | 20 / 60 / 150 | 2 / 6 / 12 |
| Applications générées | 3 / 10 / 25 | 20 / 100 / 300 | 40 / 200 / 600 | 100 / 500 / 1 500 | 10 / 40 / 100 |
| Modifications iCode | 40 / 150 / 400 | 200 / 900 / 2 500 | 400 / 1 800 / 5 000 | 1 000 / 4 500 / 12 000 | 120 / 500 / 1 200 |
| Simulations | 3 / 6 / 10 | 5 / 15 / 30 | 8 / 25 / 60 | 15 / 50 / 120 | 2 / 4 / 6 |

**Ce que chaque groupe recouvre**

| Groupe | Fonctionnalités comptées |
|---|---|
| Aides IA | Onboarding (questions, lecture des réponses) · Amélioration de la demande, « J’ai de la chance » · Occasions de communication · Assistant du studio de communication · Vidéo : interprétation et amélioration de la demande · Contrôle de cohérence du projet · Finance : suggestions · Analyse d’un logo importé · Simulation : pré-analyse (avant paiement) · Déploiement : assistant et configuration · iVision / iCode : projet créé depuis un site · Simulation : rapport complet ou laboratoire |
| Retouches IA | Retouche IA (révision) · Nouvelles palettes / polices · Vidéo : retouche écrite (textes, voix, musique, scène) |
| Créations | Stratégie de communication · Calendrier éditorial · Période de communication · Visuel / flyer · Visuel 100 % généré par IA · Carrousel (jusqu’à 10 vues) · Carte de visite · Relance de logos · Nouveaux logos depuis le panneau |
| Livrables complets | Business plan complet · Business plan — nouvelle mise en page · Pitch deck · Pitch deck — nouvelle mise en page · Logo et charte graphique · Kit juridique OHADA · Prévisions financières 3 ans · Manuel de procédures (feuille de route) |
| Vidéos | Vidéo motion design (15 s, 1 format, HD) · Vidéo — nouvel export · Clip vidéo IA (8 s) |
| Applications générées | Génération initiale d’une application (gratuite) |
| Modifications iCode | iCode — message / planification · iCode — build standard · iCode — action premium · iCode — image de site générée · iCode — clip vidéo de site (5-6 s) |
| Simulations | Simulation (exécution standard) |

Le palier se lit sur l’offre du moteur du groupe (iBusiness pour retouches, créations, livrables et vidéos ; iCode pour les applications) ; les aides IA et les simulations prennent la meilleure offre du compte. Un accès bêta offert a son propre palier, volontairement borné. Les limites se surchargent sans redéploiement (`billing_settings.usageQuotas`).

## 2. Plafond de dépense IA par compte

| Offre | Jour | Semaine | Mois |
|---|---|---|---|
| Gratuit (Découverte / Hobby) | $0.500 (289 F) | $1.000 (577 F) | $1.500 (866 F) |
| Essentiel / Starter | $3.000 (1 731 F) | $8.000 (4 616 F) | $18.000 (10 386 F) |
| Croissance / Pro | $6.000 (3 462 F) | $18.000 (10 386 F) | $45.000 (25 965 F) |
| Cabinet / Studio / Scale | $15.000 (8 655 F) | $45.000 (25 965 F) | $110.000 (63 470 F) |
| Bêta premium (offerte) | $2.000 (1 154 F) | $6.000 (3 462 F) | $15.000 (8 655 F) |

Le plafond n’est jamais affiché en montant à l’utilisateur : le tableau de bord montre une « capacité de génération » en pourcentage.

## 3. Coût, prix et marge de chaque fonctionnalité

### Groupe « Aides IA »

#### Onboarding (questions, lecture des réponses)

Clé `free.onboarding` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST /onboarding/questions`, `POST /onboarding/parse`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 2,0 k / 4,0 k | 500 / 2,0 k | 0,1 F | 0,2 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Questions / lecture | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 2,0 k / 4,0 k | 500 / 2,0 k | 0,1 F / 0,2 F |

Budget d’exécution : alerte au-delà de 0,2 F, arrêt (mode `enforce`) au-delà de 0,5 F.

</details>

#### Amélioration de la demande, « J’ai de la chance »

Clé `free.prompt` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST /prompt/prompt`, `POST /prompt/improve`, `POST /prompt/feeling-lucky`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 2,0 k / 6,0 k | 500 / 3,0 k | 0,1 F | 0,3 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Reformulation | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 2,0 k / 6,0 k | 500 / 3,0 k | 0,1 F / 0,3 F |

Budget d’exécution : alerte au-delà de 0,3 F, arrêt (mode `enforce`) au-delà de 0,8 F.

</details>

#### Occasions de communication

Clé `free.occasions` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `GET /project/communication/:projectId/occasions`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 2,0 k / 3,0 k | 1,5 k / 4,0 k | 0,1 F | 0,2 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Occasions | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 2,0 k / 3,0 k | 1,5 k / 4,0 k | 0,1 F / 0,2 F |

Budget d’exécution : alerte au-delà de 0,2 F, arrêt (mode `enforce`) au-delà de 0,7 F.

</details>

#### Assistant du studio de communication

Clé `free.studio` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST /project/communication/:projectId/studio/message`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 6,0 k / 24,0 k | 1,5 k / 12,0 k | 0,2 F | 1,0 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Réponse | `deepseek/deepseek-v4.1-flash-1017` | 1 / 2 | 6,0 k / 24,0 k | 1,5 k / 12,0 k | 0,2 F / 1,0 F |

Budget d’exécution : alerte au-delà de 1,0 F, arrêt (mode `enforce`) au-delà de 3,1 F.

</details>

#### Vidéo : interprétation et amélioration de la demande

Clé `free.video_assist` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST …/videos/interpret`, `POST …/videos/enhance`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 3,0 k / 16,0 k | 400 / 1,8 k | 0,1 F | 0,4 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Lecture | `deepseek/deepseek-v4.1-flash-1017` | 1 / 2 | 3,0 k / 16,0 k | 400 / 1,8 k | 0,1 F / 0,4 F |

Budget d’exécution : alerte au-delà de 0,4 F, arrêt (mode `enforce`) au-delà de 1,3 F.

</details>

#### Contrôle de cohérence du projet

Clé `free.coherence` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST /project/coherence/:projectId/check`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 8,0 k / 20,0 k | 1,5 k / 4,0 k | 0,2 F | 0,6 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Audit | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 8,0 k / 20,0 k | 1,5 k / 4,0 k | 0,2 F / 0,6 F |

Budget d’exécution : alerte au-delà de 0,6 F, arrêt (mode `enforce`) au-delà de 1,9 F.

</details>

#### Finance : suggestions

Clé `free.finance_assist` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST /project/finance/:projectId/ai-suggestions`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 3,0 k / 6,0 k | 500 / 1,0 k | 0,1 F | 0,2 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Suggestions | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 3,0 k / 6,0 k | 500 / 1,0 k | 0,1 F / 0,2 F |

Budget d’exécution : alerte au-delà de 0,2 F, arrêt (mode `enforce`) au-delà de 0,5 F.

</details>

#### Analyse d’un logo importé

Clé `free.logo_analysis` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST /logo/analyze`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 3,0 k / 6,0 k | 800 / 2,0 k | 0,1 F | 0,2 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Lecture du logo | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 3,0 k / 6,0 k | 800 / 2,0 k | 0,1 F / 0,2 F |

Budget d’exécution : alerte au-delà de 0,2 F, arrêt (mode `enforce`) au-delà de 0,7 F.

</details>

#### Simulation : pré-analyse (avant paiement)

Clé `free.simulation_analysis` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST /project/simulation/:projectId/analysis`, `POST /project/simulation/import/analysis`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 8,0 k / 30,0 k | 2,0 k / 8,2 k | 0,3 F | 1,0 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Compréhension du projet | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 8,0 k / 30,0 k | 2,0 k / 8,2 k | 0,3 F / 1,0 F |

Budget d’exécution : alerte au-delà de 1,0 F, arrêt (mode `enforce`) au-delà de 3,1 F.

</details>

#### Déploiement : assistant et configuration

Clé `free.deployment` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST /project/deployments/generate`, `POST /project/deployments/chat`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 4,0 k / 8,0 k | 800 / 4,0 k | 0,1 F | 0,3 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Assistant | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 4,0 k / 8,0 k | 800 / 4,0 k | 0,1 F / 0,3 F |

Budget d’exécution : alerte au-delà de 0,3 F, arrêt (mode `enforce`) au-delà de 1,0 F.

</details>

#### iVision / iCode : projet créé depuis un site

Clé `free.site_import` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST /internal/ivision/projects/from-site`, `POST /appgen/site-import`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 12,0 k / 44,0 k | 2,0 k / 8,8 k | 0,4 F | 1,4 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Lecture des pages | `deepseek/deepseek-v4.1-flash-1017` | 2 / 4 | 6,0 k / 24,0 k | 1,2 k / 5,6 k | 0,2 F / 0,8 F |
| Rédaction du projet | `deepseek/deepseek-v4.1-flash-1017` | 1 / 2 | 6,0 k / 20,0 k | 800 / 3,2 k | 0,2 F / 0,6 F |

Budget d’exécution : alerte au-delà de 1,4 F, arrêt (mode `enforce`) au-delà de 4,1 F.

</details>

#### Simulation : rapport complet ou laboratoire

Clé `free.simulation_extra` · groupe **Aides IA** · hors jauge
  
Points d’entrée : `POST /project/simulation/:projectId/:simulationId/report`, `POST …/labs/:lab`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 24,0 k / 120 k | 8,0 k / 72,0 k | 0,9 F | 5,7 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Rapport / laboratoire | `deepseek/deepseek-v4.1-flash-1017` | 2 / 6 | 24,0 k / 120 k | 8,0 k / 72,0 k | 0,9 F / 5,7 F |

Budget d’exécution : alerte au-delà de 5,7 F, arrêt (mode `enforce`) au-delà de 17 F.

</details>

### Groupe « Retouches IA »

#### Retouche IA (révision)

Clé `business.revision` · groupe **Retouches IA** · hors jauge
  
Points d’entrée : `POST …/sections/:sectionId/ai-edit (plan, deck, carte, charte)`, `POST /project/advisor/:projectId/messages`, `POST /project/finance/:projectId/ai-fill/:section, chat/parse, import/analyze`, `GET /project/diagrams/generate/:projectId`, `POST …/colors-typography, art-direction, moments, extract-context, declinate`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 12,2 k / 32,0 k | 2,7 k / 11,0 k | 0,4 F | 1,2 F | 0 F | — | — | inclus |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Retouche du texte | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 8,0 k / 16,0 k | 1,2 k / 3,0 k | 0,2 F / 0,5 F |
| Page réécrite par l’auteur (si forme demandée) | `deepseek/deepseek-v4.1-flash-1017` | 0,3 / 1 | 4,2 k / 16,0 k | 1,5 k / 8,0 k | 0,2 F / 0,7 F |

Budget d’exécution : alerte au-delà de 1,2 F, arrêt (mode `enforce`) au-delà de 3,5 F.

</details>

> « Révision » recouvre des usages de coût très différents (une phrase, une page réécrite, un relevé bancaire analysé). Une retouche est incluse 30 jours après la version finale (et avec Croissance), sinon 100 F : la page réécrite et l’import de document sont couverts à ce prix ; à surveiller dans le journal d’usage.

#### Nouvelles palettes / polices

Clé `business.brand_regenerate` · groupe **Retouches IA** · hors jauge
  
Points d’entrée : `POST /project/brandings/:projectId/identity/jobs/palettes|fonts`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 6,0 k / 10,0 k | 2,0 k / 6,0 k | 0,2 F | 0,5 F | 50 F | 99 % | 100 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Propositions | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 6,0 k / 10,0 k | 2,0 k / 6,0 k | 0,2 F / 0,5 F |

Budget d’exécution : alerte au-delà de 43 F, arrêt (mode `enforce`) au-delà de 49 F.

</details>

#### Vidéo : retouche écrite (textes, voix, musique, scène)

Clé `free.video_revise` · groupe **Retouches IA** · hors jauge
  
Points d’entrée : `POST …/videos/:videoId/revise`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 4,0 k / 36,0 k | 500 / 16,9 k | 0,1 F | 1,7 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Lecture de la retouche | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 4,0 k / 8,0 k | 500 / 900 | 0,1 F / 0,2 F |
| Scène réécrite par l’auteur | `deepseek/deepseek-v4.1-flash-1017` | 0 / 2 | 0 / 28,0 k | 0 / 16,0 k | 0,0 F / 1,3 F |
| Voix off redite | `speech_char` | 0 / 600 | — | — | 0,0 F / 0,2 F |

Budget d’exécution : alerte au-delà de 1,7 F, arrêt (mode `enforce`) au-delà de 5,2 F.

</details>

> Gratuite (l’export suivant est facturé « nouvel export ») : bornée par le quota « Retouches IA ».

### Groupe « Créations »

#### Stratégie de communication

Clé `business.communication_strategy` · groupe **Créations** · hors jauge
  
Points d’entrée : `GET /project/communication/:projectId/generate-strategy`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 16,0 k / 22,0 k | 9,0 k / 21,0 k | 0,7 F | 1,4 F | 400 F | 100 % | 100 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Stratégie | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 10,0 k / 14,0 k | 6,0 k / 16,0 k | 0,5 F / 1,0 F |
| Contexte et tendances | `deepseek/deepseek-v4.1-flash-1017` | 2 / 2 | 6,0 k / 8,0 k | 3,0 k / 5,0 k | 0,3 F / 0,4 F |

Budget d’exécution : alerte au-delà de 340 F, arrêt (mode `enforce`) au-delà de 388 F.

</details>

#### Calendrier éditorial

Clé `business.editorial_calendar` · groupe **Créations** · hors jauge
  
Points d’entrée : `GET /project/communication/:projectId/generate-calendar`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 10,0 k / 14,0 k | 8,0 k / 20,0 k | 0,6 F | 1,1 F | 225 F | 99 % | 100 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Calendrier | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 10,0 k / 14,0 k | 8,0 k / 20,0 k | 0,6 F / 1,1 F |

Budget d’exécution : alerte au-delà de 191 F, arrêt (mode `enforce`) au-delà de 218 F.

</details>

#### Période de communication

Clé `business.communication_plan` · groupe **Créations** · hors jauge
  
Points d’entrée : `GET /project/communication/:projectId/plans/:planId/generate`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 18,0 k / 25,0 k | 11,0 k / 32,0 k | 0,9 F | 1,9 F | 200 F | 99 % | 100 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Brief de la période | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 8,0 k / 10,0 k | 3,0 k / 8,0 k | 0,3 F / 0,6 F |
| Contenus datés | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 10,0 k / 12,0 k | 8,0 k / 20,0 k | 0,6 F / 1,1 F |
| Occasions | `deepseek/deepseek-v4.1-flash-1017` | 0 / 1 | 0 / 3,0 k | 0 / 4,0 k | 0,0 F / 0,2 F |

Budget d’exécution : alerte au-delà de 170 F, arrêt (mode `enforce`) au-delà de 194 F.

</details>

#### Visuel / flyer

Clé `business.flyer` · groupe **Créations** · suit la jauge de créativité
  
Points d’entrée : `POST /project/communication/:projectId/visuals`, `POST /project/communication/:projectId/flyer/:contentId`, `iVision · visuel`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Low | `deepseek-v4.1-flash-1017` | 13,0 k / 27,0 k | 3,8 k / 13,2 k | 1,4 F | 3,1 F | 50 F | 93 % | 97 % | ✅ |
| Medium | `deepseek-v4.1-flash-1017` | 13,0 k / 27,0 k | 3,8 k / 13,2 k | 1,4 F | 3,1 F | 50 F | 93 % | 97 % | ✅ |
| High | `deepseek-v4.1-flash-1017` | 13,0 k / 27,0 k | 3,8 k / 13,2 k | 1,4 F | 3,1 F | 50 F | 93 % | 97 % | ✅ |
| Ultra | `deepseek-v4.1-flash-1017` | 13,0 k / 27,0 k | 3,8 k / 13,2 k | 1,4 F | 3,1 F | 50 F | 93 % | 97 % | ✅ |

<details><summary>Détail des étapes (cran Medium)</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Rédaction du visuel | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 5,0 k / 7,0 k | 800 / 1,2 k | 0,1 F / 0,2 F |
| Écriture de la page (HTML) | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 8,0 k / 10,0 k | 3,0 k / 6,0 k | 0,3 F / 0,5 F |
| Réparation technique (cran +1) | `deepseek/deepseek-v4.1-flash-1017` | 0 / 1 | 0 / 10,0 k | 0 / 6,0 k | 0,0 F / 0,5 F |
| Photo générée (FLUX.2) | `image` | 0,5 / 1 | — | — | 1,0 F / 2,0 F |

Budget d’exécution : alerte au-delà de 43 F, arrêt (mode `enforce`) au-delà de 49 F.

</details>

#### Visuel 100 % généré par IA

Clé `business.ai_visual` · groupe **Créations** · suit la jauge de créativité

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Low | `deepseek-v4.1-flash-1017` | 13,0 k / 17,0 k | 3,8 k / 7,2 k | 2,4 F | 2,6 F | 50 F | 94 % | 95 % | ✅ |
| Medium | `deepseek-v4.1-flash-1017` | 13,0 k / 17,0 k | 3,8 k / 7,2 k | 2,4 F | 2,6 F | 50 F | 94 % | 95 % | ✅ |
| High | `deepseek-v4.1-flash-1017` | 13,0 k / 17,0 k | 3,8 k / 7,2 k | 2,4 F | 2,6 F | 50 F | 94 % | 95 % | ✅ |
| Ultra | `deepseek-v4.1-flash-1017` | 13,0 k / 17,0 k | 3,8 k / 7,2 k | 2,4 F | 2,6 F | 50 F | 94 % | 95 % | ✅ |

<details><summary>Détail des étapes (cran Medium)</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Rédaction du visuel | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 5,0 k / 7,0 k | 800 / 1,2 k | 0,1 F / 0,2 F |
| Écriture de la page (HTML) | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 8,0 k / 10,0 k | 3,0 k / 6,0 k | 0,3 F / 0,5 F |
| Image générée (FLUX.2) | `image` | 1 / 1 | — | — | 2,0 F / 2,0 F |

Budget d’exécution : alerte au-delà de 43 F, arrêt (mode `enforce`) au-delà de 49 F.

</details>

> Une image générée par un modèle coûteux mangerait le prix au plancher : FLUX.2 (20× moins cher que Gemini Image).

#### Carrousel (jusqu’à 10 vues)

Clé `business.carousel` · groupe **Créations** · suit la jauge de créativité

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Low | `deepseek-v4.1-flash-1017` | 54,0 k / 108 k | 20,0 k / 53,0 k | 2,1 F | 4,6 F | 75 F | 93 % | 97 % | ✅ |
| Medium | `deepseek-v4.1-flash-1017` | 54,0 k / 108 k | 20,0 k / 53,0 k | 2,1 F | 4,6 F | 75 F | 93 % | 97 % | ✅ |
| High | `deepseek-v4.1-flash-1017` | 54,0 k / 108 k | 20,0 k / 53,0 k | 2,1 F | 4,6 F | 75 F | 93 % | 97 % | ✅ |
| Ultra | `deepseek-v4.1-flash-1017` | 54,0 k / 108 k | 20,0 k / 53,0 k | 2,1 F | 4,6 F | 75 F | 93 % | 97 % | ✅ |

<details><summary>Détail des étapes (cran Medium)</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Rédaction des vues | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 6,0 k / 8,0 k | 2,0 k / 3,0 k | 0,2 F / 0,3 F |
| Écriture des vues (HTML) | `deepseek/deepseek-v4.1-flash-1017` | 6 / 10 | 48,0 k / 100 k | 18,0 k / 50,0 k | 1,8 F / 4,3 F |

Budget d’exécution : alerte au-delà de 64 F, arrêt (mode `enforce`) au-delà de 73 F.

</details>

#### Carte de visite

Clé `business.business_card` · groupe **Créations** · suit la jauge de créativité
  
Points d’entrée : `POST /project/business-card/:projectId/generate`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Low | `deepseek-v4.1-flash-1017` | 24,0 k / 52,0 k | 7,5 k / 28,0 k | 0,9 F | 2,3 F | 67 F | 96 % | 99 % | ✅ |
| Medium | `deepseek-v4.1-flash-1017` | 24,0 k / 52,0 k | 7,5 k / 28,0 k | 0,9 F | 2,3 F | 67 F | 96 % | 99 % | ✅ |
| High | `deepseek-v4.1-flash-1017` | 24,0 k / 52,0 k | 7,5 k / 28,0 k | 0,9 F | 2,3 F | 67 F | 96 % | 99 % | ✅ |
| Ultra | `deepseek-v4.1-flash-1017` | 24,0 k / 52,0 k | 7,5 k / 28,0 k | 0,9 F | 2,3 F | 467 F | 99 % | 100 % | ✅ |

<details><summary>Détail des étapes (cran Medium)</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Contenu de la carte | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 6,0 k / 8,0 k | 1,5 k / 4,0 k | 0,2 F / 0,3 F |
| Écriture du gabarit (recto, verso) | `deepseek/deepseek-v4.1-flash-1017` | 2 / 2 | 18,0 k / 22,0 k | 6,0 k / 12,0 k | 0,7 F / 1,0 F |
| Réparation technique (cran +1) | `deepseek/deepseek-v4.1-flash-1017` | 0 / 2 | 0 / 22,0 k | 0 / 12,0 k | 0,0 F / 1,0 F |

Budget d’exécution : alerte au-delà de 57 F, arrêt (mode `enforce`) au-delà de 65 F.

</details>

#### Relance de logos

Clé `business.logo_relaunch` · groupe **Créations** · hors jauge
  
Points d’entrée : `POST /project/brandings/edit-logo/:projectId`, `relance de session de logo`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 32,0 k / 80,0 k | 12,0 k / 48,0 k | 1,2 F | 7,7 F | 50 F | 82 % | 97 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Moteur de logos (Ultra) | `deepseek/deepseek-v4.1-flash-1017` | 4 / 8 | 32,0 k / 80,0 k | 12,0 k / 48,0 k | 1,2 F / 3,8 F |
| Images de référence | `image` | 0 / 2 | — | — | 0,0 F / 3,9 F |

Budget d’exécution : alerte au-delà de 43 F, arrêt (mode `enforce`) au-delà de 49 F.

</details>

#### Nouveaux logos depuis le panneau

Clé `business.logo_regenerate` · groupe **Créations** · hors jauge
  
Points d’entrée : `POST /project/brandings/:projectId/identity/jobs/logos`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 32,0 k / 80,0 k | 12,0 k / 48,0 k | 1,2 F | 3,8 F | 50 F | 91 % | 97 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Moteur de logos (Ultra) | `deepseek/deepseek-v4.1-flash-1017` | 4 / 8 | 32,0 k / 80,0 k | 12,0 k / 48,0 k | 1,2 F / 3,8 F |

Budget d’exécution : alerte au-delà de 43 F, arrêt (mode `enforce`) au-delà de 49 F.

</details>

### Groupe « Livrables complets »

#### Business plan complet

Clé `business.business_plan` · groupe **Livrables complets** · suit la jauge de créativité
  
Points d’entrée : `GET /project/businessPlans/generate/:projectId`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Low | `deepseek-v4.1-flash-1017` | 579 k / 1 799 k | 135 k / 768 k | 74 F | 128 F | 267 F | 44 % | 71 % | ⚠️ marge < 75 % → 306 F |
| Medium | `deepseek-v4.1-flash-1017` | 579 k / 1 799 k | 135 k / 768 k | 74 F | 128 F | 267 F | 44 % | 71 % | ⚠️ marge < 75 % → 306 F |
| High | `deepseek-v4.1-flash-1017` | 579 k / 1 799 k | 135 k / 768 k | 74 F | 128 F | 267 F | 44 % | 71 % | ⚠️ marge < 75 % → 306 F |
| Ultra | `deepseek-v4.1-flash-1017` | 579 k / 1 799 k | 135 k / 768 k | 74 F | 128 F | 667 F | 77 % | 89 % | ✅ |

<details><summary>Détail des étapes (cran Medium)</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Recherche sourcée (synthèse) | `deepseek/deepseek-v4.1-flash-1017` | 14 / 54 | 84,0 k / 486 k | 16,8 k / 82,9 k | 2,6 F / 15 F |
| Rédaction des sections | `deepseek/deepseek-v4.1-flash-1017` | 12 / 18 | 144 k / 288 k | 30,0 k / 180 k | 4,5 F / 14 F |
| Vérification des chiffres | `deepseek/deepseek-v4.1-flash-1017` | 12 / 18 | 96,0 k / 216 k | 7,2 k / 18,4 k | 2,5 F / 5,7 F |
| Correction après vérification | `deepseek/deepseek-v4.1-flash-1017` | 3 / 18 | 42,0 k / 324 k | 7,5 k / 180 k | 1,3 F / 15 F |
| Direction du document | `deepseek/deepseek-v4.1-flash-1017` | 1 / 2 | 12,0 k / 32,0 k | 2,0 k / 5,0 k | 0,4 F / 0,9 F |
| Écriture des pages (HTML) | `deepseek/deepseek-v4.1-flash-1017` | 13 / 19 | 182 k / 342 k | 65,0 k / 228 k | 6,8 F / 17 F |
| Réparation technique (cran +1) | `deepseek/deepseek-v4.1-flash-1017` | 1 / 6 | 16,0 k / 108 k | 5,0 k / 72,0 k | 0,6 F / 5,4 F |
| Couverture (sur-titre et promesse) | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 3,0 k / 3,0 k | 1,2 k / 1,5 k | 0,1 F / 0,1 F |
| Résultats de recherche web | `web_result` | 24 / 24 | — | — | 55 F / 55 F |

Budget d’exécution : alerte au-delà de 227 F, arrêt (mode `enforce`) au-delà de 259 F.

</details>

> Recherche web plafonnée à 24 résultats par plan (WEB_RESULT_BUDGETS) : une recherche partagée du secteur et du pays (CITI rév. 4), puis les sections les plus utiles ; les autres relisent la recherche partagée.

#### Business plan — nouvelle mise en page

Clé `business.business_plan_relayout` · groupe **Livrables complets** · suit la jauge de créativité
  
Points d’entrée : `POST /project/businessPlans/:projectId/relayout`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Low | `deepseek-v4.1-flash-1017` | 210 k / 430 k | 72,0 k / 279 k | 7,8 F | 21 F | 200 F | 88 % | 96 % | ✅ |
| Medium | `deepseek-v4.1-flash-1017` | 210 k / 430 k | 72,0 k / 279 k | 7,8 F | 21 F | 200 F | 88 % | 96 % | ✅ |
| High | `deepseek-v4.1-flash-1017` | 210 k / 430 k | 72,0 k / 279 k | 7,8 F | 21 F | 200 F | 88 % | 96 % | ✅ |
| Ultra | `deepseek-v4.1-flash-1017` | 210 k / 430 k | 72,0 k / 279 k | 7,8 F | 21 F | 200 F | 88 % | 96 % | ✅ |

<details><summary>Détail des étapes (cran Medium)</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Direction du document | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 12,0 k / 16,0 k | 2,0 k / 2,5 k | 0,4 F / 0,5 F |
| Écriture des pages (HTML) | `deepseek/deepseek-v4.1-flash-1017` | 13 / 19 | 182 k / 342 k | 65,0 k / 228 k | 6,8 F / 17 F |
| Réparation technique (cran +1) | `deepseek/deepseek-v4.1-flash-1017` | 1 / 4 | 16,0 k / 72,0 k | 5,0 k / 48,0 k | 0,6 F / 3,6 F |

Budget d’exécution : alerte au-delà de 170 F, arrêt (mode `enforce`) au-delà de 194 F.

</details>

#### Pitch deck

Clé `business.pitch_deck` · groupe **Livrables complets** · suit la jauge de créativité
  
Points d’entrée : `GET /project/pitch-deck/generate/:projectId`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Low | `deepseek-v4.1-flash-1017` | 202 k / 387 k | 60,0 k / 185 k | 7,1 F | 16 F | 133 F | 86 % | 95 % | ✅ |
| Medium | `deepseek-v4.1-flash-1017` | 202 k / 387 k | 60,0 k / 185 k | 7,1 F | 16 F | 133 F | 86 % | 95 % | ✅ |
| High | `deepseek-v4.1-flash-1017` | 202 k / 387 k | 60,0 k / 185 k | 7,1 F | 16 F | 133 F | 86 % | 95 % | ✅ |
| Ultra | `deepseek-v4.1-flash-1017` | 202 k / 387 k | 60,0 k / 185 k | 7,1 F | 16 F | 533 F | 96 % | 99 % | ✅ |

<details><summary>Détail des étapes (cran Medium)</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Rédaction des slides | `deepseek/deepseek-v4.1-flash-1017` | 9 / 11 | 72,0 k / 132 k | 18,0 k / 66,0 k | 2,4 F / 5,7 F |
| Direction du document | `deepseek/deepseek-v4.1-flash-1017` | 1 / 2 | 10,0 k / 28,0 k | 2,0 k / 5,0 k | 0,3 F / 0,8 F |
| Écriture des slides (HTML) | `deepseek/deepseek-v4.1-flash-1017` | 9 / 11 | 108 k / 176 k | 36,0 k / 88,0 k | 3,9 F / 7,6 F |
| Réparation technique (cran +1) | `deepseek/deepseek-v4.1-flash-1017` | 1 / 3 | 12,0 k / 48,0 k | 4,0 k / 24,0 k | 0,4 F / 2,1 F |
| Couverture (sur-titre et promesse) | `deepseek/deepseek-v4.1-flash-1017` | 0 / 1 | 0 / 3,0 k | 0 / 1,5 k | 0,0 F / 0,1 F |

Budget d’exécution : alerte au-delà de 113 F, arrêt (mode `enforce`) au-delà de 129 F.

</details>

#### Pitch deck — nouvelle mise en page

Clé `business.pitch_deck_relayout` · groupe **Livrables complets** · suit la jauge de créativité
  
Points d’entrée : `POST /project/pitch-deck/:projectId/relayout`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Low | `deepseek-v4.1-flash-1017` | 130 k / 222 k | 42,0 k / 107 k | 4,7 F | 9,4 F | 125 F | 91 % | 96 % | ✅ |
| Medium | `deepseek-v4.1-flash-1017` | 130 k / 222 k | 42,0 k / 107 k | 4,7 F | 9,4 F | 125 F | 91 % | 96 % | ✅ |
| High | `deepseek-v4.1-flash-1017` | 130 k / 222 k | 42,0 k / 107 k | 4,7 F | 9,4 F | 125 F | 91 % | 96 % | ✅ |
| Ultra | `deepseek-v4.1-flash-1017` | 130 k / 222 k | 42,0 k / 107 k | 4,7 F | 9,4 F | 125 F | 91 % | 96 % | ✅ |

<details><summary>Détail des étapes (cran Medium)</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Direction du document | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 10,0 k / 14,0 k | 2,0 k / 2,5 k | 0,3 F / 0,4 F |
| Écriture des slides (HTML) | `deepseek/deepseek-v4.1-flash-1017` | 9 / 11 | 108 k / 176 k | 36,0 k / 88,0 k | 3,9 F / 7,6 F |
| Réparation technique (cran +1) | `deepseek/deepseek-v4.1-flash-1017` | 1 / 2 | 12,0 k / 32,0 k | 4,0 k / 16,0 k | 0,4 F / 1,4 F |

Budget d’exécution : alerte au-delà de 106 F, arrêt (mode `enforce`) au-delà de 121 F.

</details>

#### Logo et charte graphique

Clé `business.logo_brand` · groupe **Livrables complets** · suit la jauge de créativité
  
Points d’entrée : `GET /project/brandings/generate/:projectId`, `POST /project/brandings/generate/logo-concepts/:projectId`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Low | `deepseek-v4.1-flash-1017` | 364 k / 662 k | 133 k / 397 k | 22 F | 47 F | 200 F | 72 % | 89 % | ✅ |
| Medium | `deepseek-v4.1-flash-1017` | 364 k / 662 k | 133 k / 397 k | 22 F | 47 F | 200 F | 72 % | 89 % | ✅ |
| High | `deepseek-v4.1-flash-1017` | 364 k / 662 k | 133 k / 397 k | 22 F | 47 F | 200 F | 72 % | 89 % | ✅ |
| Ultra | `deepseek-v4.1-flash-1017` | 364 k / 662 k | 133 k / 397 k | 22 F | 47 F | 600 F | 91 % | 96 % | ✅ |

<details><summary>Détail des étapes (cran Medium)</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Moteur de logos (toujours Ultra) | `deepseek/deepseek-v4.1-flash-1017` | 8 / 16 | 64,0 k / 160 k | 24,0 k / 96,0 k | 2,4 F / 7,6 F |
| Direction artistique, couleurs, typographie | `deepseek/deepseek-v4.1-flash-1017` | 3 / 4 | 24,0 k / 48,0 k | 9,0 k / 32,0 k | 0,9 F / 2,4 F |
| Sections de la charte | `deepseek/deepseek-v4.1-flash-1017` | 11 / 12 | 110 k / 168 k | 33,0 k / 96,0 k | 3,9 F / 7,8 F |
| Direction du document | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 10,0 k / 14,0 k | 2,0 k / 2,5 k | 0,3 F / 0,4 F |
| Écriture des pages (HTML) | `deepseek/deepseek-v4.1-flash-1017` | 12 / 14 | 144 k / 224 k | 60,0 k / 140 k | 5,7 F / 11 F |
| Réparation technique (cran +1) | `deepseek/deepseek-v4.1-flash-1017` | 1 / 3 | 12,0 k / 48,0 k | 5,0 k / 30,0 k | 0,5 F / 2,3 F |
| Mises en situation (FLUX.2) | `image` | 2 / 2 | — | — | 3,9 F / 3,9 F |
| Motifs et visuels (FLUX.2) | `image` | 2 / 6 | — | — | 3,9 F / 12 F |

Budget d’exécution : alerte au-delà de 170 F, arrêt (mode `enforce`) au-delà de 194 F.

</details>

> Le logo tourne au cran Ultra quel que soit le cran choisi ; le cran ne joue que sur les pages de la charte.

#### Kit juridique OHADA

Clé `business.legal_kit` · groupe **Livrables complets** · hors jauge
  
Points d’entrée : `POST /project/legal-docs/generate/:projectId`, `GET /project/legal-docs/generate/:projectId`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 36,0 k / 84,0 k | 20,8 k / 75,0 k | 1,7 F | 5,0 F | 200 F | 97 % | 99 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Rédaction des actes (statuts, pacte, CGV/CGU…) | `deepseek/deepseek-v4.1-flash-1017` | 4 / 6 | 32,0 k / 72,0 k | 20,0 k / 72,0 k | 1,5 F / 4,6 F |
| Contexte et recommandations | `deepseek/deepseek-v4.1-flash-1017` | 1 / 2 | 4,0 k / 12,0 k | 800 / 3,0 k | 0,1 F / 0,4 F |

Budget d’exécution : alerte au-delà de 170 F, arrêt (mode `enforce`) au-delà de 194 F.

</details>

#### Prévisions financières 3 ans

Clé `business.financial_forecast` · groupe **Livrables complets** · hors jauge
  
Points d’entrée : `POST /project/finance/:projectId/ai-fill-all`, `GET /project/finance/:projectId/ai-fill-stream`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 14,0 k / 126 k | 6,3 k / 74,0 k | 0,6 F | 5,9 F | 133 F | 95 % | 100 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Remplissage du prévisionnel | `deepseek/deepseek-v4.1-flash-1017` | 1 / 6 | 12,0 k / 120 k | 6,0 k / 72,0 k | 0,5 F / 5,7 F |
| Lecture de l’intention | `deepseek/deepseek-v4.1-flash-1017` | 1 / 2 | 2,0 k / 6,0 k | 300 / 2,0 k | 0,1 F / 0,2 F |

Budget d’exécution : alerte au-delà de 113 F, arrêt (mode `enforce`) au-delà de 129 F.

</details>

> Les chiffres sont recalculés par le code (`finance.computed`) : le modèle propose des hypothèses, il ne recopie aucun total.

#### Manuel de procédures (feuille de route)

Clé `business.procedures_manual` · groupe **Livrables complets** · hors jauge

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 64,0 k / 144 k | 24,0 k / 96,0 k | 2,4 F | 7,2 F | 0 F | — | — | inclus |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Rédaction des procédures | `deepseek/deepseek-v4.1-flash-1017` | 8 / 12 | 64,0 k / 144 k | 24,0 k / 96,0 k | 2,4 F / 7,2 F |

Budget d’exécution : alerte au-delà de 7,2 F, arrêt (mode `enforce`) au-delà de 22 F.

</details>

> Pas encore commercialisé : enveloppe prévisionnelle.

### Groupe « Vidéos »

#### Vidéo motion design (15 s, 1 format, HD)

Clé `business.motion_video` · groupe **Vidéos** · suit la jauge de créativité
  
Points d’entrée : `POST /project/communication/:projectId/videos`, `POST /project/communication/:projectId/videos/stream`, `iVision · vidéo`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Low | `deepseek-v4.1-flash-1017` | 93,0 k / 184 k | 29,8 k / 101 k | 7,4 F | 713 F | 125 F | -571 % | 94 % | ⚠️ perte possible au plancher → 839 F |
| Medium | `deepseek-v4.1-flash-1017` | 93,0 k / 184 k | 29,8 k / 101 k | 7,4 F | 713 F | 125 F | -571 % | 94 % | ⚠️ perte possible au plancher → 839 F |
| High | `deepseek-v4.1-flash-1017` | 93,0 k / 184 k | 29,8 k / 101 k | 7,4 F | 713 F | 125 F | -571 % | 94 % | ⚠️ perte possible au plancher → 839 F |
| Ultra | `deepseek-v4.1-flash-1017` | 93,0 k / 184 k | 29,8 k / 101 k | 7,4 F | 713 F | 125 F | -571 % | 94 % | ⚠️ perte possible au plancher → 839 F |

<details><summary>Détail des étapes (cran Medium)</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Compréhension de la demande | `deepseek/deepseek-v4.1-flash-1017` | 1 / 2 | 3,0 k / 8,0 k | 300 / 1,2 k | 0,1 F / 0,2 F |
| Concept du film | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 8,0 k / 10,0 k | 1,5 k / 2,5 k | 0,2 F / 0,3 F |
| Storyboard | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 10,0 k / 12,0 k | 4,0 k / 9,0 k | 0,4 F / 0,6 F |
| Code de chaque scène | `deepseek/deepseek-v4.1-flash-1017` | 5 / 8 | 60,0 k / 112 k | 20,0 k / 64,0 k | 2,2 F / 5,2 F |
| Réparation technique (cran +1) | `deepseek/deepseek-v4.1-flash-1017` | 1 / 3 | 12,0 k / 42,0 k | 4,0 k / 24,0 k | 0,4 F / 1,9 F |
| Photos générées (FLUX.2) | `image` | 2 / 6 | — | — | 3,9 F / 12 F |
| Clips générés (Seedance / Veo) | `video_second` | 0 / 10 | — | — | 0,0 F / 692 F |
| Voix off (Kokoro) | `speech_char` | 300 / 1 200 | — | — | 0,1 F / 0,4 F |

Budget d’exécution : alerte au-delà de 106 F, arrêt (mode `enforce`) au-delà de 1 426 F.

</details>

> Prix et enveloppe suivent le périmètre (durée × formats × qualité, `video/pricing.ts`). Les clips générés dominent le plafond : 3 essais au plus, puis banque d’images.

#### Vidéo — nouvel export

Clé `business.motion_video_rerender` · groupe **Vidéos** · hors jauge
  
Points d’entrée : `POST /project/communication/:projectId/videos/:videoId/export`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 0 / 36,0 k | 0 / 16,8 k | 0,0 F | 1,5 F | 50 F | 96 % | 100 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Lecture de la retouche | `deepseek/deepseek-v4.1-flash-1017` | 0 / 1 | 0 / 8,0 k | 0 / 800 | 0,0 F / 0,2 F |
| Scènes réécrites | `deepseek/deepseek-v4.1-flash-1017` | 0 / 2 | 0 / 28,0 k | 0 / 16,0 k | 0,0 F / 1,3 F |

Budget d’exécution : alerte au-delà de 43 F, arrêt (mode `enforce`) au-delà de 49 F.

</details>

#### Clip vidéo IA (8 s)

Clé `business.short_video` · groupe **Vidéos** · hors jauge

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 3,0 k / 4,0 k | 500 / 1,6 k | 554 F | 554 F | 1500 F | 57 % | 62 % | ⚠️ marge < 75 % → 2285 F |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Prompt du clip | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 3,0 k / 4,0 k | 500 / 1,6 k | 0,1 F / 0,2 F |
| Clip généré | `video_second` | 8 / 8 | — | — | 554 F / 554 F |

Budget d’exécution : alerte au-delà de 1 275 F, arrêt (mode `enforce`) au-delà de 1 455 F.

</details>

> Clip de site à 1 000 F : préférer Seedance 2.0 Mini, un clip Veo 3.1 Fast de 8 s ne couvre pas son coût au plancher.

### Groupe « Applications générées »

#### Génération initiale d’une application (gratuite)

Clé `appgen.initial_generation` · groupe **Applications générées** · hors jauge
  
Points d’entrée : `AppGen · première demande (POST /billing/consume)`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 50,0 k / 300 k | 12,0 k / 80,0 k | 1,6 F | 10 F | 0 F | — | — | inclus |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Agent de code | `deepseek/deepseek-v4.1-flash-1017` | 2 / 5 | 50,0 k / 300 k | 12,0 k / 80,0 k | 1,6 F / 10 F |

Budget d’exécution : alerte au-delà de 10 F, arrêt (mode `enforce`) au-delà de 30 F.

</details>

> Gratuite par choix (« générer est gratuit, posséder se paie ») : c’est un coût d’acquisition, borné par le quota du jour.

### Groupe « Modifications iCode »

#### iCode — message / planification

Clé `appgen.message` · groupe **Modifications iCode** · hors jauge
  
Points d’entrée : `AppGen · chat (POST /billing/consume)`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 20,0 k / 60,0 k | 1,0 k / 4,0 k | 0,5 F | 1,5 F | 10 F | 82 % | 95 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Agent de code | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 20,0 k / 60,0 k | 1,0 k / 4,0 k | 0,5 F / 1,5 F |

Budget d’exécution : alerte au-delà de 8,5 F, arrêt (mode `enforce`) au-delà de 8,5 F.

</details>

#### iCode — build standard

Clé `appgen.build` · groupe **Modifications iCode** · hors jauge
  
Points d’entrée : `AppGen · modification (POST /billing/consume)`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 40,0 k / 360 k | 6,0 k / 48,0 k | 1,2 F | 10 F | 10 F | -21 % | 88 % | ⚠️ perte possible au plancher → 13 F |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Agent de code | `deepseek/deepseek-v4.1-flash-1017` | 1 / 3 | 40,0 k / 360 k | 6,0 k / 48,0 k | 1,2 F / 10 F |

Budget d’exécution : alerte au-delà de 8,5 F, arrêt (mode `enforce`) au-delà de 20 F.

</details>

> Le contexte du projet entier repart à chaque tour : le cache d’entrée d’OpenRouter (−40 % sur Qwen3 Coder Next) est le premier levier.

#### iCode — action premium

Clé `appgen.premium` · groupe **Modifications iCode** · hors jauge
  
Points d’entrée : `AppGen · modèle premium (POST /billing/consume)`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 40,0 k / 360 k | 6,0 k / 48,0 k | 1,2 F | 10 F | 30 F | 60 % | 96 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Agent de code | `deepseek/deepseek-v4.1-flash-1017` | 1 / 3 | 40,0 k / 360 k | 6,0 k / 48,0 k | 1,2 F / 10 F |

Budget d’exécution : alerte au-delà de 26 F, arrêt (mode `enforce`) au-delà de 29 F.

</details>

#### iCode — image de site générée

Clé `appgen.site_image` · groupe **Modifications iCode** · hors jauge
  
Points d’entrée : `POST /appgen/media/image`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — |  | 0 / 0 | 0 / 0 | 2,0 F | 3,9 F | 10 F | 54 % | 80 % | ✅ |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Image générée | `image` | 1 / 2 | — | — | 2,0 F / 3,9 F |

Budget d’exécution : alerte au-delà de 8,5 F, arrêt (mode `enforce`) au-delà de 9,7 F.

</details>

#### iCode — clip vidéo de site (5-6 s)

Clé `appgen.site_video` · groupe **Modifications iCode** · hors jauge
  
Points d’entrée : `POST /appgen/media/video`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — |  | 0 / 0 | 0 / 0 | 346 F | 415 F | 1000 F | 51 % | 64 % | ⚠️ marge < 75 % → 1428 F |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Clip généré | `video_second` | 5 / 6 | — | — | 346 F / 415 F |

Budget d’exécution : alerte au-delà de 850 F, arrêt (mode `enforce`) au-delà de 970 F.

</details>

### Groupe « Simulations »

#### Simulation (exécution standard)

Clé `free.simulation_run` · groupe **Simulations** · hors jauge
  
Points d’entrée : `POST /project/simulation/:projectId`, `POST /project/simulation/import/run`

| Cran | Modèles dominants | Entrée typ. / max | Sortie typ. / max | Coût typ. | Coût max | Prix | Marge au plafond (plancher) | Marge typique (référence) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| — | `deepseek-v4.1-flash-1017` | 54,0 k / 176 k | 20,0 k / 93,7 k | 2,1 F | 36 F | 0 | — | — | gratuit — borné par le quota |

<details><summary>Détail des étapes</summary>

| Étape | Modèle | Appels typ. / max | Entrée typ. / max | Sortie typ. / max | Coût typ. / max |
|---|---|---|---|---|---|
| Facteurs du secteur | `deepseek/deepseek-v4.1-flash-1017` | 1 / 1 | 10,0 k / 20,0 k | 6,0 k / 20,0 k | 0,5 F / 1,3 F |
| Scénarios | `deepseek/deepseek-v4.1-flash-1017` | 2 / 6 | 20,0 k / 96,0 k | 8,0 k / 49,2 k | 0,8 F / 4,2 F |
| Analyse et recommandations | `deepseek/deepseek-v4.1-flash-1017` | 2 / 3 | 24,0 k / 60,0 k | 6,0 k / 24,6 k | 0,8 F / 2,4 F |
| Résultats de recherche web | `web_result` | 0 / 12 | — | — | 0,0 F / 28 F |

Budget d’exécution : alerte au-delà de 36 F, arrêt (mode `enforce`) au-delà de 107 F.

</details>

> Facturée à l’acte depuis le portefeuille (1 500 à 9 500 F) : la marge se lit sur le prix de l’offre.

## 4. Actions dont le prix ne tient pas les deux règles

| Action | Cran | Prix actuel | Coût typ. | Coût max | Prix minimum (R1 + R2) |
|---|---|---|---|---|---|
| Business plan complet | Low | 267 F | 74 F | 128 F | **306 F** |
| Business plan complet | Medium | 267 F | 74 F | 128 F | **306 F** |
| Business plan complet | High | 267 F | 74 F | 128 F | **306 F** |
| Vidéo motion design (15 s, 1 format, HD) | Low | 125 F | 7,4 F | 713 F | **839 F** |
| Vidéo motion design (15 s, 1 format, HD) | Medium | 125 F | 7,4 F | 713 F | **839 F** |
| Vidéo motion design (15 s, 1 format, HD) | High | 125 F | 7,4 F | 713 F | **839 F** |
| Vidéo motion design (15 s, 1 format, HD) | Ultra | 125 F | 7,4 F | 713 F | **839 F** |
| Clip vidéo IA (8 s) | — | 1500 F | 554 F | 554 F | **2285 F** |
| iCode — build standard | — | 10 F | 1,2 F | 10 F | **13 F** |
| iCode — clip vidéo de site (5-6 s) | — | 1000 F | 346 F | 415 F | **1428 F** |

## 5. Exposition maximale par offre (pire cas mensuel)

Chaque groupe consommé jusqu’à sa limite mensuelle, chaque fois au coût plafond de son action la plus chère. Ce pire cas est théorique : le plafond de dépense mensuel l’arrête bien avant.

| Offre | Pire cas sans plafond | Plafond de dépense mensuel |
|---|---|---|
| Gratuit (Découverte / Hobby) | $308.294 (177 886 F) | $1.500 (866 F) |
| Essentiel / Starter | $1875.199 (1 081 990 F) | $18.000 (10 386 F) |
| Croissance / Pro | $3766.109 (2 173 045 F) | $45.000 (25 965 F) |
| Cabinet / Studio / Scale | $9061.050 (5 228 226 F) | $110.000 (63 470 F) |
| Bêta premium (offerte) | $901.374 (520 093 F) | $15.000 (8 655 F) |

## 6. Scénario cible : coûts après optimisation et prix recommandés

Les mêmes enveloppes, rejouées avec les leviers de la phase 1 du plan d’action (`config/cost-scenarios.ts`). Le prix recommandé est le plus bas qui tient R1 et R2 : le prix actuel quand il suffit, sinon le minimum arrondi. Une action qui suit la jauge garde un seul prix de base, multiplié par cran.

| Levier | Changement |
|---|---|
| **L1** · Rédacteurs sur DeepSeek V4 Flash | Les étapes de rédaction servies par Gemini 3.8 Flash passent sur DeepSeek V4 Flash (poids ouverts, licence MIT, sortie ~20× moins chère), après test A/B par `npm run ai:models`. |
| **L2** · Recherche web bornée | 6 résultats par recherche au lieu de 12, 2 recherches par section au plus au lieu de 3 (`SEARCH_RESULTS_PER_QUERY`, `MAX_SEARCH_QUERIES`). |
| **L3** · Cache du contexte iCode | Le préfixe stable du contexte (système, fichiers du projet) est envoyé en premier pour être lu depuis le cache d’OpenRouter : 60 % des jetons d’entrée au tarif « cache ». |
| **L4** · Visuel IA sur FLUX.2 | Le visuel IA quitte Gemini Image (0,077 $) pour FLUX.2 klein (0,0034 $), déjà utilisé partout ailleurs ; Gemini reste réservé aux mises en situation de la charte. |
| **L5** · Retouche scindée | « Révision » (1 cr) ne couvre plus que la retouche de texte ; la page réécrite par l’auteur devient « retouche de page » et l’import de document « analyse de document ». |

| Action | Cran | Coût typ. aujourd’hui → cible | Coût max aujourd’hui → cible | Prix actuel | Prix recommandé | Marge typique | Marge au plafond |
|---|---|---|---|---|---|---|---|
| Business plan complet | Low | 74 F → 46 F | 128 F → 86 F | 267 F | 267 F | 82 % | 62 % |
| Business plan complet | Medium | 74 F → 46 F | 128 F → 86 F | 267 F | 267 F | 82 % | 62 % |
| Business plan complet | High | 74 F → 46 F | 128 F → 86 F | 267 F | 267 F | 82 % | 62 % |
| Business plan complet | Ultra | 74 F → 46 F | 128 F → 86 F | 667 F | **267 F** | 82 % | 62 % |
| Business plan — nouvelle mise en page | Low | 7,8 F → 7,8 F | 21 F → 21 F | 200 F | 200 F | 96 % | 88 % |
| Business plan — nouvelle mise en page | Medium | 7,8 F → 7,8 F | 21 F → 21 F | 200 F | 200 F | 96 % | 88 % |
| Business plan — nouvelle mise en page | High | 7,8 F → 7,8 F | 21 F → 21 F | 200 F | 200 F | 96 % | 88 % |
| Business plan — nouvelle mise en page | Ultra | 7,8 F → 7,8 F | 21 F → 21 F | 200 F | 200 F | 96 % | 88 % |
| Pitch deck | Low | 7,1 F → 7,1 F | 16 F → 16 F | 133 F | 133 F | 95 % | 86 % |
| Pitch deck | Medium | 7,1 F → 7,1 F | 16 F → 16 F | 133 F | 133 F | 95 % | 86 % |
| Pitch deck | High | 7,1 F → 7,1 F | 16 F → 16 F | 133 F | 133 F | 95 % | 86 % |
| Pitch deck | Ultra | 7,1 F → 7,1 F | 16 F → 16 F | 533 F | **133 F** | 95 % | 86 % |
| Pitch deck — nouvelle mise en page | Low | 4,7 F → 4,7 F | 9,4 F → 9,4 F | 125 F | 125 F | 96 % | 91 % |
| Pitch deck — nouvelle mise en page | Medium | 4,7 F → 4,7 F | 9,4 F → 9,4 F | 125 F | 125 F | 96 % | 91 % |
| Pitch deck — nouvelle mise en page | High | 4,7 F → 4,7 F | 9,4 F → 9,4 F | 125 F | 125 F | 96 % | 91 % |
| Pitch deck — nouvelle mise en page | Ultra | 4,7 F → 4,7 F | 9,4 F → 9,4 F | 125 F | 125 F | 96 % | 91 % |
| Logo et charte graphique | Low | 22 F → 22 F | 47 F → 47 F | 200 F | 200 F | 89 % | 72 % |
| Logo et charte graphique | Medium | 22 F → 22 F | 47 F → 47 F | 200 F | 200 F | 89 % | 72 % |
| Logo et charte graphique | High | 22 F → 22 F | 47 F → 47 F | 200 F | 200 F | 89 % | 72 % |
| Logo et charte graphique | Ultra | 22 F → 22 F | 47 F → 47 F | 600 F | **200 F** | 89 % | 72 % |
| Kit juridique OHADA | — | 1,7 F → 1,7 F | 5,0 F → 5,0 F | 200 F | 200 F | 99 % | 97 % |
| Prévisions financières 3 ans | — | 0,6 F → 0,6 F | 5,9 F → 5,9 F | 133 F | 133 F | 100 % | 95 % |
| Manuel de procédures (feuille de route) | — | 2,4 F → 2,4 F | 7,2 F → 7,2 F | 0 F | 0 F | — | — |
| Stratégie de communication | — | 0,7 F → 0,7 F | 1,4 F → 1,4 F | 400 F | 400 F | 100 % | 100 % |
| Calendrier éditorial | — | 0,6 F → 0,6 F | 1,1 F → 1,1 F | 225 F | 225 F | 100 % | 99 % |
| Période de communication | — | 0,9 F → 0,9 F | 1,9 F → 1,9 F | 200 F | 200 F | 100 % | 99 % |
| Visuel / flyer | Low | 1,4 F → 1,4 F | 3,1 F → 3,1 F | 50 F | 50 F | 97 % | 93 % |
| Visuel / flyer | Medium | 1,4 F → 1,4 F | 3,1 F → 3,1 F | 50 F | 50 F | 97 % | 93 % |
| Visuel / flyer | High | 1,4 F → 1,4 F | 3,1 F → 3,1 F | 50 F | 50 F | 97 % | 93 % |
| Visuel / flyer | Ultra | 1,4 F → 1,4 F | 3,1 F → 3,1 F | 50 F | 50 F | 97 % | 93 % |
| Visuel 100 % généré par IA | Low | 2,4 F → 2,4 F | 2,6 F → 2,6 F | 50 F | 50 F | 95 % | 94 % |
| Visuel 100 % généré par IA | Medium | 2,4 F → 2,4 F | 2,6 F → 2,6 F | 50 F | 50 F | 95 % | 94 % |
| Visuel 100 % généré par IA | High | 2,4 F → 2,4 F | 2,6 F → 2,6 F | 50 F | 50 F | 95 % | 94 % |
| Visuel 100 % généré par IA | Ultra | 2,4 F → 2,4 F | 2,6 F → 2,6 F | 50 F | 50 F | 95 % | 94 % |
| Carrousel (jusqu’à 10 vues) | Low | 2,1 F → 2,1 F | 4,6 F → 4,6 F | 75 F | 75 F | 97 % | 93 % |
| Carrousel (jusqu’à 10 vues) | Medium | 2,1 F → 2,1 F | 4,6 F → 4,6 F | 75 F | 75 F | 97 % | 93 % |
| Carrousel (jusqu’à 10 vues) | High | 2,1 F → 2,1 F | 4,6 F → 4,6 F | 75 F | 75 F | 97 % | 93 % |
| Carrousel (jusqu’à 10 vues) | Ultra | 2,1 F → 2,1 F | 4,6 F → 4,6 F | 75 F | 75 F | 97 % | 93 % |
| Carte de visite | Low | 0,9 F → 0,9 F | 2,3 F → 2,3 F | 67 F | 67 F | 99 % | 96 % |
| Carte de visite | Medium | 0,9 F → 0,9 F | 2,3 F → 2,3 F | 67 F | 67 F | 99 % | 96 % |
| Carte de visite | High | 0,9 F → 0,9 F | 2,3 F → 2,3 F | 67 F | 67 F | 99 % | 96 % |
| Carte de visite | Ultra | 0,9 F → 0,9 F | 2,3 F → 2,3 F | 467 F | **67 F** | 99 % | 96 % |
| Vidéo motion design (15 s, 1 format, HD) | Low | 7,4 F → 7,4 F | 713 F → 713 F | 125 F | **840 F** | 99 % | 0 % |
| Vidéo motion design (15 s, 1 format, HD) | Medium | 7,4 F → 7,4 F | 713 F → 713 F | 125 F | **840 F** | 99 % | 0 % |
| Vidéo motion design (15 s, 1 format, HD) | High | 7,4 F → 7,4 F | 713 F → 713 F | 125 F | **840 F** | 99 % | 0 % |
| Vidéo motion design (15 s, 1 format, HD) | Ultra | 7,4 F → 7,4 F | 713 F → 713 F | 125 F | **840 F** | 99 % | 0 % |
| Vidéo — nouvel export | — | 0,0 F → 0,0 F | 1,5 F → 1,5 F | 50 F | 50 F | 100 % | 96 % |
| Clip vidéo IA (8 s) | — | 554 F → 554 F | 554 F → 554 F | 1500 F | **2290 F** | 75 % | 72 % |
| Retouche IA (révision) | — | 0,4 F → 0,2 F | 1,2 F → 0,5 F | 0 F | 0 F | — | — |
| Nouvelles palettes / polices | — | 0,2 F → 0,2 F | 0,5 F → 0,5 F | 50 F | 50 F | 100 % | 99 % |
| Relance de logos | — | 1,2 F → 1,2 F | 7,7 F → 7,7 F | 50 F | 50 F | 97 % | 82 % |
| Nouveaux logos depuis le panneau | — | 1,2 F → 1,2 F | 3,8 F → 3,8 F | 50 F | 50 F | 97 % | 91 % |
| Génération initiale d’une application (gratuite) | — | 1,6 F → 1,1 F | 10 F → 6,7 F | 0 F | 0 F | — | — |
| iCode — message / planification | — | 0,5 F → 0,3 F | 1,5 F → 0,9 F | 10 F | 10 F | 97 % | 90 % |
| iCode — build standard | — | 1,2 F → 0,7 F | 10 F → 6,1 F | 10 F | 10 F | 93 % | 28 % |
| iCode — action premium | — | 1,2 F → 0,7 F | 10 F → 6,1 F | 30 F | 30 F | 98 % | 76 % |
| iCode — image de site générée | — | 2,0 F → 2,0 F | 3,9 F → 3,9 F | 10 F | 10 F | 80 % | 54 % |
| iCode — clip vidéo de site (5-6 s) | — | 346 F → 346 F | 415 F → 415 F | 1000 F | **1430 F** | 75 % | 66 % |
| Retouche de page (page réécrite par l’auteur) *(nouvelle)* | — | 0,8 F → 0,8 F | 1,2 F → 1,2 F | — | **4 F** | 80 % | 65 % |
| Analyse de document importé (relevé, plan existant) *(nouvelle)* | — | 0,5 F → 0,5 F | 2,3 F → 2,3 F | — | **5 F** | 89 % | 45 % |
