import { sql } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import {
  appointments,
  garages,
  notificationsLog,
  quotes,
  requestAiAnalyses,
  requestRecipients,
  requests,
  searchMisses,
} from "@/lib/db/schema";
import { decide, perRequest, perWeek, percentOf, smsCost, sumByCurrency, type Decision, type Money, type Thresholds } from "./kpi";

/**
 * §10 — indicateurs du tableau de bord, calculés à la demande sur une période glissante (en jours).
 * Aucune donnée personnelle : uniquement des nombres, des noms de garages et des textes de recherche.
 */
export type Indicators = {
  days: number;
  activeGarageDays: number;
  activeGarages: number;
  requests: { total: number; perWeek: number; byLanguage: { language: string; count: number }[]; viaGaragePage: number; viaPlatform: number };
  responseRatePercent: number | null;
  medianFirstQuoteSeconds: number | null;
  quickAnswerHours: number;
  quickAnswerPercent: number | null;
  appointmentRatePercent: number | null;
  cancellations: {
    byGarage: { garage: string; count: number }[];
    byReason: { party: "customer" | "garage"; reason: string; count: number }[];
  };
  misses: { total: number; top: { query: string; count: number }[] };
  costs: { ai: Money[]; aiPerRequest: Money[]; smsCount: number; sms: Money[]; smsPerRequest: Money[] };
  thresholds: Thresholds;
  decision: Decision;
};

// hardcode-ok: médiane (50e centile)
const MEDIAN = 0.5;

const int = (value: unknown) => Number(value ?? 0);

export async function loadIndicators(days: number): Promise<Indicators> {
  const config = getConfig();
  const [activeGarageDays, quickAnswerHours, topMisses, stopMinActiveGarages, stopMinRequests, goMinActiveGarages, goMinQuickAnswerPercent] =
    await Promise.all([
      config.getSetting("kpi.active_garage_days"),
      config.getSetting("kpi.quick_answer_hours"),
      config.getSetting("kpi.top_misses"),
      config.getSetting("kpi.stop_min_active_garages"),
      config.getSetting("kpi.stop_min_requests"),
      config.getSetting("kpi.go_min_active_garages"),
      config.getSetting("kpi.go_min_quick_answer_percent"),
    ]);
  const since = sql`now() - make_interval(days => ${days})`;
  const db = getDb();

  const [active, byChannel, answers, cancelledByGarage, cancelledByReason, misses, topMissRows, aiCosts, smsCounts] = await db.batch([
    db.execute(sql`
      select count(distinct ${requestRecipients.garageId})::int as n from ${requestRecipients}
      where ${requestRecipients.respondedAt} >= now() - make_interval(days => ${activeGarageDays})`),
    db.execute(sql`
      select ${requests.language} as language, (${requests.preferredGarageId} is not null) as via_garage, count(*)::int as n
      from ${requests} where ${requests.sentAt} >= ${since}
      group by 1, 2`),
    db.execute(sql`
      with sent as (select ${requests.id} as id, ${requests.sentAt} as sent_at from ${requests} where ${requests.sentAt} >= ${since}),
      first_quote as (
        select sent.id, min(${quotes.createdAt}) - sent.sent_at as delay
        from sent join ${quotes} on ${quotes.requestId} = sent.id group by sent.id, sent.sent_at
      )
      select
        (select count(*) from sent)::int as total,
        (select count(*) from first_quote)::int as answered,
        (select extract(epoch from percentile_cont(${MEDIAN}::float8) within group (order by delay)) from first_quote)::float8 as median_seconds,
        (select count(*) from first_quote where delay <= make_interval(hours => ${quickAnswerHours}))::int as quick,
        (select count(distinct ${appointments.requestId}) from ${appointments} join sent on sent.id = ${appointments.requestId}
          where ${appointments.status} = 'confirmed')::int as with_appointment`),
    db.execute(sql`
      select ${garages.name} as garage, count(*)::int as n
      from ${appointments} join ${garages} on ${garages.id} = ${appointments.garageId}
      where ${appointments.status} = 'cancelled' and ${appointments.cancelledAt} >= ${since}
      group by ${garages.id}, ${garages.name} order by n desc, garage`),
    db.execute(sql`
      select ${appointments.cancelledBy} as party, ${appointments.cancelReason} as reason, count(*)::int as n
      from ${appointments}
      where ${appointments.status} = 'cancelled' and ${appointments.cancelledAt} >= ${since}
      group by 1, 2 order by n desc`),
    db.execute(sql`select count(*)::int as n from ${searchMisses} where ${searchMisses.createdAt} >= ${since}`),
    db.execute(sql`
      select (array_agg(${searchMisses.query} order by ${searchMisses.createdAt} desc))[1] as query, count(*)::int as n
      from ${searchMisses} where ${searchMisses.createdAt} >= ${since}
      group by ${searchMisses.normalizedQuery} order by n desc, max(${searchMisses.createdAt}) desc
      limit ${topMisses}`),
    db.execute(sql`
      select currency, sum(amount)::float8 as amount from (
        select ${requestAiAnalyses.costCurrency} as currency, ${requestAiAnalyses.cost} as amount
        from ${requestAiAnalyses} where ${requestAiAnalyses.createdAt} >= ${since}
        union all
        select ${quotes.translationCostCurrency}, ${quotes.translationCost}
        from ${quotes} where ${quotes.createdAt} >= ${since} and ${quotes.translationCost} is not null
      ) as costs group by currency`),
    db.execute(sql`
      select ${requests.countryCode} as country_code, count(*)::int as n
      from ${notificationsLog} join ${requests} on ${requests.id} = ${notificationsLog.requestId}
      where ${notificationsLog.channel} = 'sms' and ${notificationsLog.status} = 'sent' and ${notificationsLog.createdAt} >= ${since}
      group by 1`),
  ]);

  const countries = [...new Set(smsCounts.rows.map((row) => String(row.country_code)))];
  const unitCosts = new Map(await Promise.all(countries.map(async (code) => [code, await config.getSetting("notify.sms_unit_cost", code)] as const)));

  const languages = new Map<string, number>();
  let viaGaragePage = 0;
  let viaPlatform = 0;
  for (const row of byChannel.rows) {
    const n = int(row.n);
    languages.set(String(row.language), (languages.get(String(row.language)) ?? 0) + n);
    if (row.via_garage === true) viaGaragePage += n;
    else viaPlatform += n;
  }

  const summary = answers.rows[0] ?? {};
  const total = int(summary.total);
  const quickAnswerPercent = percentOf(int(summary.quick), total);
  const activeGarages = int(active.rows[0]?.n);
  const thresholds = { stopMinActiveGarages, stopMinRequests, goMinActiveGarages, goMinQuickAnswerPercent };
  const ai = sumByCurrency(aiCosts.rows.map((row) => ({ currency: String(row.currency), amount: Number(row.amount) })));
  const smsCounted = smsCounts.rows.map((row) => ({ countryCode: String(row.country_code), count: int(row.n) }));
  const sms = smsCost(smsCounted, (code) => unitCosts.get(code) ?? null);

  return {
    days,
    activeGarageDays,
    activeGarages,
    requests: {
      total,
      perWeek: perWeek(total, days),
      byLanguage: [...languages].map(([language, count]) => ({ language, count })).sort((a, b) => b.count - a.count),
      viaGaragePage,
      viaPlatform,
    },
    responseRatePercent: percentOf(int(summary.answered), total),
    medianFirstQuoteSeconds: summary.median_seconds == null ? null : Number(summary.median_seconds),
    quickAnswerHours,
    quickAnswerPercent,
    appointmentRatePercent: percentOf(int(summary.with_appointment), total),
    cancellations: {
      byGarage: cancelledByGarage.rows.map((row) => ({ garage: String(row.garage), count: int(row.n) })),
      byReason: cancelledByReason.rows.map((row) => ({ party: row.party === "garage" ? "garage" : "customer", reason: String(row.reason), count: int(row.n) })),
    },
    misses: { total: int(misses.rows[0]?.n), top: topMissRows.rows.map((row) => ({ query: String(row.query), count: int(row.n) })) },
    costs: {
      ai,
      aiPerRequest: perRequest(ai, total),
      smsCount: smsCounted.reduce((sum, row) => sum + row.count, 0),
      sms,
      smsPerRequest: perRequest(sms, total),
    },
    thresholds,
    decision: decide({ activeGarages, requests: total, quickAnswerPercent }, thresholds),
  };
}
