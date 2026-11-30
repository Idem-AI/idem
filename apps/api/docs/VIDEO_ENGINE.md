# Le moteur vidéo — HyperFrames

> Toute vidéo motion design d'IDEM et d'iVision est rendue par **HyperFrames** (Apache 2.0, `@hyperframes/producer`) :
> chaque scène est une page HTML Tailwind animée par GSAP, assemblée par le code. Motion Canvas (le moteur précédent,
> un programme d'animation écrit par l'IA et compilé en TSX) a été retiré le 20 novembre 2026 : HyperFrames en est
> depuis le seul et unique moteur, plus de repli, plus d'auteur de programmes.

## Le compositeur de films

Les scènes HTML d'un film viennent d'un **compositeur** interchangeable, le module `apps/ivision/core/src/video/catalog/`
(`composeFilmFromCatalog`, `reassembleFilm`, `nextSceneConfig`, `reviseSceneConfig`). L'édition communautaire en fournit
un, simple et lisible : chaque scène pose ses textes et son premier média à la charte de la marque, une courte
chorégraphie GSAP les fait entrer, et « une autre version » d'une scène passe à l'autre mise en page. Aucun appel de
modèle. Le contrat d'une scène : un HTML avec `{{text.<clé>}}`, `{{media.<id>}}`, `{{logo}}`, et un script qui reçoit
`tl` (timeline GSAP), `root` (la scène) et `D` (sa durée).

## Le pipeline, en amont de la composition

| Étape | Fichier | Rôle de modèle | Ce qu'elle produit |
| --- | --- | --- | --- |
| Directeur de création | `request/enhance.ts` | étage « rédaction » (`video.brief`) | **seulement** sur « Améliorer ma demande » ou `IDEM_VIDEO_AUTO_BRIEF=1` (22/11/2026) : la demande devient un **brief de production** ; à la création, le storyboard en tient lieu |
| Compréhension | `request/request.ts`, `request/intent.ts` | `video.reader`, `video.intent-classifier` | `RequestSpec` : langue, scénario **mot pour mot**, voix écrite, durée, format, interdits |
| Direction | `director/concept.agent.ts` | `video.concept` | **seulement** avec `IDEM_VIDEO_CONCEPT=1` (22/11/2026) ; sinon le storyboard l'écrit |
| Storyboard (appel unique) | `director/storyboard.agent.ts` | `video.planner` | titre, concept, **direction nommée** (jamais celle de la vidéo précédente), musique, narrateur ; par scène : durée, **rôle**, **énergie 1–5**, sujet montré, textes exacts, médias, voix |
| Plan du film | `composition.ts#planFilm`, `motion-compiler/src/design/` | — | système de design du film (direction, couleur, typographie, énergie), coutures entre scènes, sons de transition planifiés, coupes calées sur la musique |
| Médias | `assets/sourcing.ts`, `assets/prepare.ts`, `assets/lottie.ts`, `assets/demo.ts` | (FLUX.2 → Veo 3.1, puis banques libres ; `video.planner` pour une démo) | imports, captures de la marque, animations, écrans de démo ; puis **préparation** |
| Musique, sons | `audio/music.ts`, `audio/beats.ts`, `audio/sfx.ts` | — | piste libre, **grille des temps** (BeatRoot), extrait calé sur les phrases ; prises d'effets variées |
| Voix | `audio/voice.ts`, `audio/align.ts` | — (voix de l'hôte) | narration traitée (compresseur, de-esser), **mots datés** pour les sous-titres |
| Composition | `catalog/` (compositeur) | selon le compositeur | scènes HTML + chorégraphie (voir plus haut) |
| Autocorrection | `motionVideo.service.ts#repairHtmlScenes` | — | une scène qui plante passe à une autre composition (sans modèle), pour tout le film |
| Finition | `rendering/hyperframes/render.ts`, `rendering/ffmpeg.ts` | — | flou de mouvement, mixage à deux passes |

L'orchestrateur est `motionVideo.service.ts` ; les appels passent tous par `agents.ts#callFilmModel` (rôle logique +
cran → modèle sur l'**échelle** du rôle, `apps/api/api/config/ai-models.config.ts`).

### Ce que le code garantit sans toucher à la création

- les durées font la durée achetée ; un **scénario écrit par l'utilisateur** garde ses scènes, ses textes et sa voix
  mot pour mot ; un nombre, une date ou une adresse absents de la demande ne s'affichent pas (`request/facts.ts`) ;
- les médias cités existent, les médias à produire tiennent dans les plafonds ;
- chaque écart est **dit** (`film.fidelity.notes`, dans la langue de la vidéo).

## Le système de design du film (`packages/motion-compiler/src/design/`)

Calculé une fois par film (`buildFilmDesign`), résolu par scène et par format (`resolveSceneDesign`) ; c'est tout ce
qui reste de l'ancien `@idem/motion-compiler` après le retrait de Motion Canvas (le langage de mouvement et son
compilateur) :

| Couche | Fichier | Contenu |
| --- | --- | --- |
| Directions | `directions.ts` | 6 directions nommées (`editorial`, `tech`, `minimal`, `organic`, `playful`, `bold`), toutes sur **surface claire** |
| Couleurs | `color.ts` | rôles dérivés de la marque par **Material Color Utilities** (HCT) et **Leonardo** (contraste visé) |
| Typographie | `typography.ts` | échelle modulaire par format, métriques **Capsize**, coupure des lignes **Knuth-Plass** |
| Mouvement | `motion.ts` | jetons de durée et de courbe, décalages, vitesse par énergie, **temps de lecture** |
| Film | `film.ts` | squelette produit en 8 temps, arc d'énergie à un seul pic, coutures, sons de transition planifiés |
| Zones sûres | `safezones.ts` | marges des plateformes (interface d'Instagram, TikTok…) par format |
| Étalonnage | `grade.ts` | LUT commune du film par direction (portée de HyperFrames `cube-build.mjs`, Apache-2.0), grain, vignette |

## Les médias préparés (`assets/prepare.ts`, `assets/lottie.ts`, `assets/demo.ts`)

Avant l'assemblage des scènes, chaque image ou clip est préparé par le code :

- **point d'intérêt par format** (smartcrop) et **zone calme** où poser un texte (densité de contours, loin du sujet) ;
- **teintes dominantes** (k-moyennes) ;
- un clip : extrait **sans coupe ni image figée ni noir** (ffmpeg `freezedetect`, `blackdetect`, `scdet`) ;
- **étalonnage commun** du film (LUT de la direction, grain, vignette ; copie étalonnée, original gardé) — jamais pour
  une capture d'interface ni un clip transparent.

**Lottie.** Un import `.json` / `.lottie` est rendu **image par image** par dotLottie-web (`setFrame`, dans le
Chromium du moteur, réseau fermé) en **WebM VP9 transparent** : il devient un clip comme les autres, posé entier
(`transparent`, jamais rogné). Une petite sélection interne, dessinée en code (`motion/lottie-library/`, générée par
`npm run lottie:library` : coche, éclat, flèche, soulignement), est recolorée à la couleur de la marque et proposée au
storyboard comme média (`VIDEO_LOTTIE_LIBRARY=off` la retire).

**Démo produit scriptée.** `input.demo = { url, goal?, device? }` : la **carte** des éléments actionnables visibles de
la page est relevée (jamais un champ mot de passe), un agent (`video.planner`, sortie structurée) écrit au plus
6 étapes (montrer, cliquer, écrire, défiler), le code les joue et capture l'écran **avant** chaque action avec le
**point** de l'action, puis l'écran d'arrivée. Garde réseau des rendus (aucune adresse privée).

## Le rendu (`rendering/`)

| Fichier | Rôle |
| --- | --- |
| `rendering/hyperframes/composition.ts` | une page HTML pour le film entier (toutes les scènes, timeline GSAP maîtresse) |
| `rendering/hyperframes/render.ts` | `@hyperframes/producer` (Chrome sans interface + FFmpeg) → MP4 muet + affiche |
| `rendering/hyperframes/probe.ts` | contrôle réel (chaque scène exécutée, défauts d'affichage, vignettes) |
| `rendering/runner.ts` | Chromium partagé (`filmBrowser`, aussi prêté au rendu Lottie et aux démos) ; médias distants téléchargés une fois, mis en cache |
| `rendering/ffmpeg.ts` | mixage audio (musique, voix, effets), affiche, `probe` |
| `rendering/formats.ts` | composition fixe : story 1080×1920, carré 1080×1080, portrait 1080×1350, paysage 1920×1080 |

## La finition à l'export

| Étape | Réglage |
| --- | --- |
| **Coupes sur la musique** | les coupes sont rapprochées du temps le plus proche (`VIDEO_SNAP_CUTS=off`), l'extrait de musique finit sur une fin de phrase musicale (fondu court) |
| **Voix** | compresseur et de-esser ; la musique s'efface sous la voix (`sidechaincompress` 8:1), les effets un peu (2,5:1) |
| **Effets** | moins nombreux, sur les temps ; plusieurs **prises** par sorte, tournées pour ne jamais répéter le même son |
| **Volume** | `loudnorm` en **deux passes** (mesure puis application linéaire, sans pompage) : −14 LUFS, crête −1,5 dBTP |

## Retouches et export

`MotionVideoService.updateVideo(patch)` (`sanitizeVideoPatch` valide le corps HTTP, IDEM et iVision) — tout passe par
le compositeur :

| Champ | Effet |
| --- | --- |
| `texts`, `images` | données des scènes (clés), jamais besoin de réassembler |
| `visual` | `{ s2: "plus lent" }` ou `{ all: … }` : le compositeur revoit la scène (`reviseSceneConfig`) |
| `fix` | correction volontaire d'une scène en erreur (autre composition, sans modèle) |
| `regenerate` | nouvelle version d'une scène (`nextSceneConfig`) |
| `voice`, `voiceLines`, `captions` | voix off, lignes, sous-titres |
| `musicMood`, `musicTrackId`, `sfx`, `scope` | musique, effets, périmètre |

`reviseFromText` lit une retouche écrite. L'export est refusé tant qu'une scène est en erreur (`scene_errors`).

## Contrôles (gratuits sauf mention)

| Commande | Ce qu'elle prouve |
| --- | --- |
| `npm run check:request` (apps/ivision/core) | la demande lue en entier, la langue de la demande, le storyboard tenu au scénario, les médias, une vidéo créée de bout en bout |
| `npm run check:lottie` (apps/ivision/core) | Lottie → WebM transparent, recoloration, import refusé si ce n'est pas une animation |
| `npm run check:demo` (apps/ivision/core) | carte de page, agent simulé, parcours réel |
| `npm run check:brief` (apps/ivision/core) | directeur de création (agent simulé) : brief lu comme un brief, faits gardés, voix de l'utilisateur ; narration à ton constant |
| `npm run check:comm` (apps/api) | périodes du calendrier, et le plan des vidéos : nettoyage, mise en forme de la demande |
| `npm run check:roles` (apps/api) | les échelles de modèles et les nouveaux rôles |
| `npm run check:spoken` (apps/ivision/core) | l'écrit et le dit : nombres, prix, %, heures, téléphones, adresses en toutes lettres (fr/en), `{écrit|dit}` |
| `npm run check:sfx-bank` (apps/ivision/core) | la banque Earshot lue si elle existe, trois prises de synthèse sinon |
| `npm run check:generated-audio` (apps/ivision/core) | adaptateurs ACE-Step / MMAudio contre un faux serveur local : éteints par défaut, cache, refus d'une réponse qui n'est pas un son, bruitage mixé à son instant |
| `npm run bench:renderers` (apps/ivision/core) | HyperFrames contre Kinetograph (si installé) sur le même film : temps, SSIM, planche dans `tmp/bench-renderers/` |
| `npm run typecheck` (apps/ivision/core) | Node et navigateur |

## La voix off

| Composant | Choix | Détail |
| --- | --- | --- |
| Moteur TTS | **Kokoro** (défaut) ou **serveur Qwen3-TTS** | sélectionné dans les réglages ou par `input.voice` |
| Traitement | Compresseur + de-esser | Dynamics appliqués côté `audio/voice.ts` |
| Calage | `audio/align.ts` → mots datés | timestamps exacts des mots pour les sous-titres et le snapping des coupes |
| Mixage | Sidechain 8:1 sous la voix, 2.5:1 sous les effets | la musique s'efface, les effets reculent |
| Sous-titres | `captions` : calés sur les timestamps des mots | activés à l'export, style personnalisable |

La piste de voix traite la narration telle qu'elle a été écrite dans le storyboard ; le ton est **unique dans toute la
vidéo** (un seul timbre, pas de changement de voix par scène).

## Les médias générés

| Support | Modèle primaire | Repli 1 | Repli 2 |
| --- | --- | --- | --- |
| Image fixe | FLUX.2 | — | Pexels (libre) après 3 essais échoués |
| Clip vidéo | Seedance | — | Pexels clip libre après 3 essais |
| Animation Lottie | Bibliothèque interne recolorée | — | — |

Le code tente **3 fois** la génération avant de basculer sur Pexels ; les médias Pexels sont automatiquement filtrés
(licence, pertinence, résolution). Un storyboard initialement vide reçoit des images par défaut issues de Pexels si
aucune génération n'aboutit.

## Les vidéos de l'ancien moteur

Une vidéo sans `film` (créée avant le 14 octobre 2026) est marquée `legacy` : ses MP4 se téléchargent, elle ne se
prévisualise ni ne se retouche plus (`legacy_video`).
