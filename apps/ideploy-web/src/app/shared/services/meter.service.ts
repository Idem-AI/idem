import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';

export type MeterTier = 'graine' | 'veille' | 'vitrine' | 'application' | 'application_plus' | 'boutique';
export type MeterPeriod = 'month' | 'year';

export interface AppMeter {
  appUuid: string;
  appName: string;
  appStatus?: string;
  fqdn?: string | null;
  tier: MeterTier;
  options: string[];
  status: 'active' | 'asleep' | 'archived';
  /** Prix de la période choisie (mois ou an), en unités de solde (1 crédit = 25). */
  periodXaf: number;
  period: MeterPeriod;
  /** Équivalent journalier (jours couverts). */
  perDayXaf: number;
  paidUntil?: string;
  asleepReason?: 'balance' | 'trial' | 'traffic' | 'inactive';
  isStatic?: boolean;
  /** Graine : part du trafic gratuit consommée ce mois. */
  trafficRatio?: number;
  autoRecharge: boolean;
  coveredBy?: string;
  sleepingSince?: string;
  freeUntil?: string;
}

export interface MetersView {
  meters: AppMeter[];
  walletXaf: number;
  /** Jours que le portefeuille couvre au rythme actuel (`null` : rien ne se paie). */
  daysCovered: number | null;
  /** Numéro vérifié : condition de l'hébergement gratuit Graine (un compte par numéro). */
  phoneVerified?: boolean;
}

export interface MeterCatalog {
  meters: { tier: MeterTier; label: string; monthlyXaf: number; annualXaf: number; description: string }[];
  meterOptions: { code: string; label: string; monthlyXaf: number; annualXaf: number }[];
  graine?: { sitesPerAccount: number; monthlyBytesPerSite: number };
  domains: Record<string, { registrar: string; priceXaf: number; renewalXaf: number; packXaf: number }>;
}

/** Un domaine de l'utilisateur, tenu par iDomain (relayé par l'API IDEM). */
export interface UserDomain {
  id: string;
  name: string;
  status: string;
  expiresAt: string | null;
  renewalXaf: number | null;
}

/**
 * L'hébergement d'iDeploy, tenu par l'API IDEM (`/billing/deploy/meters`) : 5 sites statiques gratuits (Graine),
 * puis un abonnement par application, au mois ou à l'année, payé en crédits depuis le solde IDEM. iDeploy
 * applique l'état voulu (allumée, endormie) ; il ne facture rien lui-même.
 */
@Injectable({ providedIn: 'root' })
export class MeterService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.services.api.url}/billing`;

  /** Solde du portefeuille, pour la barre du haut. `null` tant que rien n'est chargé. */
  readonly walletXaf = signal<number | null>(null);

  list(): Observable<MetersView> {
    return this.http.get<MetersView>(`${this.base}/deploy/meters`, { withCredentials: true }).pipe(tap((view) => this.walletXaf.set(view.walletXaf)));
  }

  catalog(): Observable<MeterCatalog> {
    return this.http.get<MeterCatalog>(`${this.base}/offers`, { withCredentials: true });
  }

  configure(appUuid: string, patch: { tier?: MeterTier; options?: string[]; autoRecharge?: boolean; period?: MeterPeriod }): Observable<{ ok: true; meter: AppMeter }> {
    return this.http.put<{ ok: true; meter: AppMeter }>(`${this.base}/deploy/meters/${encodeURIComponent(appUuid)}`, patch, { withCredentials: true });
  }

  wake(appUuid: string): Observable<{ ok: true; meter: AppMeter }> {
    return this.http.post<{ ok: true; meter: AppMeter }>(`${this.base}/deploy/meters/${encodeURIComponent(appUuid)}/wake`, {}, { withCredentials: true });
  }

  /** Les domaines de l'utilisateur : iDomain en est la seule source, l'API IDEM les relaie. */
  domains(): Observable<{ domains: UserDomain[] }> {
    return this.http.get<{ domains: UserDomain[] }>(`${this.base}/domains`, { withCredentials: true });
  }

  /** La recharge se fait dans la console IDEM (mobile money), là où est le portefeuille. */
  topUpUrl(amountXaf?: number): string {
    return `${environment.services.console.url}/account/plans${amountXaf ? `?topup=${amountXaf}` : ''}`;
  }
}
