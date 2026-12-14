/**
 * §10 — calculs purs du tableau des indicateurs (sans base) : période, pourcentages, coûts par demande et seuils de décision.
 */

export type Money = { currency: string; amount: number };

export type Thresholds = {
  stopMinActiveGarages: number;
  stopMinRequests: number;
  goMinActiveGarages: number;
  goMinQuickAnswerPercent: number;
};

export type Decision = "stop" | "go" | "between";

// hardcode-ok: jours par semaine
const DAYS_PER_WEEK = 7;
// hardcode-ok: pourcentage
const PERCENT = 100;

/** Période demandée (en jours) si elle fait partie de celles du paramètre, sinon la plus longue (fenêtre des seuils). */
export function parsePeriod(raw: unknown, periods: readonly number[]): number {
  const value = typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  return periods.includes(value) ? value : Math.max(...periods);
}

/** Part en pourcentage, ou `null` si le total est nul (affiché « — » plutôt que 0 %). */
export function percentOf(part: number, total: number): number | null {
  return total > 0 ? (part / total) * PERCENT : null;
}

/** Nombre moyen par semaine sur la période. */
export function perWeek(count: number, days: number): number {
  return (count / days) * DAYS_PER_WEEK;
}

/** Additionne des montants par monnaie (aucune conversion : chaque monnaie reste à part). */
export function sumByCurrency(amounts: readonly Money[]): Money[] {
  const totals = new Map<string, number>();
  for (const { currency, amount } of amounts) totals.set(currency, (totals.get(currency) ?? 0) + amount);
  return [...totals].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => a.currency.localeCompare(b.currency));
}

/** Coût des SMS envoyés : nombre par pays × coût unitaire du pays (pays sans coût connu ignoré). */
export function smsCost(counts: readonly { countryCode: string; count: number }[], unitCost: (countryCode: string) => Money | null): Money[] {
  return sumByCurrency(
    counts.flatMap(({ countryCode, count }) => {
      const unit = unitCost(countryCode);
      return unit ? [{ currency: unit.currency, amount: unit.amount * count }] : [];
    }),
  );
}

/** Montants divisés par le nombre de demandes (vide s'il n'y a aucune demande). */
export function perRequest(totals: readonly Money[], requests: number): Money[] {
  return requests > 0 ? totals.map(({ currency, amount }) => ({ currency, amount: amount / requests })) : [];
}

/**
 * Seuils du §10 : arrêt si trop peu de garages actifs ou de demandes ; feu vert si assez de garages actifs
 * et assez de demandes avec un devis rapide ; entre les deux sinon.
 */
export function decide(
  metrics: { activeGarages: number; requests: number; quickAnswerPercent: number | null },
  thresholds: Thresholds,
): Decision {
  if (metrics.activeGarages < thresholds.stopMinActiveGarages || metrics.requests < thresholds.stopMinRequests) return "stop";
  if (metrics.activeGarages >= thresholds.goMinActiveGarages && (metrics.quickAnswerPercent ?? 0) >= thresholds.goMinQuickAnswerPercent) {
    return "go";
  }
  return "between";
}
