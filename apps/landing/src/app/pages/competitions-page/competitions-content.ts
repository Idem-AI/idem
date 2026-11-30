import type { PageArtScene } from '../../shared/components/page-art/page-art';

/**
 * Les textes des pages « IDEM Compétitions » de la landing : l'offre aux organisations (iJury, iPrépa, iÉlan, iPont,
 * iSceau). Le service vit dans un dépôt privé et sa propre console ; ici, seulement sa présentation publique — jamais
 * de grille, de consigne ni de prix figé (les prix sont donnés par la console, source unique).
 *
 * GÉNÉRÉ avec ses traductions (fr et en) : modifier un texte ici ET dans `locale/<langue>/pages/competitions-page.json`.
 */
export type CompetitionServiceKey = 'ijury' | 'iprepa' | 'ielan' | 'ipont' | 'isceau';

export interface CompetitionService {
  key: CompetitionServiceKey;
  name: string;
  scene: PageArtScene;
  tagline: string;
  title: string;
  lede: string;
  audience: string;
  steps: { title: string; body: string }[];
  guarantees: { title: string; body: string }[];
}

export const OVERVIEW = {
  eyebrow: $localize`:@@competitions-page.hero.eyebrow:For competitions, prizes, incubators and public programmes`,
  line1: $localize`:@@competitions-page.hero.line1:Competitions`,
  line2: $localize`:@@competitions-page.hero.line2:judged fairly.`,
  lede: $localize`:@@competitions-page.hero.lede:A portal for your applicants, every application read in full with its evidence quoted, a report per application for your jury, IDEM credits for your applicants and winners. The decision stays yours.`,
  ctaOpen: $localize`:@@competitions-page.hero.cta.open:Open my organisation space`,
  ctaApply: $localize`:@@competitions-page.hero.cta.apply:I am an applicant`,
  servicesTitle: $localize`:@@competitions-page.services.title:Five services, one space`,
  servicesLede: $localize`:@@competitions-page.services.lede:From the call for applications to the year after the award: each service has its own page.`,
  stepsTitle: $localize`:@@competitions-page.steps.title:Open in four steps`,
  stepsBody: $localize`:@@competitions-page.steps.body:No meeting and no quote: your organisation sets everything up itself.`,
  guaranteesTitle: $localize`:@@competitions-page.guarantees.title:What the analysis never does`,
  guaranteesLede: $localize`:@@competitions-page.guarantees.lede:The analysis prepares the jury’s work. It never replaces it.`,
  pricesTitle: $localize`:@@competitions-page.prices.title:Packs you buy yourself`,
  pricesBody: $localize`:@@competitions-page.prices.body:Editions, extra applications and credits to give away: stackable, with no expiry date and no set-up fee, paid from your organisation’s IDEM wallet topped up by mobile money. Prices are shown in francs on the IDEM Competitions page.`,
  pricesCta: $localize`:@@competitions-page.prices.cta:See the packs and their prices`,
  openCta: $localize`:@@competitions-page.open.cta:See open competitions`,
  openBody: $localize`:@@competitions-page.open.body:Applying is free, with a free IDEM account.`,
};

export const OVERVIEW_STEPS = [
  { title: $localize`:@@competitions-page.steps.1.title:Open your organisation space`, body: $localize`:@@competitions-page.steps.1.body:Your IDEM account, the legal name and an official document. The IDEM team checks it within 2 working days.` },
  { title: $localize`:@@competitions-page.steps.2.title:Choose your packs`, body: $localize`:@@competitions-page.steps.2.body:Editions, applications, credits to give away: stackable and without expiry.` },
  { title: $localize`:@@competitions-page.steps.3.title:Publish your edition`, body: $localize`:@@competitions-page.steps.3.body:Scoring grid, eligibility rules, form, required documents: your applicant portal is online.` },
  { title: $localize`:@@competitions-page.steps.4.title:Judge, then reward`, body: $localize`:@@competitions-page.steps.4.body:Your team scores next to the IDEM score, checks the evidence and names the winners.` },
];

export const OVERVIEW_GUARANTEES = [
  $localize`:@@competitions-page.guarantees.1:The AI selects no one and disqualifies no application: your jury decides.`,
  $localize`:@@competitions-page.guarantees.2:A quote that does not appear word for word in the document is discarded.`,
  $localize`:@@competitions-page.guarantees.3:Hidden text (white, tiny, masked) is removed before anything is read, and reported.`,
  $localize`:@@competitions-page.guarantees.4:Instructions slipped in for the evaluator are detected and reported.`,
  $localize`:@@competitions-page.guarantees.5:The score out of 100 is computed by code, from your own grid.`,
  $localize`:@@competitions-page.guarantees.6:Applicants give their consent; without it, only your evaluators score them.`,
];

export const COMMON = {
  steps: $localize`:@@competitions-service.steps.title:How it works`,
  guarantees: $localize`:@@competitions-service.guarantees.title:What is guaranteed`,
  others: $localize`:@@competitions-service.others.title:The other services`,
  back: $localize`:@@competitions-service.back:IDEM Competitions`,
  open: $localize`:@@competitions-service.cta.open:Open my organisation space`,
  verify: $localize`:@@competitions-service.cta.verify:Verify a report`,
  directory: $localize`:@@competitions-service.cta.directory:See the directory`,
  menuGroupBuild: $localize`:@@header.menu.group.build:To build your business`,
  menuGroupOrgs: $localize`:@@header.menu.group.organisations:For organisations`,
  menuCompetitions: $localize`:@@header.menu.competitions:IDEM Competitions`,
};

export const SERVICES: CompetitionService[] = [
  {
    key: 'ijury',
    name: 'iJury',
    scene: 'scales',
    tagline: $localize`:@@competitions-ijury.tagline:Applications evaluated`,
    title: $localize`:@@competitions-ijury.title:Every application read in full, every score justified.`,
    lede: $localize`:@@competitions-ijury.lede:Documents, presentations, spreadsheets, websites and videos are read. Each claim is tied to its exact quote, figures are compared from one document to the next, and each dimension of your grid gets a score that explains itself. Your jury decides, with all of it in hand.`,
    audience: $localize`:@@competitions-ijury.audience:For competition organisers, their jury and their evaluators.`,
    steps: [
      { title: $localize`:@@competitions-ijury.step.1.title:Your grid`, body: $localize`:@@competitions-ijury.step.1.body:Five levels described for each dimension, your weightings, your eligibility rules. Frozen when the analysis starts; any later change is recorded.` },
      { title: $localize`:@@competitions-ijury.step.2.title:Everything is read`, body: $localize`:@@competitions-ijury.step.2.body:Word, PowerPoint, Excel, PDF, websites and videos (transcribed). Hidden text is removed before reading and reported to you.` },
      { title: $localize`:@@competitions-ijury.step.3.title:The evidence register`, body: $localize`:@@competitions-ijury.step.3.body:Each claim with its quote, its location and its status: declared, consistent, corroborated, contradicted, verified by a member of your jury.` },
      { title: $localize`:@@competitions-ijury.step.4.title:A report per application`, body: $localize`:@@competitions-ijury.step.4.body:The score and why, strengths, weaknesses, inconsistencies, the questions to ask in the hearing. Your evaluators score alongside it, never in its place.` },
    ],
    guarantees: [
      { title: $localize`:@@competitions-ijury.guarantee.1.title:Three readings per dimension`, body: $localize`:@@competitions-ijury.guarantee.1.body:The evidence in a different order each time; the median is kept and any disagreement is shown.` },
      { title: $localize`:@@competitions-ijury.guarantee.2.title:No ranking by the machine`, body: $localize`:@@competitions-ijury.guarantee.2.body:The list sorts by score, but nothing “selects the top N”. Disqualifying is a human decision.` },
      { title: $localize`:@@competitions-ijury.guarantee.3.title:A journal that cannot be rewritten`, body: $localize`:@@competitions-ijury.guarantee.3.body:Every action is recorded under its author’s name, chained by fingerprints.` },
    ],
  },
  {
    key: 'iprepa',
    name: 'iPrépa',
    scene: 'leaflet',
    tagline: $localize`:@@competitions-iprepa.tagline:Applicants better prepared`,
    title: $localize`:@@competitions-iprepa.title:Better-prepared applicants, on equal terms.`,
    lede: $localize`:@@competitions-iprepa.lede:Give each applicant IDEM credits to prepare their business plan, presentation and financial tables. It is optional, the jury never knows who used it, and the Word and PDF template stays open to everyone.`,
    audience: $localize`:@@competitions-iprepa.audience:For organisers who want stronger applications, and for their applicants.`,
    steps: [
      { title: $localize`:@@competitions-iprepa.step.1.title:You set an amount`, body: $localize`:@@competitions-iprepa.step.1.body:The credits offered per applicant, taken from your programme credits when the applicant asks for them.` },
      { title: $localize`:@@competitions-iprepa.step.2.title:The applicant receives them once`, body: $localize`:@@competitions-iprepa.step.2.body:From the applicant portal, valid until the call closes.` },
      { title: $localize`:@@competitions-iprepa.step.3.title:They prepare on IDEM`, body: $localize`:@@competitions-iprepa.step.3.body:Business plan, presentation, simulation: with the same tools as every IDEM entrepreneur.` },
    ],
    guarantees: [
      { title: $localize`:@@competitions-iprepa.guarantee.1.title:Invisible to the jury`, body: $localize`:@@competitions-iprepa.guarantee.1.body:Nothing in the application says whether IDEM was used.` },
      { title: $localize`:@@competitions-iprepa.guarantee.2.title:Equal access`, body: $localize`:@@competitions-iprepa.guarantee.2.body:The template is published for those who prefer to write on their own.` },
      { title: $localize`:@@competitions-iprepa.guarantee.3.title:Never the grid`, body: $localize`:@@competitions-iprepa.guarantee.3.body:Applicants never see your grid, your weightings or the scores.` },
    ],
  },
  {
    key: 'ielan',
    name: 'iÉlan',
    scene: 'commemorative-cloth',
    tagline: $localize`:@@competitions-ielan.tagline:The winners’ pack`,
    title: $localize`:@@competitions-ielan.title:Your winners keep going after the award ceremony.`,
    lede: $localize`:@@competitions-ielan.lede:IDEM credits and partner benefits for each winner, followed for the whole agreement, with an aggregated usage report for your sponsors.`,
    audience: $localize`:@@competitions-ielan.audience:For organisers, sponsors and programmes that support their winners.`,
    steps: [
      { title: $localize`:@@competitions-ielan.step.1.title:You name the winners`, body: $localize`:@@competitions-ielan.step.1.body:Your jury’s decision, never computed from the scores.` },
      { title: $localize`:@@competitions-ielan.step.2.title:Credits arrive`, body: $localize`:@@competitions-ielan.step.2.body:In each winner’s IDEM account, separate from their wallet, until the end of the agreement.` },
      { title: $localize`:@@competitions-ielan.step.3.title:Partners deliver`, body: $localize`:@@competitions-ielan.step.3.body:Each partner voucher is reserved, delivered and confirmed, with its date and its actor.` },
    ],
    guarantees: [
      { title: $localize`:@@competitions-ielan.guarantee.1.title:A report without personal data`, body: $localize`:@@competitions-ielan.guarantee.1.body:What was given, used and left, in aggregate.` },
      { title: $localize`:@@competitions-ielan.guarantee.2.title:No hidden expiry`, body: $localize`:@@competitions-ielan.guarantee.2.body:The end date is the one you set, shown to each winner.` },
      { title: $localize`:@@competitions-ielan.guarantee.3.title:Contested deliveries are arbitrated`, body: $localize`:@@competitions-ielan.guarantee.3.body:A winner can contest a delivery; IDEM arbitrates.` },
    ],
  },
  {
    key: 'ipont',
    name: 'iPont',
    scene: 'net',
    tagline: $localize`:@@competitions-ipont.tagline:The partner network`,
    title: $localize`:@@competitions-ipont.title:A partner network, presented without favourites.`,
    lede: $localize`:@@competitions-ipont.lede:Banks, incubators, experts and service providers: the directory changes order every day, and no partner pays to be first.`,
    audience: $localize`:@@competitions-ipont.audience:For winners looking for support, and for partners who provide it.`,
    steps: [
      { title: $localize`:@@competitions-ipont.step.1.title:Public directory`, body: $localize`:@@competitions-ipont.step.1.body:Readable without an account, filterable by category.` },
      { title: $localize`:@@competitions-ipont.step.2.title:Neutral order of the day`, body: $localize`:@@competitions-ipont.step.2.body:Drawn every day, the same for everyone.` },
      { title: $localize`:@@competitions-ipont.step.3.title:Measured delivery`, body: $localize`:@@competitions-ipont.step.3.body:A partner below 80% of delivered vouchers is reviewed.` },
    ],
    guarantees: [
      { title: $localize`:@@competitions-ipont.guarantee.1.title:No paid placement`, body: $localize`:@@competitions-ipont.guarantee.1.body:The order owes nothing to money.` },
      { title: $localize`:@@competitions-ipont.guarantee.2.title:Verified contacts`, body: $localize`:@@competitions-ipont.guarantee.2.body:The address a partner confirms its services with is checked by IDEM.` },
      { title: $localize`:@@competitions-ipont.guarantee.3.title:Open to every organiser`, body: $localize`:@@competitions-ipont.guarantee.3.body:The same directory for every competition.` },
    ],
  },
  {
    key: 'isceau',
    name: 'iSceau',
    scene: 'shield',
    tagline: $localize`:@@competitions-isceau.tagline:Verified expert reports`,
    title: $localize`:@@competitions-isceau.title:An expert report you verify with one code.`,
    lede: $localize`:@@competitions-isceau.lede:An expert registered with their professional body signs the report. A banker or a jury enters the printed code and sees whether the report is intact and who signed it.`,
    audience: $localize`:@@competitions-isceau.audience:For finalists, banks and juries who need a signed opinion.`,
    steps: [
      { title: $localize`:@@competitions-isceau.step.1.title:IDEM prepares`, body: $localize`:@@competitions-isceau.step.1.body:The analysis gathers the documents and the questions to ask.` },
      { title: $localize`:@@competitions-isceau.step.2.title:The expert signs`, body: $localize`:@@competitions-isceau.step.2.body:Registered with their professional body, checked by IDEM.` },
      { title: $localize`:@@competitions-isceau.step.3.title:Anyone verifies`, body: $localize`:@@competitions-isceau.step.3.body:The code on the report opens its authenticity page, with no account.` },
    ],
    guarantees: [
      { title: $localize`:@@competitions-isceau.guarantee.1.title:Intact or not`, body: $localize`:@@competitions-isceau.guarantee.1.body:The slightest change after signature shows.` },
      { title: $localize`:@@competitions-isceau.guarantee.2.title:Revocable`, body: $localize`:@@competitions-isceau.guarantee.2.body:A withdrawn report says so, with its date and reason.` },
      { title: $localize`:@@competitions-isceau.guarantee.3.title:Not a notarial deed`, body: $localize`:@@competitions-isceau.guarantee.3.body:It proves integrity and signature, nothing more.` },
    ],
  },
];
