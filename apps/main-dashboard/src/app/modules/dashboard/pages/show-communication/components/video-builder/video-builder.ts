import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { IdemLoaderComponent } from '@idem/shared-loader/angular';
import { CreativityLevel, creativityCost, DEFAULT_CREATIVITY } from '@idem/shared-models';
import { CreativityGateDirective } from '../../../../../../shared/components/creativity-picker/creativity-gate';
import { MOTION_LANGUAGES, MotionLanguage, MotionVideoService, PRODUCTION_MODES, ProductionMode, VIDEO_GOALS, VideoDemoRequest, VideoGoal, VideoInterpretation, VideoIntentOverride } from '../../../../services/ai-agents/motion-video.service';
import { VideoComposing, VideoProgressState } from '../video-composing/video-composing';
import {
  DemoTarget,
  MotionVideo,
  MusicMood,
  priceVideo,
  VideoDuration,
  VideoFormat,
  VideoMediaAsset,
  VideoMediaKind,
  VideoOptions,
  VideoQuality,
  VideoScope,
  VideoType,
} from '../../../../models/motion-video.model';
import { WriteOnlyDirective } from '../../../../../team/directives/write-only.directive';

/** La forme réelle de chaque format, et où on le publie. */
const FORMATS: { id: VideoFormat; ratio: string; icons: string[] }[] = [
  { id: 'story', ratio: '9 / 16', icons: ['pi pi-whatsapp', 'pi pi-instagram', 'pi pi-tiktok'] },
  { id: 'square', ratio: '1 / 1', icons: ['pi pi-instagram', 'pi pi-facebook'] },
  { id: 'portrait', ratio: '4 / 5', icons: ['pi pi-instagram', 'pi pi-facebook'] },
  { id: 'landscape', ratio: '16 / 9', icons: ['pi pi-youtube', 'pi pi-linkedin', 'pi pi-globe'] },
];

const MOODS: { id: MusicMood; icon: string }[] = [
  { id: 'auto', icon: 'pi pi-sparkles' },
  { id: 'upbeat', icon: 'pi pi-bolt' },
  { id: 'afro', icon: 'pi pi-sun' },
  { id: 'calm', icon: 'pi pi-moon' },
  { id: 'epic', icon: 'pi pi-star' },
  { id: 'corporate', icon: 'pi pi-briefcase' },
  { id: 'none', icon: 'pi pi-volume-off' },
];

/** Ce que la vidéo sait utiliser (photos et clips), en un seul bouton « joindre ». */
const MEDIA_ACCEPT = 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm';
const MEDIA_ICON: Record<VideoMediaKind, string> = {
  image: 'pi pi-image',
  video: 'pi pi-video',
};

const MAX_MEDIA = 8;
const EXAMPLES = ['ex1', 'ex2', 'ex3'];

/**
 * Créer une vidéo en DEUX temps.
 *
 * 1. Décrire : un espace de discussion. L'utilisateur dit ce qu'il veut, avec ses
 *    mots, et joint ses médias. Le modèle choisit le type de vidéo — ou en combine
 *    plusieurs, une partie en 3D, une autre en clips… — d'après la demande.
 * 2. Configurer : où la publier, combien de temps, quelle qualité, quelle musique.
 *    Le reste (effets, voix, banques d'images) est replié : les bons réglages sont
 *    déjà posés. Le prix se met à jour en direct.
 *
 * La vidéo est ensuite conçue par l'IA (concept, storyboard) et chaque scène est assemblée par
 * le code depuis le catalogue (HTML + GSAP) : aucune mise en page n'est choisie à l'avance.
 */
@Component({
  selector: 'app-video-builder',
  imports: [WriteOnlyDirective, FormsModule, TranslateModule, IdemLoaderComponent, VideoComposing, CreativityGateDirective],
  templateUrl: './video-builder.html',
  styleUrl: './video-builder.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VideoBuilder {
  private readonly videos = inject(MotionVideoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);

  readonly projectId = input.required<string>();
  readonly options = input.required<VideoOptions>();

  readonly created = output<MotionVideo>();
  readonly cancelled = output<void>();
  readonly failed = output<string>();
  readonly needsCredits = output<{ cost: number; balance: number }>();

  protected readonly formatChoices = FORMATS;
  protected readonly moods = MOODS;
  protected readonly qualities: VideoQuality[] = ['standard', 'hd', 'premium'];
  protected readonly mediaAccept = MEDIA_ACCEPT;
  protected readonly mediaIcon = MEDIA_ICON;
  protected readonly examples = EXAMPLES;
  protected readonly maxMedia = MAX_MEDIA;

  protected readonly step = signal<1 | 2>(1);
  protected readonly request = signal('');
  protected readonly media = signal<VideoMediaAsset[]>([]);
  protected readonly uploading = signal(false);
  /**
   * Plus de type à choisir (plan directeur) : l'objectif, la matière et le mouvement sont lus dans la demande
   * et les médias, puis montrés à l'étape 2 où l'utilisateur peut les corriger.
   */
  protected readonly type = signal<VideoType | 'auto'>('auto');

  protected readonly duration = signal<VideoDuration>(15);
  protected readonly formats = signal<VideoFormat[]>(['story']);
  protected readonly quality = signal<VideoQuality>('hd');
  protected readonly mood = signal<MusicMood>('auto');
  protected readonly sfx = signal(true);
  /** Voix off : choisie par l'utilisateur, jamais imposée. */
  protected readonly voice = signal(false);
  protected readonly allowStock = signal(true);
  protected readonly allowGenerate = signal(true);
  protected readonly showMore = signal(false);

  // ── L'interprétation (request/intent.ts) : lue par le serveur en passant à l'étape 2, corrigeable. ──
  protected readonly goals = VIDEO_GOALS;
  protected readonly productionModes = PRODUCTION_MODES.filter((m) => m !== 'hybrid');
  protected readonly motionLanguages = MOTION_LANGUAGES;
  protected readonly interpretation = signal<VideoInterpretation | null>(null);
  protected readonly interpreting = signal(false);
  protected readonly correcting = signal(false);
  /** Les corrections de l'utilisateur (objectif, matière, mouvement) : elles l'emportent sur la lecture. */
  protected readonly override = signal<VideoIntentOverride>({});
  /** La réponse à la question de clarification, si le serveur en a posé une. */
  protected readonly answer = signal<string | null>(null);
  protected readonly shownGoal = computed<VideoGoal | undefined>(() => this.override().objective ?? this.interpretation()?.intent.objective);
  protected readonly shownMode = computed<ProductionMode | undefined>(() => (this.override().productionModes ?? this.interpretation()?.intent.productionModes)?.find((m) => m !== 'hybrid'));
  protected readonly shownMotion = computed<MotionLanguage | undefined>(() => (this.override().motionDirection ?? this.interpretation()?.intent.motionDirection)?.[0]);
  protected readonly corrected = computed(() => Object.keys(this.override()).length > 0);

  // ── Démo de l'app : l'application du projet (ou une adresse) filmée écran par écran. ──
  /** Allumée par l'utilisateur, ou par l'agent qui a lu une démo de l'application dans la demande. */
  protected readonly demoOn = signal(false);
  protected readonly demoTargets = signal<DemoTarget[]>([]);
  /** L'adresse de l'application choisie parmi celles du projet, ou `other` (une adresse saisie). */
  protected readonly demoChoice = signal<string>('');
  protected readonly demoUrl = signal('');
  protected readonly demoConsent = signal(false);
  protected readonly demoDevice = signal<'desktop' | 'mobile'>('desktop');
  protected readonly demoLoginOpen = signal(false);
  /** Le compte de démo : envoyé une fois avec la création, effacé d'ici aussitôt. */
  protected readonly demoUser = signal('');
  protected readonly demoPass = signal('');
  protected readonly demoLoginUrl = signal('');
  private demoTargetsLoaded = false;
  protected readonly demoOther = computed(() => this.demoChoice() === 'other' || !this.demoTargets().length);
  protected readonly demoReady = computed(() => {
    if (!this.demoOn()) return true;
    if (!this.demoOther()) return Boolean(this.demoChoice());
    return /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(this.demoUrl().trim()) && this.demoConsent();
  });
  /** La famille envoyée : la démo de l'app quand elle est allumée (son prix est plus élevé). */
  protected readonly effectiveType = computed<VideoType | 'auto'>(() => (this.demoOn() ? 'appdemo' : this.type()));

  protected readonly busy = signal(false);
  /** Étapes réelles reçues du serveur pendant la création. */
  protected readonly progress = signal<VideoProgressState>({});

  protected readonly durations = computed<VideoDuration[]>(() => this.options().pricing.durations);

  protected readonly scope = computed<VideoScope>(() => ({
    durationSec: this.duration(),
    formats: this.formats(),
    quality: this.quality(),
  }));
  /** Prix du périmètre (cran Low / Medium), puis celui du cran de créativité choisi. */
  protected readonly basePrice = computed(() => priceVideo(this.options().pricing, this.scope(), this.effectiveType()));
  protected readonly creativity = signal<CreativityLevel>(DEFAULT_CREATIVITY);
  protected readonly price = computed(() => creativityCost(this.basePrice(), this.creativity()));

  protected readonly canNext = computed(() => this.request().trim().length >= 8 && !this.uploading() && !this.enhancing());

  /** « Améliorer ma demande » : la version d'avant reste à un clic. */
  protected readonly enhancing = signal(false);
  protected readonly previousRequest = signal<string | null>(null);
  protected readonly canEnhance = computed(() => this.request().trim().length >= 3 && !this.enhancing());
  protected readonly canSubmit = computed(() => this.formats().length > 0 && !this.busy() && this.demoReady());

  // ── 1. Décrire ───────────────────────────────────────────────────────────

  protected useExample(key: string): void {
    this.request.set(this.translate.instant(`dashboard.showCommunication.video.builder.chat.examples.${key}`));
  }

  protected enhance(): void {
    if (!this.canEnhance()) return;
    const before = this.request();
    this.enhancing.set(true);
    this.videos
      .enhanceRequest(this.projectId(), before.trim(), this.media())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ prompt }) => {
          this.enhancing.set(false);
          if (prompt && prompt.trim() !== before.trim()) {
            this.previousRequest.set(before);
            this.request.set(prompt);
          }
        },
        error: () => {
          this.enhancing.set(false);
          this.failed.emit('dashboard.showCommunication.video.errors.enhance');
        },
      });
  }

  protected restoreRequest(): void {
    const before = this.previousRequest();
    if (before == null) return;
    this.request.set(before);
    this.previousRequest.set(null);
  }

  protected onFiles(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const files = Array.from(inputEl.files || []).slice(0, MAX_MEDIA - this.media().length);
    inputEl.value = '';
    if (!files.length) return;
    this.uploading.set(true);
    this.videos
      .uploadMedia(this.projectId(), files)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ assets }) => {
          this.media.update((list) => [...list, ...assets].slice(0, MAX_MEDIA));
          this.uploading.set(false);
        },
        error: () => {
          this.uploading.set(false);
          this.failed.emit('dashboard.showCommunication.video.errors.upload');
        },
      });
  }

  protected removeMedia(id: string): void {
    this.media.update((list) => list.filter((m) => m.id !== id));
  }

  protected next(): void {
    if (!this.canNext()) return;
    this.step.set(2);
    this.interpret();
    this.loadDemoTargets();
  }

  /** Les applications du projet (une fois) : la première est choisie d'office. */
  private loadDemoTargets(): void {
    if (this.demoTargetsLoaded) return;
    this.demoTargetsLoaded = true;
    this.videos
      .demoTargets(this.projectId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ targets }) => {
          this.demoTargets.set(targets);
          if (targets.length && !this.demoChoice()) this.demoChoice.set(targets[0].url);
        },
        error: () => this.demoTargets.set([]),
      });
  }

  protected setDemo(on: boolean): void {
    this.demoOn.set(on);
    // Une démo se comprend mieux racontée : la voix off s'allume avec elle (l'utilisateur peut l'éteindre).
    if (on) this.voice.set(true);
  }

  /** La démo telle qu'envoyée au serveur (le compte n'y figure qu'une fois, puis il est effacé ici). */
  private demoRequest(): VideoDemoRequest | undefined {
    if (!this.demoOn()) return undefined;
    const target = this.demoOther() ? undefined : this.demoTargets().find((t) => t.url === this.demoChoice());
    const login = this.demoLoginOpen() && this.demoUser().trim() && this.demoPass() ? { username: this.demoUser().trim(), password: this.demoPass(), ...(this.demoLoginUrl().trim() ? { loginUrl: this.demoLoginUrl().trim() } : {}) } : undefined;
    return target
      ? { source: 'idem-app', url: target.url, device: this.demoDevice(), ...(login ? { login } : {}) }
      : { source: 'url', url: this.demoUrl().trim(), device: this.demoDevice(), consent: this.demoConsent(), ...(login ? { login } : {}) };
  }

  /** La demande relue par le serveur (gratuit) : trois étiquettes, une phrase, et la question si une décision manque. */
  private interpret(): void {
    const text = this.request().trim();
    this.interpreting.set(true);
    this.override.set({});
    this.answer.set(null);
    this.correcting.set(false);
    this.videos
      .interpret(this.projectId(), { brief: { message: text.slice(0, 400), details: text.length > 400 ? text.slice(0, 800) : undefined, request: text, media: this.media() }, type: this.type(), creativity: this.creativity() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.interpretation.set(result);
          this.interpreting.set(false);
          // L'agent a lu une démo de l'application du projet : elle est proposée, déjà allumée.
          if (result.intent.appDemo && !this.demoOn()) this.setDemo(true);
        },
        // Sans interprétation, la création reste possible : le serveur relira la demande.
        error: () => {
          this.interpretation.set(null);
          this.interpreting.set(false);
        },
      });
  }

  protected setGoal(value: string): void {
    this.override.update((o) => ({ ...o, objective: value as VideoGoal }));
  }

  protected setMode(value: string): void {
    this.override.update((o) => ({ ...o, productionModes: [value as ProductionMode] }));
  }

  protected setMotion(value: string): void {
    this.override.update((o) => ({ ...o, motionDirection: [value as MotionLanguage] }));
  }

  protected back(): void {
    if (this.step() === 1) this.cancelled.emit();
    else this.step.set(1);
  }

  // ── 2. Configurer ────────────────────────────────────────────────────────

  protected toggleFormat(format: VideoFormat): void {
    const current = this.formats();
    if (current.includes(format)) {
      // Au moins un format : on ne retire pas le dernier.
      if (current.length > 1) this.formats.set(current.filter((f) => f !== format));
    } else {
      this.formats.set([...current, format]);
    }
  }

  protected submit(): void {
    if (!this.canSubmit()) return;
    // Une demande longue : la première phrase sert de message, le tout de détails.
    const text = this.request().trim();
    const message = text.length <= 400 ? text : text.slice(0, 400).replace(/\s+\S*$/, '');
    this.busy.set(true);
    this.progress.set({});
    let finished = false;
    const demo = this.demoRequest();
    // Le mot de passe ne reste pas dans la page une fois parti.
    this.demoPass.set('');
    this.videos
      .createStream(this.projectId(), {
        brief: {
          message,
          details: text.length > message.length ? text.slice(0, 800) : undefined,
          // La demande en entier : un scénario écrit scène par scène est suivi mot pour mot.
          request: text,
          musicMood: this.mood(),
          media: this.media(),
          allowStock: this.allowStock(),
          allowGenerate: this.allowGenerate(),
          sfx: this.sfx(),
          voice: this.voice(),
        },
        scope: this.scope(),
        type: this.effectiveType(),
        creativity: this.creativity(),
        ...(demo ? { demo } : {}),
        ...(this.corrected() ? { intent: this.override() } : {}),
        ...(this.answer() && this.interpretation()?.clarification ? { clarification: { id: this.interpretation()!.clarification!.id, option: this.answer()! } } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (event) => {
          if (event.type === 'progress') {
            const scene = event.stage === 'code' ? event.data?.scene : undefined;
            this.progress.update((p) => ({
              ...p,
              [event.stage]: { state: event.state, data: event.data },
              // La frise s'allume scène par scène, au fil de l'écriture de leur code.
              ...(scene ? { authored: { ...(p.authored ?? {}), [scene]: event.data?.ok !== false } } : {}),
            }));
          } else if (event.type === 'complete') {
            finished = true;
            this.busy.set(false);
            this.created.emit(event.video);
          } else {
            finished = true;
            this.busy.set(false);
            if (event.status === 402) {
              this.needsCredits.emit({ cost: event.cost ?? this.price(), balance: event.balance ?? 0 });
              return;
            }
            this.failed.emit(event.error === 'model_unavailable' ? 'dashboard.showCommunication.video.errors.modelUnavailable' : 'dashboard.showCommunication.video.errors.create');
          }
        },
        complete: () => {
          // Flux coupé sans conclusion (réseau) : on le dit plutôt que de laisser tourner.
          if (!finished) {
            this.busy.set(false);
            this.failed.emit('dashboard.showCommunication.video.errors.create');
          }
        },
      });
  }
}
