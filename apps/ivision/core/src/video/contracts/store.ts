/**
 * Ce que le service vidéo demande à son hôte : lire une MARQUE et ranger ses VIDÉOS.
 *
 *   IDEM     un projet : sa charte, le contexte extrait par le module Communication, ses
 *            visuels et ses vidéos (`apps/api/.../Communication/video/idemVideoStore.ts`)
 *   iVision  une marque de l'utilisateur : scannée depuis son site, saisie, ou importée d'un
 *            projet IDEM (`apps/ivision/api/src/stores/video.store.ts`)
 *
 * Le service ne sait rien de MongoDB ni de la forme des projets : il ne voit que ce contrat.
 */
import type { BrandKit, BrandVoice } from '../../brand/brand-kit';
import type { MotionVideo, MusicMood, VideoObjective, VideoType } from './model';

export interface VideoBrandContext {
  brandName: string;
  /** Création sans charte : aucun nom ni logo à montrer (pas de scène de signature). */
  anonymous?: boolean;
  /** La charte (IDEM) ou la marque scannée (iVision). */
  branding: BrandKit | null;
  /** Ton, promesse, secteur, langue (jamais réextraits pour une vidéo). */
  voice: BrandVoice;
  /** Les visuels déjà faits pour la marque : leurs photos sont payées et à la charte. */
  visuals: { backgroundImageUrl?: string; createdAt?: string }[];
  /** Les vidéos de la marque (mémoire du projet : variété, nouveauté). */
  videos: MotionVideo[];
  /**
   * Les images PROPRES à la marque — captures de son site et de son produit, photos importées —
   * que les agents montrent quand la demande parle de l'interface ou du produit (avant : jamais
   * proposées, seulement un dernier recours). `note` : leur description, si l'hôte la garde.
   */
  media?: { url: string; kind?: 'screen' | 'photo'; note?: string }[];
  /** Le pays de la marque (ISO ou nom usuel) : il oriente l'axe de départ du film (plan qualité créative). */
  country?: string;
}

/** Ce qu'un contenu du calendrier éditorial apporte au brief (IDEM). */
export interface ContentBrief {
  message: string;
  details?: string;
  objective?: VideoObjective;
  type?: VideoType;
  /**
   * Le PLAN DE LA VIDÉO écrit avec le calendrier éditorial, mis en forme comme un brief de production (déroulé, ce
   * qu'on montre, ton de la narration, musique) : la demande entière transmise au moteur, que le directeur de création
   * complète au lieu de partir d'un angle de 280 signes.
   */
  request?: string;
  /** Voix off prévue par le plan (l'utilisateur peut l'avoir changée). */
  voice?: boolean;
  /** Le personnage de voix prévu (`audio/voice.ts#VOICE_PERSONAS`). */
  voicePersona?: string;
  musicMood?: MusicMood;
  /** Durée prévue (s). */
  durationSec?: number;
  /** Film « démo de l'app » prévu au calendrier : l'application à filmer (sinon la première du projet). */
  demoTarget?: import('../demo/types').DemoTarget;
}

export type VideoTier = 'mechanical' | 'writing' | 'reasoning';

export interface VideoStore {
  loadBrand(userId: string, projectId: string): Promise<VideoBrandContext | null>;
  listVideos(userId: string, projectId: string): Promise<MotionVideo[]>;
  saveVideo(userId: string, projectId: string, video: MotionVideo): Promise<void>;
  /** Modifie une vidéo à partir de son état EN BASE (et non d'une copie périmée). */
  mutateVideo(userId: string, projectId: string, videoId: string, mutate: (video: MotionVideo) => MotionVideo): Promise<MotionVideo | null>;
  removeVideo(userId: string, projectId: string, videoId: string): Promise<boolean>;
  /** Calendrier éditorial (IDEM) : le brief d'un contenu planifié. */
  briefFromContent?(userId: string, projectId: string, contentId: string): Promise<ContentBrief | null>;
  linkVideoToContent?(userId: string, projectId: string, contentId: string, videoId: string): Promise<void>;
  /** Les applications du projet que l'on peut filmer (films « démo de l'app ») : construites ou déployées par l'hôte. */
  demoTargets?(userId: string, projectId: string): Promise<import('../demo/types').DemoTarget[]>;
  /** Garde les descriptions des images de la marque (une seule lecture par la vision, par image). */
  saveMediaNotes?(userId: string, projectId: string, notes: Record<string, string>): Promise<void>;
  /** Les modèles de l'hôte : copie et agents, à l'étage que la jauge de créativité choisit. */
  /** `role` : le rôle logique de l'appel (`video.director`, `video.intent-classifier`), que l'hôte peut aiguiller. */
  runVideoTieredPrompt?(userId: string, system: string, user: string, tier: VideoTier, kind?: 'copy' | 'agents', role?: string): Promise<string>;
  runVideoCopyPrompt?(userId: string, system: string, user: string): Promise<string>;
  runVideoAgentPrompt?(userId: string, system: string, user: string): Promise<string>;
}
