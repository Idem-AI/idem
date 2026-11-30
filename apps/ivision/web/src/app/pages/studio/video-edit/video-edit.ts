import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { IdemLoaderComponent } from '@idem/shared-loader/angular';
import { IdemVideoEditorComponent, IdemVideoFormatPickerComponent } from '@idem/shared-video-editor/angular';
import { editorScenes, revisePatch, SceneAction } from '@idem/shared-video-editor';
import { Subscription, timer } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiService } from '../../../core/api.service';
import { LanguageService } from '../../../core/language.service';
import { MotionVideo, VideoRender } from '../../../core/models';
import { StudioState } from '../../../core/studio.state';
import { Illustration } from '../../../shared/components/illustration';

const RATIOS: Record<string, number> = { story: 9 / 16, square: 1, portrait: 4 / 5, landscape: 16 / 9 };
const FORMATS = ['story', 'square', 'portrait', 'landscape'];
const QUALITIES = ['standard', 'hd', 'premium'];
const MOODS = ['auto', 'upbeat', 'afro', 'calm', 'epic', 'corporate', 'none'];

/** Où en est le MP4 d'un format (voir `stateOf`). */
export type FileState = 'ready' | 'prepared' | 'working' | 'preparing' | 'outdated' | 'none';

/** Ce que l'aperçu montre (minutage, code des scènes) : s'il change après une retouche, l'aperçu est recomposé. */
const timing = (v: MotionVideo | null) => (v?.film?.scenes ?? []).map((s) => `${s.key}:${s.start}:${s.duration}:${s.code?.length ?? 0}:${s.html?.length ?? 0}:${s.author?.at ?? ''}`).join('|');

/**
 * Retoucher une vidéo : l'éditeur partagé avec IDEM (aperçu HyperFrames, textes en direct, et
 * demandes de réécriture d'une scène par l'IA), la musique, les effets sonores, la voix, et l'export
 * MP4 (le premier inclus dans le prix de la vidéo). Une scène en erreur se corrige avant l'export.
 */
import { CreditsPipe } from '@idem/shared-promotions/angular';
@Component({
  selector: 'iv-video-edit',
  imports: [RouterLink, TranslateModule, CreditsPipe, IdemLoaderComponent, IdemVideoEditorComponent, IdemVideoFormatPickerComponent, Illustration],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-edit.html',
  styles: `
    /* Le tiroir des réglages glisse sur une courbe douce à l'ouverture comme à la fermeture ; le voile se fond. */
    .ve-drawer { animation: ve-slide-in 0.45s cubic-bezier(0.32, 0.72, 0, 1) both; will-change: transform; }
    .ve-drawer-backdrop { animation: ve-fade-in 0.35s ease-out both; }
    .ve-drawer-wrap.is-leaving .ve-drawer { animation: ve-slide-out 0.3s cubic-bezier(0.4, 0, 1, 1) both; }
    .ve-drawer-wrap.is-leaving .ve-drawer-backdrop { animation: ve-fade-out 0.3s ease-in both; }
    @keyframes ve-slide-in { from { transform: translateX(100%); opacity: 0.6; } to { transform: none; opacity: 1; } }
    @keyframes ve-slide-out { from { transform: none; opacity: 1; } to { transform: translateX(100%); opacity: 0.6; } }
    @keyframes ve-fade-in { from { opacity: 0; } to { opacity: 1; } }
    @keyframes ve-fade-out { from { opacity: 1; } to { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .ve-drawer, .ve-drawer-backdrop, .ve-drawer-wrap.is-leaving .ve-drawer, .ve-drawer-wrap.is-leaving .ve-drawer-backdrop { animation-duration: 0.01ms; } }
  `,
})
export class VideoEditPage {
  private readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly studio = inject(StudioState);
  protected readonly language = inject(LanguageService);
  protected readonly accountUrl = `${environment.services.dashboard.url}/account`;

  readonly brandId = input.required<string>();
  readonly videoId = input.required<string>();
  private readonly editor = viewChild(IdemVideoEditorComponent);

  protected readonly video = signal<MotionVideo | null>(null);
  protected readonly html = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly previewFormat = signal('story');
  protected readonly saving = signal<string | null>(null);
  /** Format en cours de téléchargement (le fichier est enregistré, jamais ouvert). */
  protected readonly downloading = signal<string | null>(null);
  protected readonly saved = signal(false);
  protected readonly exportFormats = signal<string[]>([]);
  protected readonly exportQuality = signal('hd');
  protected readonly exportPrice = signal<number | null>(null);
  protected readonly exporting = signal(false);
  protected readonly needCredits = signal(false);
  /** L'onglet ouvert sous l'aperçu. */
  protected readonly tab = signal<'sound' | 'files'>('sound');
  /** Le tiroir des réglages (son, fichiers). */
  protected readonly settingsOpen = signal(false);
  /** Le tiroir glisse hors de l'écran avant de disparaître. */
  protected readonly drawerLeaving = signal(false);
  /** Prix d'un téléchargement par format (0 = inclus), lu sur le serveur. */
  protected readonly prices = signal<Record<string, number>>({});
  /** Le format attendu : il s'enregistre tout seul dès qu'il est prêt. */
  protected readonly pending = signal<string | null>(null);
  private replacing: string | null = null;
  private waitTimer: Subscription | null = null;

  protected readonly formats = FORMATS;
  protected readonly qualities = QUALITIES;
  protected readonly moods = MOODS;
  protected readonly ratio = computed(() => RATIOS[this.previewFormat()] ?? 9 / 16);
  protected readonly scenes = computed(() => editorScenes(this.video()));
  protected readonly broken = computed(() => this.scenes().filter((s) => s.status === 'error').length);
  /** Les scènes que l'IA réécrit. */
  protected readonly rewriting = signal<string[]>([]);
  protected readonly renders = computed(() => (this.video()?.renders ?? []).filter((r) => r.status === 'done' && r.url && !r.prerender));
  protected readonly rendering = computed(() => this.video()?.status === 'rendering');
  /** Un export demandé tourne (un rendu fait d'avance ne bloque rien). */
  protected readonly exportRunning = computed(() => this.rendering() && !this.video()?.preparing);
  protected readonly current = computed(() => this.stateOf(this.previewFormat()));
  protected readonly readyFormats = computed(() => FORMATS.filter((f) => this.stateOf(f) === 'ready'));
  /** L'aperçu se recompose sur un autre format. */
  protected readonly previewBusy = signal(false);
  protected readonly currentRender = computed(() => this.renderOf(this.previewFormat()));

  private poll: Subscription | null = null;

  constructor() {
    effect(() => {
      const brandId = this.brandId();
      const videoId = this.videoId();
      untracked(() => this.load(brandId, videoId));
    });
    // Prix d'un export pour le périmètre choisi (calculé par le serveur, aux prix d'IDEM).
    effect(() => {
      const scope = { formats: this.exportFormats(), quality: this.exportQuality() };
      const v = untracked(() => this.video());
      if (!v || !scope.formats.length) return;
      untracked(() => this.api.exportQuote(this.brandId(), v.id, scope).subscribe({ next: (q) => this.exportPrice.set(q.cost), error: () => this.exportPrice.set(null) }));
    });
    // Le tiroir s'ouvre : le focus va sur sa croix.
    effect(() => {
      if (this.settingsOpen()) setTimeout(() => document.querySelector<HTMLElement>('#ve-settings .button-icon')?.focus(), 0);
    });
    this.destroyRef.onDestroy(() => {
      this.poll?.unsubscribe();
      this.waitTimer?.unsubscribe();
    });
  }

  private load(brandId: string, videoId: string): void {
    this.loading.set(true);
    this.api.video(brandId, videoId).subscribe({
      next: (video) => {
        this.apply(video);
        this.previewFormat.set(video.scope.formats[0] ?? 'story');
        this.exportFormats.set([...video.scope.formats]);
        this.exportQuality.set(video.scope.quality);
        this.loading.set(false);
        if (!video.legacy) this.loadPreview();
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  private apply(video: MotionVideo): void {
    this.video.set(video);
    if (video.status === 'rendering') this.watchRender();
    this.loadPrices();
  }

  private loadPrices(): void {
    const v = this.video();
    if (!v || v.legacy) return;
    this.api.videoDownloads(this.brandId(), v.id).subscribe({
      next: ({ formats }) => this.prices.set(Object.fromEntries(formats.map((f) => [f.format, f.cost]))),
      error: () => undefined,
    });
  }

  protected loadPreview(): void {
    const v = this.video();
    if (!v) return;
    this.previewBusy.set(true);
    this.api.preview(this.brandId(), v.id, this.previewFormat()).subscribe({
      next: ({ html }) => {
        this.html.set(html);
        this.previewBusy.set(false);
      },
      error: () => {
        this.previewBusy.set(false);
        this.failed.set(true);
      },
    });
  }

  protected setPreviewFormat(format: string): void {
    if (format === this.previewFormat()) return;
    this.previewFormat.set(format);
    this.loadPreview();
  }

  /** Une retouche enregistrée ; si le minutage a bougé, l'aperçu est recomposé. */
  private save(kind: string, patch: Record<string, unknown>, reloadAlways = false): void {
    const v = this.video();
    if (!v) return;
    this.saving.set(kind);
    this.saved.set(false);
    this.api.updateVideo(this.brandId(), v.id, patch).subscribe({
      next: (next) => {
        const moved = timing(next) !== timing(v);
        this.apply(next);
        this.saving.set(null);
        this.saved.set(true);
        if (moved || reloadAlways) this.loadPreview();
        // Le serveur prépare le MP4 retouché d'avance : on le suit pour dire quand il est prêt.
        this.watchRender();
      },
      error: () => {
        this.saving.set(null);
        this.failed.set(true);
      },
    });
  }

  protected saveTexts(edits: Record<string, Record<string, string>>): void {
    this.save('texts', { texts: edits });
  }

  /** Réécrire une scène (consigne), en faire une nouvelle version, ou corriger son code : l'IA ne touche qu'à elle. */
  protected sceneAction(action: SceneAction): void {
    const v = this.video();
    if (!v || this.rewriting().includes(action.key)) return;
    const patch = action.kind === 'revise' ? revisePatch(action) : action.kind === 'fix' ? { fix: [action.key] } : { regenerate: [action.key] };
    this.rewriting.update((keys) => [...keys, action.key]);
    this.api.updateVideo(this.brandId(), v.id, patch).subscribe({
      next: (next) => {
        this.rewriting.update((keys) => keys.filter((k) => k !== action.key));
        const moved = timing(next) !== timing(this.video());
        this.apply(next);
        if (moved) this.loadPreview();
      },
      error: () => {
        this.rewriting.update((keys) => keys.filter((k) => k !== action.key));
        this.failed.set(true);
      },
    });
  }

  protected setMood(mood: string): void {
    this.save('music', { musicMood: mood }, true);
  }

  protected renderOf(format: string): VideoRender | undefined {
    const list = (this.video()?.renders ?? []).filter((r) => r.format === format);
    return list.find((r) => r.status === 'done' && !r.stale) ?? list.find((r) => r.status === 'rendering' || r.status === 'queued') ?? list.find((r) => r.status === 'done') ?? list[0];
  }

  /** ready : exporté et à jour · prepared : fait d'avance, repris en une seconde · working / preparing : en cours. */
  protected stateOf(format: string): FileState {
    const v = this.video();
    const r = this.renderOf(format);
    if (!v || !r) return 'none';
    if (r.status === 'rendering' || r.status === 'queued') return v.preparing ? 'preparing' : 'working';
    if (r.status !== 'done' || !r.url) return 'none';
    if (r.stale) return 'outdated';
    return r.prerender ? 'prepared' : 'ready';
  }

  /**
   * « Télécharger » en un clic : le serveur dit si le fichier est prêt (il s'enregistre), sinon il le fabrique — en
   * reprenant tout rendu fait d'avance — et la page le redemande jusqu'à ce qu'il soit prêt, puis l'enregistre seule.
   * Le fichier arrive en pièce jointe par l'API : il est enregistré, jamais ouvert dans un onglet.
   */
  protected download(format: string): void {
    if (this.downloading() || this.broken() > 0) return;
    this.needCredits.set(false);
    this.pending.set(format);
    this.askDownload(format);
  }

  private askDownload(format: string): void {
    const v = this.video();
    if (!v || this.pending() !== format) return;
    this.api.requestVideoDownload(this.brandId(), v.id, format).subscribe({
      next: (res) => {
        if (this.pending() !== format) return;
        if (res.ready) {
          this.pending.set(null);
          this.studio.refreshCredits();
          this.refresh();
          this.saveMp4(format);
          return;
        }
        this.refresh();
        this.waitTimer?.unsubscribe();
        this.waitTimer = timer(2500).subscribe(() => this.askDownload(format));
      },
      error: (err) => {
        this.pending.set(null);
        if (err?.status === 402) this.needCredits.set(true);
        else this.failed.set(true);
      },
    });
  }

  protected cancelPending(): void {
    this.pending.set(null);
    this.waitTimer?.unsubscribe();
    this.waitTimer = null;
  }

  protected saveMp4(format: string): void {
    this.downloading.set(format);
    this.api.saveFile(`/brands/${this.brandId()}/videos/${this.videoId()}/file?format=${format}`, `ivision-${format}.mp4`).subscribe({
      next: () => this.downloading.set(null),
      error: () => {
        this.downloading.set(null);
        this.failed.set(true);
      },
    });
  }

  private refresh(): void {
    const v = this.video();
    if (!v) return;
    this.api.video(this.brandId(), v.id).subscribe({ next: (next) => this.apply(next), error: () => undefined });
  }

  protected percent(progress?: number): number {
    return Math.round((progress || 0) * 100);
  }

  protected size(bytes?: number): string {
    if (!bytes) return '';
    return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.round(bytes / 1024)} Ko`;
  }

  /** Ferme le tiroir après son animation de sortie (aussitôt si l'utilisateur réduit les animations). */
  protected closeSettings(): void {
    if (this.drawerLeaving()) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.settingsOpen.set(false);
      return;
    }
    this.drawerLeaving.set(true);
    setTimeout(() => {
      this.settingsOpen.set(false);
      this.drawerLeaving.set(false);
    }, 300);
  }

  protected setSfx(enabled: boolean): void {
    this.save('sfx', { sfx: enabled }, true);
  }

  /** Voix off : la couper la garde ; l'ajouter l'écrit et l'enregistre (le minutage se recale). */
  /** La langue refusée par la voix (définitif) ; le reste est une panne passagère, qu'on retente. */
  protected languageRefused(reason: string): boolean {
    return /voice_language_unsupported|no_speech_model/.test(reason);
  }

  protected setVoice(enabled: boolean): void {
    this.save('voice', { voice: enabled }, true);
  }

  protected pickPhoto(key: string, input: HTMLInputElement): void {
    this.replacing = key;
    input.click();
  }

  protected onPhoto(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    (event.target as HTMLInputElement).value = '';
    const key = this.replacing;
    if (!file || !key) return;
    this.saving.set('photo');
    this.api.uploadMedia(this.brandId(), [file]).subscribe({
      next: ({ assets }) => {
        const url = assets[0]?.url;
        if (!url) return this.saving.set(null);
        this.editor()?.previewImage(key, url);
        this.save('photo', { images: { [key]: url } });
      },
      error: () => {
        this.saving.set(null);
        this.failed.set(true);
      },
    });
  }

  protected toggleExportFormat(format: string, checked: boolean): void {
    this.exportFormats.update((list) => (checked ? [...new Set([...list, format])] : list.filter((f) => f !== format)));
  }

  protected exportVideo(): void {
    const v = this.video();
    if (!v || !this.exportFormats().length) return;
    this.exporting.set(true);
    this.needCredits.set(false);
    this.api.exportVideo(this.brandId(), v.id, { formats: this.exportFormats(), quality: this.exportQuality() }).subscribe({
      next: (next) => {
        this.exporting.set(false);
        this.apply(next);
        this.studio.refreshCredits();
      },
      error: (err) => {
        this.exporting.set(false);
        if (err?.status === 402) this.needCredits.set(true);
        else this.failed.set(true);
      },
    });
  }

  /** Le rendu tourne sur le serveur : on relit la vidéo jusqu'à ce qu'il soit fini. */
  private watchRender(): void {
    if (this.poll) return;
    this.poll = timer(2500, 2500).subscribe(() => {
      const v = this.video();
      if (!v) return;
      this.api.video(this.brandId(), v.id).subscribe({
        next: (next) => {
          this.video.set(next);
          if (next.status !== 'rendering') {
            this.poll?.unsubscribe();
            this.poll = null;
            this.loadPrices();
          }
        },
        error: () => undefined,
      });
    });
  }

  protected progressOf(): number {
    const renders = this.video()?.renders ?? [];
    return renders.length ? Math.round((renders.reduce((s, r) => s + (r.status === 'done' ? 1 : r.progress || 0), 0) / renders.length) * 100) : 0;
  }
}
