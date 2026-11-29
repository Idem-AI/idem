import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { OfferPickerComponent } from '../../components/offer-picker/offer-picker';
import { OfferIllustrationComponent } from '../../shared/components/offer-illustration/offer-illustration';
import { PaySectionComponent, PayStripComponent, PromoTextComponent, PromotionsStore } from '@idem/shared-promotions/angular';
import { PageArtComponent } from '../../shared/components/page-art/page-art';
import { LivePhrase, livePhrase, livePhraseValue } from '../../shared/live-phrases';
import { formatPriceCredits, offerPriceXaf } from '@idem/shared-promotions';

interface PriceRow {
  label: string;
  price: string;
  /** Article des promotions et prix de référence en F CFA : le prix se barre pendant une promotion. */
  item?: string;
  xaf?: number;
  /** Où lire le prix à jour sur l'API (sinon l'article) ; `xaf` n'est qu'un prix de secours. */
  source?: string;
  /** Offre qui s'achète directement : bouton « Prendre » (`/account/plans?buy=…`). */
  buy?: string;
}

interface ServiceTab {
  id: string;
  label: string;
  note: string;
  /** Le montant de `note` se recalcule depuis les prix de l'API. */
  noteLive?: LivePhrase;
  rows: PriceRow[];
  href: string;
  /** Ce que fait le service, en une phrase. */
  what: string;
  /** Le bouton du service : verbe + objet. */
  cta: string;
  /** L'illustration du service (un objet par sens, AGENTS.md § 4). */
  art: { kind: 'offer'; name: 'kit' } | { kind: 'page'; name: 'drum' | 'loom' | 'canoe' | 'kora' | 'awale' };
}

/**
 * Refonte du 11/11/2026, appuyée sur la recherche en psychologie des prix :
 *  - **héros « au juste prix »** : la gratuité d'abord, puis les plus petits montants réels (une
 *    version finale dès 500 F, une modification 25 F, « le prix d'un SMS ») — l'ancre basse qu'on
 *    retient (ancrage, Tversky & Kahneman) et la logique « au détail » des marchés (économie du
 *    sachet : acheter la quantité voulue, au jour) ;
 *  - **le détail par service annonce « dès X crédits »** (plan du 29/11/2026 : la plateforme n'affiche que des crédits) et liste les prix du moins cher au plus cher : le
 *    premier prix lu sert de référence (effet d'ordre, Suk, Lee & Lichtenstein 2012) ;
 *  - **les garanties** (plafond du Kit, génération ratée remboursée, sans abonnement, rien n'est
 *    supprimé) lèvent la peur de payer pour rien (aversion à la perte).
 *
 * Les tarifs publics. Une seule action principale (commencer gratuitement), trois offres choisies
 * par BESOIN plutôt que par produit, et le détail des prix révélé à la demande, service par
 * service. Chaque offre affichée a son bouton de souscription : il ouvre la console sur l'achat
 * (`/account/plans?buy=…`), en passant par la connexion si besoin (le garde ramène ici après).
 *
 * Montants : lus sur l'API (`/billing/offers`, la grille réglée dans le panel admin, page « Prix ») ;
 * ceux écrits ici ne servent que de secours si l'API ne répond pas.
 */
@Component({
  selector: 'app-pricing-page',
  imports: [OfferPickerComponent, OfferIllustrationComponent, PromoTextComponent, PageArtComponent, PaySectionComponent, PayStripComponent],
  templateUrl: './pricing-page.html',
  styleUrl: './pricing-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PricingPage {
  private readonly console = environment.services.dashboard.url;
  protected readonly startUrl = `${this.console}/create-project`;
  private readonly buy = (code: string) => `${this.console}/account/plans?buy=${code}`;


  private readonly urls: Record<string, string> = {
    dashboard: this.startUrl,
    appgen: environment.services.idev.url,
    ideploy: environment.services.ideploy.url,
    ivision: (environment.services as { ivision?: { url: string } }).ivision?.url ?? this.startUrl,
    simulation: (environment.services as { simulation?: { url: string } }).simulation?.url ?? this.startUrl,
  };

  protected readonly services: ServiceTab[] = [
    { id: 'idem', label: $localize`:@@pricing-page.detail.idem:Documents`, note: $localize`:@@pricing-page.detail.idemNote:Drafts are free. Once your purchases on a project reach 1,000 F, the rest of the Kit is unlocked.`, noteLive: 'kitCap', rows: [{ label: $localize`:@@pricing-page.row.logo:Logo and brand guidelines`, price: '600 F', item: 'deliverable.logo_brand', xaf: 600 }, { label: $localize`:@@pricing-page.row.bp:Business plan`, price: '800 F', item: 'deliverable.business_plan', xaf: 800 }, { label: $localize`:@@pricing-page.row.deck:Pitch deck`, price: '400 F', item: 'deliverable.pitch_deck', xaf: 400 }, { label: $localize`:@@pricing-page.row.legal:OHADA legal kit`, price: '600 F', item: 'deliverable.legal_kit', xaf: 600 }, { label: $localize`:@@pricing-page.row.forecast:3-year forecast`, price: '400 F', item: 'deliverable.financial_forecast', xaf: 400 }, { label: $localize`:@@pricing-page.row.cards:Business cards`, price: '200 F', item: 'deliverable.business_card', xaf: 200 }, { label: $localize`:@@pricing-page.row.kitcap:The whole Kit, at most`, price: '1 000 F', item: 'deliverable.kit', xaf: 1000 }], href: this.urls['dashboard'], what: $localize`:@@pricing-page.svc.idem.what:Business plan, logo and brand guidelines, pitch deck, OHADA legal kit, forecast and business cards, written for your country.`, cta: $localize`:@@pricing-page.svc.idem.cta:Create my documents`, art: { kind: 'offer', name: 'kit' } },
    { id: 'comm', label: $localize`:@@pricing-page.detail.comm:Communication`, note: $localize`:@@pricing-page.detail.commNote:Your purchases of the month stop at 1,250 F: beyond that, IDEM Growth is yours until month end.`, noteLive: 'growthMonth', rows: [{ label: $localize`:@@pricing-page.row.flyer:Visual for a post`, price: '50 F', item: 'communication.flyer', xaf: 50 }, { label: $localize`:@@pricing-page.row.carousel:Carousel (up to 10 slides)`, price: '75 F', item: 'communication.carousel', xaf: 75 }, { label: $localize`:@@pricing-page.row.video:Motion design video`, price: '125 F', item: 'communication.motion_video', xaf: 125 }, { label: $localize`:@@pricing-page.row.clip:AI-filmed shot (5 s)`, price: '1 000 F', item: 'communication.ai_clip', xaf: 1000 }, { label: $localize`:@@pricing-page.row.calendar:Monthly editorial calendar`, price: '225 F', item: 'communication.editorial_calendar', xaf: 225 }, { label: $localize`:@@pricing-page.row.strategy:Communication strategy`, price: '400 F', item: 'communication.communication_strategy', xaf: 400 }], href: this.urls['dashboard'], what: $localize`:@@pricing-page.svc.comm.what:Visuals, carousels and videos for your networks, with a monthly editorial calendar.`, cta: $localize`:@@pricing-page.svc.comm.cta:Prepare my communication`, art: { kind: 'page', name: 'drum' } },
    { id: 'icode', label: $localize`:@@pricing-page.detail.icode:Website & app`, note: $localize`:@@pricing-page.detail.icodeNote:Generating your app and watching it run is free.`, rows: [{ label: $localize`:@@pricing-page.row.generate:Generate your app`, price: $localize`:@@pricing-page.free:Free` }, { label: $localize`:@@pricing-page.row.pass:Project Pass: code, GitHub, deploy, 30 changes`, price: '400 F', item: 'icode.project_pass', xaf: 400 }, { label: $localize`:@@pricing-page.row.change:5 changes`, price: '50 F', item: 'icode.modification', xaf: 50, source: 'icode.modification_block' }, { label: $localize`:@@pricing-page.row.pack100:100 changes`, price: '800 F', item: 'icode.pack_100', xaf: 800, buy: 'icode-pack-100' }], href: this.urls['appgen'], what: $localize`:@@pricing-page.svc.icode.what:Your website or your app generated from a description, with its code.`, cta: $localize`:@@pricing-page.svc.icode.cta:Generate my website`, art: { kind: 'page', name: 'loom' } },
    { id: 'ideploy', label: $localize`:@@pricing-page.detail.ideploy:Hosting`, note: $localize`:@@pricing-page.detail.ideployNote:Monthly or yearly (11 months), paid in credits. 5 static websites are free; an unpaid app falls asleep, it is never deleted.`, rows: [{ label: $localize`:@@pricing-page.row.veille:Graine: 5 static websites online`, price: $localize`:@@pricing-page.free:Free` }, { label: $localize`:@@pricing-page.row.vitrine:Showcase: website always on`, price: $localize`:@@pricing-page.perMonth:${'125'}:INTERPOLATION: F a month`, item: 'ideploy.meter', xaf: 125, source: 'meter:vitrine' }, { label: $localize`:@@pricing-page.row.application:Application with database`, price: $localize`:@@pricing-page.perMonth:${'625'}:INTERPOLATION: F a month`, item: 'ideploy.meter', xaf: 625, source: 'meter:application' }, { label: $localize`:@@pricing-page.row.shop:Shop with mobile money payments`, price: $localize`:@@pricing-page.row.sale:4% per sale` }, { label: $localize`:@@pricing-page.row.domain:.com domain, first year`, price: '6 925 F', item: 'idomain.domain', xaf: 6925, source: 'domain:com' }], href: this.urls['ideploy'], what: $localize`:@@pricing-page.svc.ideploy.what:Your website or app online, at your address, with SSL.`, cta: $localize`:@@pricing-page.svc.ideploy.cta:Put my website online`, art: { kind: 'page', name: 'canoe' } },
    { id: 'ivision', label: $localize`:@@pricing-page.detail.ivision:Visuals`, note: $localize`:@@pricing-page.detail.ivisionNote:Creating is free and marked “Made with iVision”. You pay for the HD file without the mark.`, rows: [{ label: $localize`:@@pricing-page.row.vcreate:Create a visual or video`, price: $localize`:@@pricing-page.free:Free` }, { label: $localize`:@@pricing-page.row.vexport:HD visual without the mark`, price: '50 F', item: 'ivision.export_visual', xaf: 50 }, { label: $localize`:@@pricing-page.row.vvideo:HD video without the mark`, price: '125 F', item: 'ivision.export_video', xaf: 125 }, { label: $localize`:@@pricing-page.row.vcreator:iVision Creator: every export`, price: $localize`:@@pricing-page.perMonth:${'850'}:INTERPOLATION: F a month`, item: 'pass.createur', xaf: 850, buy: 'pass-createur' }], href: this.urls['ivision'], what: $localize`:@@pricing-page.svc.ivision.what:Visuals and videos that look like your brand, ready to post.`, cta: $localize`:@@pricing-page.svc.ivision.cta:Create a visual`, art: { kind: 'page', name: 'kora' } },
    { id: 'sim', label: $localize`:@@pricing-page.detail.sim:Simulation`, note: $localize`:@@pricing-page.detail.simNote:A free first analysis, then a full test of your business before you launch.`, rows: [{ label: $localize`:@@pricing-page.row.spre:First analysis`, price: $localize`:@@pricing-page.free:Free` }, { label: $localize`:@@pricing-page.row.srun:Full simulation`, price: '600 F', item: 'isimulate.run', xaf: 600 }, { label: $localize`:@@pricing-page.row.sreport:Report for your bank`, price: '800 F', item: 'isimulate.report', xaf: 800 }], href: this.urls['simulation'], what: $localize`:@@pricing-page.svc.sim.what:Test your business against real scenarios before you spend a franc.`, cta: $localize`:@@pricing-page.svc.sim.cta:Test my project`, art: { kind: 'page', name: 'awale' } },
  ];
  private readonly store = inject(PromotionsStore);
  /** Un prix en crédits (1 crédit = 25 F en zone CFA). */
  private amount(value: number): string {
    return formatPriceCredits(value);
  }

  /** Les plus petits montants réels, lus sur l'API : la version finale la moins chère, une modification. */
  protected heroDescription(): string {
    const offers = this.store.offers();
    const final = this.amount(livePhraseValue(offers, 'minFinal') ?? 200);
    const change = this.amount(offerPriceXaf(offers, 'icode.modification_block') ?? 50);
    return $localize`:@@pricing-page.hero.lead:Everything is created for free. You pay only to keep a result: a finished document from ${final}:FINAL:, 5 changes to your website ${change}:CHANGE:, the price of an SMS.`;
  }

  /** Prix d'une ligne, tel que l'API le sert (sinon le prix de secours) ; `0` pour une ligne gratuite. */
  private rowXaf(row: PriceRow): number {
    if (!row.xaf) return 0;
    return this.store.offerPrice(row.source ?? row.item ?? null, row.xaf);
  }

  /** Lignes d'un service, de la moins chère à la plus chère (les gratuites d'abord). */
  protected sortedRows(tab: ServiceTab): PriceRow[] {
    return [...tab.rows].sort((a, b) => this.rowXaf(a) - this.rowXaf(b));
  }

  /** « dès 100 F » sous le nom de l'onglet : le plus petit prix payant du service. */
  protected fromLabel(tab: ServiceTab): string {
    const paid = tab.rows.map((row) => this.rowXaf(row)).filter((value) => value > 0);
    if (paid.length === 0) return $localize`:@@pricing-page.tab.free:free`;
    return $localize`:@@pricing-page.tab.from:from ${this.amount(Math.min(...paid))}:AMOUNT:`;
  }

  /** Ce qui protège l'acheteur (aversion à la perte) : quatre garanties, montants lus sur l'API. */
  protected guarantees(): { title: string; text: string }[] {
    const kit = this.amount(livePhraseValue(this.store.offers(), 'kitCap') ?? 1000);
    return [
      { title: $localize`:@@pricing-page.guarantee.cap.title:Never more than the Kit`, text: $localize`:@@pricing-page.guarantee.cap.text:On a project, your purchases stop at ${kit}:AMOUNT:: beyond that, the whole Business Kit is unlocked.` },
      { title: $localize`:@@pricing-page.guarantee.refund.title:A failed generation is not charged`, text: $localize`:@@pricing-page.guarantee.refund.text:If a generation fails, its credits go back to your wallet automatically.` },
      { title: $localize`:@@pricing-page.guarantee.free.title:No subscription required`, text: $localize`:@@pricing-page.guarantee.free.text:Pay as you go. Plans are optional, without commitment, and your monthly purchases stop at their price.` },
      { title: $localize`:@@pricing-page.guarantee.keep.title:Nothing is deleted`, text: $localize`:@@pricing-page.guarantee.keep.text:An empty wallet only puts your website to sleep. Your drafts and documents stay yours.` },
    ];
  }

  protected noteOf(tab: ServiceTab): string {
    return tab.noteLive ? livePhrase(tab.note, this.store.offers(), tab.noteLive) : tab.note;
  }

  /** « IDEM Entreprise : tout Croissance… » → « Tout Croissance… » : le nom est déjà en titre. */
  protected detailOf(label: string): string {
    const detail = label.replace(/^[^:]+:\s*/, '');
    return detail.charAt(0).toUpperCase() + detail.slice(1);
  }

  protected buyUrl(code: string): string {
    return this.buy(code);
  }


  protected readonly moreOffers = [
    { name: $localize`:@@pricing-page.more.entreprise.name:IDEM Business`, who: $localize`:@@pricing-page.more.entreprise.who:For a company that runs every day`, label: $localize`:@@pricing-page.more.entreprise:IDEM Business: everything in Growth, hosting of your app and iVision Creator`, price: $localize`:@@pricing-page.perMonth:${'3 150'}:INTERPOLATION: F a month`, href: this.buy('pass-entreprise'), item: 'pass.entreprise', xaf: 3150 },
    { name: $localize`:@@pricing-page.more.createur.name:iVision Creator`, who: $localize`:@@pricing-page.more.createur.who:For those who post often`, label: $localize`:@@pricing-page.more.createur:iVision Creator: every HD export of visuals and videos`, price: $localize`:@@pricing-page.perMonth:${'850'}:INTERPOLATION: F a month`, href: this.buy('pass-createur'), item: 'pass.createur', xaf: 850 },
    { name: $localize`:@@pricing-page.more.domaine.name:Launch Pack + domain`, who: $localize`:@@pricing-page.more.domaine.who:To launch with your own address`, label: $localize`:@@pricing-page.more.domaine:Launch Pack with a .com domain for one year`, price: '8 925 F', href: this.buy('pack-lancement_domaine'), item: 'pack.lancement_domaine', xaf: 8925 },
    { name: $localize`:@@pricing-page.more.plusieurs.name:Together`, who: $localize`:@@pricing-page.more.plusieurs.who:For an association, a cooperative, a tontine`, label: $localize`:@@pricing-page.more.plusieurs:Together: 5 Launch Packs for an association or a tontine (the 5th is free)`, price: '8 000 F', href: this.buy('pack-a_plusieurs'), item: 'pack.a_plusieurs', xaf: 8000 },
  ];

  protected readonly faq = [
    { q: $localize`:@@pricing-page.faq.q1:Why pay when ChatGPT is free?`, a: $localize`:@@pricing-page.faq.a1:You do not pay to generate: drafts are free. You pay for a finished document, sourced, laid out and ready for the bank, adapted to OHADA law and your country.` },
    { q: $localize`:@@pricing-page.faq.q2:Is there a subscription?`, a: $localize`:@@pricing-page.faq.a2:No. Plans are optional and your pay-as-you-go purchases stop at their price: you never pay more than the plan.` },
    { q: $localize`:@@pricing-page.faq.q3:Can I pay without a bank card?`, a: $localize`:@@pricing-page.faq.a3:Yes. Everything is paid by mobile money, or with an IDEM code bought in cash from an agent.` },
    { q: $localize`:@@pricing-page.faq.q4:What if a generation fails?`, a: $localize`:@@pricing-page.faq.a4:You are not charged: its credits go back to your wallet automatically.` },
    { q: $localize`:@@pricing-page.faq.q5:What if my wallet is empty?`, a: $localize`:@@pricing-page.faq.a5:Your drafts stay. A paid website falls asleep after a reminder e-mail and wakes up when you top up. Nothing is deleted.` },
  ];
}
