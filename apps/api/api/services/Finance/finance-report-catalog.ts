
import type { SectionContent } from '@idem/graphic-engine';
import { coverContent } from '@idem/graphic-engine';
import type { AccountingJurisdiction } from '../common/accounting-jurisdiction';
import type { FinanceComputed, FinanceModel } from '../../models/finance.model';
import { fiscalYearPeriod } from '../../models/finance.model';
import { compact, pct } from './finance-report.template';

/** Couverture du rapport financier : des mots fixes, partagés avec le reste du livrable (devise, exercices). */
export function financeReportCoverCatalogSection(o: {
  companyName: string;
  currency: string;
  exercises: number;
  dateLabel: string;
}): SectionContent {
  return coverContent({
    id: 'cover',
    brandName: o.companyName,
    documentLabel: 'Rapport financier',
    promise: `États financiers prévisionnels sur ${o.exercises} exercices, seuil de rentabilité et ratios de gestion, en ${o.currency}.`,
    dateLabel: o.dateLabel,
  });
}

export function financeReportSummaryCatalogSection(o: {
  finance: FinanceModel;
  jurisdiction: AccountingJurisdiction;
  currency: string;
}): SectionContent {
  const k = o.finance.computed as FinanceComputed;
  const ce = k.compteExploitation;
  const labels = k.fiscalYearLabels;
  const first = ce[0];
  const last = ce[ce.length - 1];
  const seuil = k.seuilRentabilite[0];
  const funding = k.fundingPlan;
  const besoin = funding.besoinDeFinancement;

  const heroItem =
    besoin > 0
      ? { value: compact(besoin, o.currency), label: 'Besoin de financement', note: `Coût total ${compact(funding.coutTotalProjet, o.currency)}` }
      : { value: pct(funding.couverturePct), label: 'Couverture du plan de financement', note: `Coût total ${compact(funding.coutTotalProjet, o.currency)}` };

  const margeNette = first?.chiffreAffaires ? (first.resultatNet / first.chiffreAffaires) * 100 : 0;
  const margeNetteFin = last?.chiffreAffaires ? (last.resultatNet / last.chiffreAffaires) * 100 : 0;

  return {
    id: 'summary',
    role: 'data',
    title: 'Synthèse financière',
    lede:
      `Prévisions établies sur ${ce.length} exercices, ${fiscalYearPeriod(o.finance.fiscalCalendar, 0)} pour le premier. ` +
      `${o.jurisdiction.frameworkLabel} · ${o.jurisdiction.country}. Tous les montants sont en ${o.currency}.`,
    blocks: [
      { id: 'headline', kind: 'metrics', items: [heroItem] },
      {
        id: 'key-figures',
        kind: 'metrics',
        items: [
          { value: compact(first?.chiffreAffaires ?? 0, o.currency), label: `Chiffre d'affaires ${labels[0]}` },
          { value: compact(first?.resultatNet ?? 0, o.currency), label: `Résultat net ${labels[0]}`, note: `Marge nette ${pct(margeNette)}` },
          { value: pct(first?.tauxMargePct ?? 0), label: 'Marge sur coûts variables' },
          { value: seuil ? `${Math.round(seuil.pointMortJours)} j` : '—', label: 'Point mort', note: seuil ? `Seuil ${compact(seuil.seuilRentabilite, o.currency)}` : undefined },
          { value: compact(last?.resultatNet ?? 0, o.currency), label: `Résultat net ${labels[labels.length - 1]}`, note: `Marge nette ${pct(margeNetteFin)}` },
        ],
      },
      {
        id: 'trend',
        kind: 'chart',
        chartType: 'groupedBar',
        title: "Chiffre d'affaires et résultat net",
        labels,
        series: [
          { name: "Chiffre d'affaires", data: ce.map((row) => row.chiffreAffaires) },
          { name: 'Résultat net', data: ce.map((row) => row.resultatNet) },
        ],
        readingKey:
          ce.length > 1 && first?.chiffreAffaires
            ? `Le résultat net représente ${pct(margeNette)} du chiffre d'affaires au premier exercice et ${pct(margeNetteFin)} au dernier.`
            : "Le chiffre d'affaires porte la trajectoire ; le résultat net en mesure la conversion.",
      },
    ],
  };
}
