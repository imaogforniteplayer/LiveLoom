import { z } from 'zod';
import type { Bucket, Stats } from './stats.ts';
import type { UniversalEvent } from './events/schema.ts';

const totalsSchema = z.object({
  comments: z.number(),
  likes: z.number(),
  gifts: z.number(),
  follows: z.number(),
  shares: z.number(),
  subscriptions: z.number(),
});
const side = z.object({ totals: totalsSchema, events: z.number() });
export const historySchema = z.object({
  sessions: z
    .array(
      z.object({
        id: z.string(),
        source: z.enum(['demo', 'live']),
        startedAt: z.string(),
        endedAt: z.string(),
        events: z.number(),
        totals: totalsSchema,
        peakViewers: z.record(z.number()),
        platforms: z.record(z.number()),
      }),
    )
    .max(200),
  /** Keyed by local calendar day, `YYYY-MM-DD`. */
  daily: z.record(z.object({ demo: side, live: side })),
});
export type History = z.infer<typeof historySchema>;
export type Totals = z.infer<typeof totalsSchema>;
export const emptyTotals = (): Totals => ({
  comments: 0,
  likes: 0,
  gifts: 0,
  follows: 0,
  shares: 0,
  subscriptions: 0,
});
export const emptyHistory = (): History => ({ sessions: [], daily: {} });
const KEEP_DAYS = 400;

export const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Adds one event to its day. Pure: returns new objects only for the touched day. */
export function addToDay(h: History, e: UniversalEvent): History {
  const key = dayKey(e.timestamp);
  const day = h.daily[key] ?? {
    demo: { totals: emptyTotals(), events: 0 },
    live: { totals: emptyTotals(), events: 0 },
  };
  const t = { ...day[e.source].totals };
  switch (e.type) {
    case 'comment':
      t.comments++;
      break;
    case 'like':
      t.likes += e.count ?? 1;
      break;
    case 'gift':
      t.gifts += e.gift?.count ?? 1;
      break;
    case 'follow':
      t.follows++;
      break;
    case 'share':
      t.shares++;
      break;
    case 'subscription':
      t.subscriptions++;
      break;
  }
  const daily = {
    ...h.daily,
    [key]: { ...day, [e.source]: { totals: t, events: day[e.source].events + 1 } },
  };
  const keys = Object.keys(daily).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete daily[old];
  return { ...h, daily };
}

/** Archives the current session for each source that had activity. */
export function archive(h: History, stats: Stats, id: string, endedAt: string): History {
  const sessions = [...h.sessions];
  for (const source of ['live', 'demo'] as const) {
    const b: Bucket = stats[source];
    const events = Object.values(b.platforms).reduce((n, v) => n + v, 0);
    if (!events) continue;
    sessions.unshift({
      id: `${id}-${source}`,
      source,
      startedAt: b.startedAt ?? endedAt,
      endedAt,
      events,
      totals: { ...b.totals },
      peakViewers: { ...b.peakViewers },
      platforms: { ...b.platforms },
    });
  }
  return { ...h, sessions: sessions.slice(0, 200) };
}

/** Consecutive days ending at `endKey` (inclusive), oldest first. Missing days count as zero. */
export function lastDays(h: History, source: 'demo' | 'live', count: number, end = new Date()) {
  const out: { day: string; totals: Totals; events: number }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i);
    const key = dayKey(d.toISOString());
    const s = h.daily[key]?.[source];
    out.push({ day: key, totals: s?.totals ?? emptyTotals(), events: s?.events ?? 0 });
  }
  return out;
}

/** Sums days into weeks that start on Monday. */
export function weekly(days: { day: string; totals: Totals; events: number }[]) {
  const weeks = new Map<string, { week: string; totals: Totals; events: number }>();
  for (const d of days) {
    const [y, m, dd] = d.day.split('-').map(Number) as [number, number, number];
    const date = new Date(y, m - 1, dd);
    const monday = new Date(y, m - 1, dd - ((date.getDay() + 6) % 7));
    const key = dayKey(monday.toISOString());
    const w = weeks.get(key) ?? { week: key, totals: emptyTotals(), events: 0 };
    for (const k of Object.keys(w.totals) as (keyof Totals)[]) w.totals[k] += d.totals[k];
    w.events += d.events;
    weeks.set(key, w);
  }
  return [...weeks.values()];
}
