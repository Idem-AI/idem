import pool from '../../config/ideploy-pg.config';
import logger from '../../config/logger';
import {
  GRAINE,
  METERS,
  METER_ALERT_DAYS,
  METER_OPTIONS,
  METER_PERIOD_DAYS,
  METER_SLEEP_GRACE_DAYS,
  MeterOption,
  MeterPeriod,
  MeterTier,
  meterDailyXaf,
  meterPeriodXaf,
} from '../../models/offer.model';
import { DeployMeter, DeployMeterDocument } from '../../schemas/offer.schema';
import { User } from '../../schemas/user.schema';
import { transactionalEmailService } from '../email/email.service';
import { isPhoneVerified } from '../whatsapp/phone-verification';
import { graineInactivityAlert, graineTrafficAlert, meterAnnualRenewalReminder, meterAsleep, meterLowBalance } from '../email/templates';
import { listApplicationsForEmail } from '../ideploy-pg.service';
import { creditLedgerService } from './credit-ledger.service';
import { entitlementsService } from './entitlements.service';
import { ideploySyncService } from './ideploy-sync.service';
import { walletService } from './wallet.service';
import { isActiveBuilder } from '../builders/builder-status';
import { builderHostingPriceXaf } from '../../../../../packages/shared-models/src/builders/program';

/**
 * iDeploy : l'hébergement au mois ou à l'année (plan du 29/11/2026).
 *
 *  - **Graine** (gratuit) : 5 sites statiques par compte, 0,5 Go de trafic par site et par mois ; alertes à 80 et
 *    100 %, 7 jours de grâce, veille immédiate à 150 % ; veille après 60 jours sans visite humaine ni modification.
 *  - **Vitrine**, **Application**, **Application+** et leurs options : un prix par mois et un prix par an (11
 *    mensualités), débités depuis le solde au début de chaque période (`paidUntil`). L'annuel ne se renouvelle
 *    jamais sans rappels (J-30, J-7, J-1) ; changer d'offre rend les jours non utilisés en crédits.
 *  - **Veille** : une application sans abonnement, endormie après ses jours offerts, réveillée par un abonnement.
 *  - **Boutique** (0) : IDEM se paie par une commission sur les ventes encaissées.
 *
 * Ce qui couvre une période, dans l'ordre : l'accès bêta, le forfait (Croissance : une Vitrine ; Entreprise : une
 * Application), les jours de Vitrine prépayés (Pack Lancement), puis le solde. Solde épuisé : l'application
 * s'endort, jamais supprimée, et se réveille à la recharge. IDEM écrit l'état voulu dans `idem_app_meters`.
 */

const DAY_MS = 86_400_000;
/** Durée de la Veille gratuite après une mise en ligne. */
const VEILLE_TRIAL_DAYS = 7;

const CONSOLE_URL = process.env.IDEM_FRONTEND_URL || 'https://console.idem.africa';
const DEPLOY_URL = process.env.IDEPLOY_FRONTEND_URL || 'https://deploy.idem.africa';

function dayKey(at = new Date()): string {
  return at.toISOString().slice(0, 10);
}

export interface MeterView {
  appUuid: string;
  appName: string;
  appStatus?: string;
  fqdn?: string | null;
  tier: MeterTier;
  options: MeterOption[];
  status: 'active' | 'asleep' | 'archived';
  /** Prix de la période en cours (mois ou an), en unités. */
  periodXaf: number;
  period: MeterPeriod;
  /** Équivalent journalier (jours couverts). */
  perDayXaf: number;
  paidUntil?: Date;
  asleepReason?: string;
  isStatic?: boolean;
  /** Graine : part du trafic gratuit consommée ce mois. */
  trafficRatio?: number;
  autoRecharge: boolean;
  coveredBy?: string;
  sleepingSince?: Date;
  /** Fin de la Veille gratuite. */
  freeUntil?: Date;
}

export class DeployMeterService {
  /** Les applications de l'utilisateur et leur compteur (créé en Veille s'il n'existe pas). */
  async list(userId: string, email?: string): Promise<{ meters: MeterView[]; walletXaf: number; daysCovered: number | null }> {
    const apps = email ? await listApplicationsForEmail(email).catch(() => []) : [];
    let meters = await DeployMeter.find({ userId }).lean();

    const known = new Set(meters.map((m) => m.appUuid));
    const fresh = apps.filter((app) => !known.has(app.uuid));
    if (fresh.length) {
      let graines = meters.filter((m) => m.tier === 'graine' && m.status !== 'archived').length;
      const verified = await isPhoneVerified(userId);
      for (const app of fresh) {
        // Un site statique part en Graine (gratuit, 5 par compte VÉRIFIÉ par téléphone) ; sinon en Veille.
        const isStatic = isStaticBuildPack(app.build_pack);
        const tier: MeterTier = isStatic && verified && graines < GRAINE.sitesPerAccount ? 'graine' : 'veille';
        if (tier === 'graine') graines += 1;
        await DeployMeter.updateOne(
          { appUuid: app.uuid },
          { $setOnInsert: { userId, appUuid: app.uuid, appName: app.name, tier, isStatic, options: [], status: 'active', autoRecharge: false, period: 'month', lastModifiedAt: new Date() } },
          { upsert: true }
        );
        await this.writeState(app.uuid, 'active', tier);
      }
      // Le plan iDeploy « au compteur » lève la limite d'applications des anciens plans.
      if (email) await ideploySyncService.enqueue({ userId, email, plan: 'metered', expiresAt: null, clearExpiry: true, reference: 'meters' }).catch(() => undefined);
      meters = await DeployMeter.find({ userId }).lean();
    }

    const byUuid = new Map(apps.map((app) => [app.uuid, app]));
    const views = meters.map((meter) => this.view(meter, byUuid.get(meter.appUuid)));
    const walletXaf = await walletService.balance(userId);
    const daily = views.filter((v) => v.status === 'active').reduce((sum, v) => sum + v.perDayXaf, 0);
    return { meters: views, walletXaf, daysCovered: daily > 0 ? Math.floor(walletXaf / daily) : null };
  }

  /**
   * Graine : le trafic d'un site, relevé par iDeploy (octets servis depuis le dernier relevé) et la dernière visite
   * humaine (robots exclus). Déclenche les alertes, la grâce de 7 jours et la veille à 150 %.
   */
  async recordTraffic(appUuid: string, input: { bytes: number; lastHumanVisitAt?: Date; modifiedAt?: Date }, now = new Date()): Promise<void> {
    const meter = await DeployMeter.findOne({ appUuid });
    if (!meter) return;
    const month = now.toISOString().slice(0, 7);
    if (meter.trafficMonth !== month) {
      // Nouveau mois : le compteur repart, la grâce aussi. Deux mois de suite au-delà du plafond : Vitrine obligatoire.
      const wasOver = (meter.trafficBytes ?? 0) > GRAINE.monthlyBytesPerSite;
      meter.overLimitMonths = wasOver ? (meter.overLimitMonths ?? 0) + 1 : 0;
      meter.trafficMonth = month;
      meter.trafficBytes = 0;
      meter.trafficAlerts = [];
      meter.set('overLimitSince', undefined);
      if (meter.tier === 'graine' && meter.status === 'asleep' && meter.asleepReason === 'traffic' && (meter.overLimitMonths ?? 0) < GRAINE.overLimitMonthsBeforeVitrine) {
        meter.status = 'active';
        meter.set('sleepingSince', undefined);
        meter.set('asleepReason', undefined);
        await this.writeState(meter.appUuid, 'active', meter.tier);
      }
    }
    meter.trafficBytes = (meter.trafficBytes ?? 0) + Math.max(0, Math.round(input.bytes));
    if (input.lastHumanVisitAt && (!meter.lastHumanVisitAt || input.lastHumanVisitAt > meter.lastHumanVisitAt)) {
      meter.lastHumanVisitAt = input.lastHumanVisitAt;
      meter.inactivityAlerts = [];
    }
    if (input.modifiedAt && (!meter.lastModifiedAt || input.modifiedAt > meter.lastModifiedAt)) {
      meter.lastModifiedAt = input.modifiedAt;
      meter.inactivityAlerts = [];
    }

    if (meter.tier === 'graine' && meter.status === 'active') {
      const ratio = (meter.trafficBytes ?? 0) / GRAINE.monthlyBytesPerSite;
      const alerts = meter.trafficAlerts ?? [];
      for (const step of [GRAINE.alertRatio, 1]) {
        if (ratio >= step && !alerts.includes(step)) {
          alerts.push(step);
          await this.notify(meter.userId, (firstName) =>
            graineTrafficAlert({ firstName, appName: meter.appName ?? 'Votre site', ratio: step, includedVisits: Math.round(GRAINE.monthlyBytesPerSite / (1024 * 1024)), vitrineMonthlyXaf: METERS.vitrine.monthlyXaf, upgradeUrl: `${DEPLOY_URL}/applications/${meter.appUuid}` }),
            'graine_traffic', meter.appUuid);
        }
      }
      meter.trafficAlerts = alerts;
      if (ratio >= 1 && !meter.overLimitSince) meter.overLimitSince = now;
      const graceOver = meter.overLimitSince && now.getTime() - meter.overLimitSince.getTime() > GRAINE.graceDays * DAY_MS;
      if (ratio >= GRAINE.hardStopRatio || (ratio >= 1 && graceOver)) {
        await meter.save();
        await this.sleep(meter, 'traffic');
        return;
      }
    }
    await meter.save();
  }

  /** Change le compteur d'une application (palier, options, recharge automatique). */
  async configure(
    userId: string,
    appUuid: string,
    input: { tier?: MeterTier; options?: MeterOption[]; autoRecharge?: boolean; period?: MeterPeriod }
  ): Promise<{ ok: true; meter: MeterView } | { ok: false; error: string; message: string; missingXaf?: number }> {
    const meter = await DeployMeter.findOne({ userId, appUuid });
    if (!meter) return { ok: false, error: 'meter_not_found', message: 'Application introuvable.' };

    const before = { tier: meter.tier, options: [...(meter.options ?? [])], period: meter.period ?? 'month' };
    if (input.tier) {
      if (!(input.tier in METERS)) return { ok: false, error: 'invalid_tier', message: 'Offre inconnue.' };
      if (input.tier === 'graine') {
        if (!meter.isStatic) return { ok: false, error: 'graine_static_only', message: 'L’hébergement gratuit est réservé aux sites statiques.' };
        if (!(await isPhoneVerified(userId))) {
          return { ok: false, error: 'graine_phone_required', message: 'L’hébergement gratuit demande un numéro de téléphone vérifié (un compte par numéro).' };
        }
        const used = await DeployMeter.countDocuments({ userId, tier: 'graine', status: { $ne: 'archived' }, appUuid: { $ne: appUuid } });
        if (used >= GRAINE.sitesPerAccount) return { ok: false, error: 'graine_limit', message: `L’hébergement gratuit couvre ${GRAINE.sitesPerAccount} sites par compte.` };
        if ((meter.overLimitMonths ?? 0) >= GRAINE.overLimitMonthsBeforeVitrine) {
          return { ok: false, error: 'graine_over_limit', message: 'Ce site a dépassé son trafic gratuit deux mois de suite : la Vitrine le remet en ligne.' };
        }
      }
      meter.tier = input.tier;
      if (input.tier === 'veille' || input.tier === 'graine') meter.set('lastChargedDay', undefined);
    }
    if (input.options) meter.options = input.options.filter((option) => option in METER_OPTIONS);
    if (input.period) meter.period = input.period;
    if (input.autoRecharge !== undefined) meter.autoRecharge = input.autoRecharge;

    // Changer d'offre en cours de période : les jours non utilisés reviennent en crédits (règle R6), et la nouvelle
    // période est payée tout de suite.
    const changed = before.tier !== meter.tier || before.period !== meter.period || before.options.join() !== (meter.options ?? []).join();
    if (changed && meter.paidUntil && meter.paidUntil > new Date() && meter.lastCoveredBy === 'wallet') {
      await this.refundUnused(meter, before);
      meter.set('paidUntil', undefined);
    }
    await meter.save();

    // Un compteur payant choisi sur une application endormie la réveille, si le jour est couvert.
    if (meter.status !== 'active' && meter.tier !== 'veille') {
      const woke = await this.wake(userId, appUuid);
      if (!woke.ok) return woke;
    } else {
      await this.writeState(appUuid, meter.status, meter.tier);
    }
    return { ok: true, meter: this.view(meter.toObject()) };
  }

  /** Réveille une application : le jour en cours est payé tout de suite. */
  async wake(userId: string, appUuid: string): Promise<{ ok: true; meter: MeterView } | { ok: false; error: string; message: string; missingXaf?: number }> {
    const meter = await DeployMeter.findOne({ userId, appUuid });
    if (!meter) return { ok: false, error: 'meter_not_found', message: 'Application introuvable.' };
    // Mis en veille par l'équipe après un signalement (idem-admin) : seule l'équipe le remet en ligne.
    if (meter.asleepReason === 'report') {
      return { ok: false, error: 'reported', message: 'Ce site a été mis en veille après un signalement. Écrivez à IDEM depuis la page de contact pour le faire réexaminer.' };
    }
    if (meter.tier === 'veille') {
      return { ok: false, error: 'tier_required', message: `Choisissez un abonnement (à partir de ${Math.ceil(METERS.vitrine.monthlyXaf / 25)} crédits par mois) pour réveiller l’application.` };
    }
    if (meter.tier === 'graine') {
      // Une Graine se réveille d'un clic après l'inactivité ; après le trafic, seulement le mois suivant (ou en Vitrine).
      if (meter.asleepReason === 'traffic') {
        return { ok: false, error: 'graine_over_limit', message: 'Le trafic gratuit de ce mois est épuisé : passez à la Vitrine, ou le site revient le mois prochain.' };
      }
      meter.status = 'active';
      meter.set('sleepingSince', undefined);
      meter.set('asleepReason', undefined);
      meter.lastModifiedAt = new Date();
      meter.inactivityAlerts = [];
      await meter.save();
      await this.writeState(appUuid, 'active', meter.tier);
      return { ok: true, meter: this.view(meter.toObject()) };
    }

    const covered = await this.chargeDay(meter, new Date());
    if (!covered.ok) {
      return { ok: false, error: 'insufficient_balance', message: `Il vous manque ${Math.ceil(covered.missingXaf / 25)} crédits pour cet abonnement.`, missingXaf: covered.missingXaf };
    }
    meter.status = 'active';
    meter.set('sleepingSince', undefined);
    meter.set('alertSentAt', undefined);
    await meter.save();
    await this.writeState(appUuid, 'active', meter.tier);
    return { ok: true, meter: this.view(meter.toObject()) };
  }

  /**
   * Après une recharge : les applications endormies faute de solde (compteur payant) se réveillent
   * d'elles-mêmes, tant que le portefeuille couvre leur journée. Les archivées restent archivées.
   */
  async wakeAfterTopUp(userId: string): Promise<number> {
    const asleep = await DeployMeter.find({ userId, status: 'asleep', tier: { $ne: 'veille' }, asleepReason: { $ne: 'report' } }).sort({ sleepingSince: -1 }).select('appUuid').lean();
    let woke = 0;
    for (const meter of asleep) {
      const result = await this.wake(userId, meter.appUuid).catch(() => null);
      if (!result?.ok) break;
      woke += 1;
    }
    if (woke) logger.info('meters.woke_after_topup', { event: 'meters.woke_after_topup', userId, woke });
    return woke;
  }

  /**
   * Le passage quotidien : chaque compteur actif est couvert pour la journée, ou s'endort. Les
   * applications endormies depuis plus de 30 jours sont archivées.
   */
  async runDaily(now = new Date()): Promise<{ charged: number; slept: number; archived: number }> {
    const today = dayKey(now);
    let charged = 0;
    let slept = 0;

    const due = await DeployMeter.find({ status: 'active', $or: [{ lastChargedDay: { $exists: false } }, { lastChargedDay: { $ne: today } }] }).limit(5000);
    for (const meter of due) {
      try {
        if (meter.tier === 'graine') {
          await this.checkInactivity(meter, now);
          if (meter.status === 'active') {
            meter.lastChargedDay = today;
            meter.lastCoveredBy = 'free';
            await meter.save();
          }
          continue;
        }
        if (meter.tier === 'veille') {
          const freeUntil = new Date(meter.createdAt.getTime() + VEILLE_TRIAL_DAYS * DAY_MS);
          // La bêta et un abonnement iDeploy d'avant le portefeuille gardent l'application allumée.
          if (now > freeUntil && (await this.keptAwake(meter))) {
            meter.lastChargedDay = today;
            meter.lastCoveredBy = 'pass';
            await meter.save();
            continue;
          }
          if (now > freeUntil) {
            await this.sleep(meter, 'trial');
            slept += 1;
          }
          continue;
        }
        const result = await this.chargeDay(meter, now);
        if (result.ok) {
          charged += 1;
          await this.alertIfLow(meter, now);
        } else {
          await this.sleep(meter, 'balance');
          slept += 1;
        }
      } catch (error: any) {
        logger.error(`meters.daily_failed: ${error.message}`, { event: 'meters.daily_failed', appUuid: meter.appUuid });
      }
    }

    const archiveBefore = new Date(now.getTime() - METER_SLEEP_GRACE_DAYS * DAY_MS);
    const stale = await DeployMeter.find({ status: 'asleep', sleepingSince: { $lte: archiveBefore } });
    for (const meter of stale) {
      meter.status = 'archived';
      await meter.save();
      await this.writeState(meter.appUuid, 'archived', meter.tier);
    }

    if (charged || slept || stale.length) logger.info('meters.daily', { event: 'meters.daily', charged, slept, archived: stale.length });
    return { charged, slept, archived: stale.length };
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  /** Bêta, ou abonnement iDeploy payé avant la bascule (jusqu'à son échéance) : rien n'est dû. */
  private async keptAwake(meter: DeployMeterDocument): Promise<boolean> {
    const entitlements = await entitlementsService.resolve(meter.userId);
    if (entitlements.beta.active) return true;
    const legacy = entitlements.engines.ideploy;
    return Boolean(legacy && !legacy.complimentary && legacy.status !== 'free' && !legacy.productCode.endsWith('-free') && legacy.productCode !== 'ideploy-hobby');
  }


  /**
   * Couvre la journée : bêta, forfait ou jours de Vitrine prépayés (jour par jour), sinon la PÉRIODE payée au solde
   * (`paidUntil`) ; à l'échéance, la période suivante est débitée au mois ou à l'année.
   */
  private async chargeDay(meter: DeployMeterDocument, now: Date): Promise<{ ok: true } | { ok: false; missingXaf: number }> {
    const today = dayKey(now);
    const period: MeterPeriod = meter.period ?? 'month';
    const price = meterPeriodXaf(meter.tier, meter.options, period);
    const optionsXaf = meterPeriodXaf('veille', meter.options, period);
    const entitlements = await entitlementsService.resolve(meter.userId);

    const done = async (by: DeployMeterDocument['lastCoveredBy']) => {
      meter.lastChargedDay = today;
      meter.lastCoveredBy = by;
      await meter.save();
      return { ok: true as const };
    };

    if (price === 0) return done('free');
    if (await this.keptAwake(meter)) return done('pass');
    // La période déjà payée couvre la journée.
    if (meter.paidUntil && meter.paidUntil > now) return done('wallet');

    // Le forfait couvre le palier (les options restent à payer, à la période).
    let due = price;
    let tierCoveredBy: 'pass' | 'prepaid' | null = null;
    if (await this.coveredByPass(meter, entitlements)) {
      due = optionsXaf;
      tierCoveredBy = 'pass';
    }

    // Les jours de Vitrine prépayés couvrent une Vitrine, jour par jour.
    if (!tierCoveredBy && meter.tier === 'vitrine') {
      const prepaid = await creditLedgerService.debit(meter.userId, 'vitrine_days', 1, { action: 'meter_vitrine', element: meter.appUuid, note: `Vitrine ${meter.appName ?? meter.appUuid} — jour prépayé` });
      if (prepaid.allowed) {
        due = optionsXaf;
        tierCoveredBy = 'prepaid';
      }
    }

    if (due === 0) return done(tierCoveredBy ?? 'pass');

    // Idem Builders : le palier payé au solde coûte moins cher ; les options restent au prix plein.
    if (!tierCoveredBy && (await isActiveBuilder(meter.userId))) {
      due = builderHostingPriceXaf(price - optionsXaf) + optionsXaf;
    }

    const until = new Date(now.getTime() + METER_PERIOD_DAYS[period] * DAY_MS);
    const spend = await walletService.spend(meter.userId, {
      priceXaf: due,
      label: `${METERS[meter.tier].label} ${period === 'year' ? '1 an' : '1 mois'} — ${meter.appName ?? meter.appUuid} (${today})`,
      action: period === 'year' ? 'meter_year' : 'meter_month',
      element: meter.appUuid,
      feature: 'ideploy',
    });
    if (!spend.allowed) return { ok: false, missingXaf: spend.missingXaf };
    meter.paidUntil = until;
    meter.set('lastPaidXaf', due);
    meter.set('renewalReminders', []);
    await entitlementsService.invalidate(meter.userId);
    return done('wallet');
  }

  /** Rend en crédits les jours non utilisés de la période payée (changement d'offre, arrêt). */
  private async refundUnused(meter: DeployMeterDocument, before: { tier: MeterTier; options: MeterOption[]; period: MeterPeriod }): Promise<void> {
    if (!meter.paidUntil) return;
    const paid = Number(meter.get('lastPaidXaf') ?? meterPeriodXaf(before.tier, before.options, before.period));
    const total = METER_PERIOD_DAYS[before.period] * DAY_MS;
    const left = Math.max(0, meter.paidUntil.getTime() - Date.now());
    const units = Math.floor((paid * left) / total / 25) * 25;
    if (units <= 0) return;
    await walletService.credit(meter.userId, units, 'refund', { action: 'meter_prorata', element: meter.appUuid, note: `${METERS[before.tier].label} — jours non utilisés rendus` });
  }

  /** Graine : veille après 60 jours sans visite humaine ni modification, avec alertes à J-14 et J-3. */
  private async checkInactivity(meter: DeployMeterDocument, now: Date): Promise<void> {
    if (meter.status !== 'active') return;
    const last = Math.max(meter.lastHumanVisitAt?.getTime() ?? 0, meter.lastModifiedAt?.getTime() ?? 0, meter.createdAt.getTime());
    const daysIdle = Math.floor((now.getTime() - last) / DAY_MS);
    const daysLeft = GRAINE.inactiveDays - daysIdle;
    if (daysLeft <= 0) {
      await this.sleep(meter, 'inactive');
      return;
    }
    const sent = meter.inactivityAlerts ?? [];
    const step = GRAINE.inactivityAlertDays.find((d) => daysLeft <= d && !sent.includes(d));
    if (step === undefined) return;
    meter.inactivityAlerts = [...sent, step];
    await meter.save();
    await this.notify(meter.userId, (firstName) =>
      graineInactivityAlert({ firstName, appName: meter.appName ?? 'Votre site', daysLeft, keepUrl: `${DEPLOY_URL}/applications/${meter.appUuid}` }),
      'graine_inactive', meter.appUuid);
  }

  /** Croissance couvre une Vitrine, Entreprise une Application (la plus ancienne de chaque palier). */
  private async coveredByPass(meter: DeployMeterDocument, entitlements: Awaited<ReturnType<typeof entitlementsService.resolve>>): Promise<boolean> {
    const passes = entitlements.offer.passes;
    const tiers: MeterTier[] = [];
    if (passes.entreprise) tiers.push('application', 'vitrine');
    else if (passes.croissance) tiers.push('vitrine');
    if (!tiers.includes(meter.tier)) return false;
    const first = await DeployMeter.findOne({ userId: meter.userId, tier: meter.tier, status: 'active' }).sort({ createdAt: 1 }).select('appUuid').lean();
    return first?.appUuid === meter.appUuid;
  }

  private async sleep(meter: DeployMeterDocument, reason: 'balance' | 'trial' | 'traffic' | 'inactive'): Promise<void> {
    meter.status = 'asleep';
    meter.sleepingSince = new Date();
    meter.asleepReason = reason;
    await meter.save();
    await this.writeState(meter.appUuid, 'asleep', meter.tier);
    await this.notify(meter.userId, (firstName) =>
      meterAsleep({ firstName, appName: meter.appName ?? 'Votre application', reason, wakeUrl: `${DEPLOY_URL}/applications/${meter.appUuid}` }),
      'meter_asleep',
      meter.appUuid
    );
  }

  /**
   * Avant l'échéance d'une période : rappels de l'annuel à J-30, J-7 et J-1 (règle R6) ; alerte quand le solde ne
   * couvre pas le renouvellement (à J-3).
   */
  private async alertIfLow(meter: DeployMeterDocument, now = new Date()): Promise<void> {
    if (!meter.paidUntil || meter.lastCoveredBy !== 'wallet') return;
    const period: MeterPeriod = meter.period ?? 'month';
    const daysLeft = Math.ceil((meter.paidUntil.getTime() - now.getTime()) / DAY_MS);
    const renewalXaf = meterPeriodXaf(meter.tier, meter.options, period);

    if (period === 'year') {
      const sent: number[] = (meter.get('renewalReminders') as number[] | undefined) ?? [];
      const step = [30, 7, 1].find((d) => daysLeft <= d && !sent.includes(d));
      if (step !== undefined) {
        meter.set('renewalReminders', [...sent, step]);
        await meter.save();
        await this.notify(meter.userId, (firstName) =>
          meterAnnualRenewalReminder({ firstName, appName: meter.appName ?? 'Votre application', renewalXaf, dueDate: meter.paidUntil!, daysLeft, manageUrl: `${DEPLOY_URL}/applications/${meter.appUuid}` }),
          'meter_annual_reminder', meter.appUuid);
      }
    }

    if (daysLeft > METER_ALERT_DAYS) return;
    if (meter.alertSentAt && now.getTime() - meter.alertSentAt.getTime() < METER_ALERT_DAYS * DAY_MS) return;
    const walletXaf = await walletService.balance(meter.userId);
    if (walletXaf >= renewalXaf) return;
    meter.alertSentAt = now;
    await meter.save();
    await this.notify(meter.userId, (firstName) =>
      meterLowBalance({ firstName, appName: meter.appName ?? 'Votre application', renewalXaf, period, dueDate: meter.paidUntil!, walletXaf, topupUrl: `${CONSOLE_URL}/account/wallet` }),
      'meter_low_balance',
      meter.appUuid
    );
  }

  private async notify(userId: string, render: (firstName?: string) => { subject: string; html: string; text: string }, template: string, relatedId: string): Promise<void> {
    try {
      const user = await User.findOne({ uid: userId }).select('email displayName').lean();
      if (!user?.email) return;
      const firstName = (user as { displayName?: string }).displayName?.split(' ')[0];
      const email = render(firstName);
      await transactionalEmailService.send({ to: user.email, ...email, template, relatedId, relatedType: 'meter', userId });
    } catch (error: any) {
      logger.warn(`meters.notify_failed: ${error.message}`, { event: 'meters.notify_failed', userId });
    }
  }

  /** État voulu, lu par iDeploy (`idem_app_meters`). */
  private async writeState(appUuid: string, status: 'active' | 'asleep' | 'archived', tier: MeterTier): Promise<void> {
    try {
      await pool.query(
        `INSERT INTO idem_app_meters (application_uuid, status, tier, updated_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (application_uuid) DO UPDATE SET status = EXCLUDED.status, tier = EXCLUDED.tier, updated_at = now()`,
        [appUuid, status, tier]
      );
    } catch (error: any) {
      logger.error(`meters.state_write_failed: ${error.message}`, { event: 'meters.state_write_failed', appUuid, status });
    }
  }

  private view(meter: { appUuid: string; appName?: string; tier: MeterTier; options: MeterOption[]; status: MeterView['status']; autoRecharge: boolean; lastCoveredBy?: string; sleepingSince?: Date; createdAt?: Date; period?: MeterPeriod; paidUntil?: Date; asleepReason?: string; isStatic?: boolean; trafficBytes?: number }, app?: { name: string; status: string; fqdn: string | null }): MeterView {
    const period: MeterPeriod = meter.period ?? 'month';
    return {
      period,
      periodXaf: meterPeriodXaf(meter.tier, meter.options ?? [], period),
      paidUntil: meter.paidUntil,
      asleepReason: meter.asleepReason,
      isStatic: meter.isStatic,
      ...(meter.tier === 'graine' ? { trafficRatio: (meter.trafficBytes ?? 0) / GRAINE.monthlyBytesPerSite } : {}),
      appUuid: meter.appUuid,
      appName: app?.name ?? meter.appName ?? meter.appUuid,
      appStatus: app?.status,
      fqdn: app?.fqdn,
      tier: meter.tier,
      options: meter.options ?? [],
      status: meter.status,
      perDayXaf: meterDailyXaf(meter.tier, meter.options ?? []),
      autoRecharge: meter.autoRecharge,
      coveredBy: meter.lastCoveredBy,
      sleepingSince: meter.sleepingSince,
      freeUntil: meter.tier === 'veille' && meter.createdAt ? new Date(new Date(meter.createdAt).getTime() + VEILLE_TRIAL_DAYS * DAY_MS) : undefined,
    };
  }
}

/** Pack de construction statique d'iDeploy : un site sans serveur, servi par le serveur web partagé. */
export function isStaticBuildPack(buildPack: string | null | undefined): boolean {
  return buildPack === 'static';
}

export const deployMeterService = new DeployMeterService();
export default deployMeterService;
