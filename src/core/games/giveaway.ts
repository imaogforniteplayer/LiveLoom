import type { UniversalEvent } from '../events/schema.ts';
import type { RandomInt } from './wheel.ts';

export interface Entry {
  key: string;
  name: string;
  platform: string;
  tickets: number;
}
export interface Winner {
  name: string;
  platform: string;
  at: number;
  entrants: number;
  tickets: number;
  totalTickets: number;
  source: 'demo' | 'live';
}
export interface Giveaway {
  open: boolean;
  keyword: string;
  maxPerUser: number;
  source: 'demo' | 'live';
  entries: Entry[];
  winners: Winner[];
}

/** What an overlay may show of a giveaway: whether it is open, how many entered, and the latest winner. */
export interface GiveawayView {
  open: boolean;
  keyword: string;
  entries: number;
  winner: string | null;
  source: 'demo' | 'live';
}
export const giveawayView = (g: Giveaway): GiveawayView => ({
  open: g.open,
  keyword: g.keyword,
  entries: g.entries.length,
  winner: g.winners[0]?.name ?? null,
  source: g.source,
});

export const newGiveaway = (): Giveaway => ({
  open: false,
  keyword: '!enter',
  maxPerUser: 1,
  source: 'demo',
  entries: [],
  winners: [],
});

/** Only events from the giveaway's own source count, so demo viewers can never win a live draw. */
export function enter(g: Giveaway, e: UniversalEvent): Giveaway {
  if (!g.open || e.source !== g.source || e.type !== 'comment' || !e.user) return g;
  if (e.message?.trim().toLowerCase() !== g.keyword.toLowerCase()) return g;
  const key = `${e.platform}:${e.user.id ?? e.user.name}`;
  const found = g.entries.find((x) => x.key === key);
  if (!found)
    return { ...g, entries: [...g.entries, { key, name: e.user.name, platform: e.platform, tickets: 1 }] };
  if (found.tickets >= g.maxPerUser) return g;
  return { ...g, entries: g.entries.map((x) => (x === found ? { ...x, tickets: x.tickets + 1 } : x)) };
}

/** Draws one winner weighted by tickets and removes them from the pool. */
export function draw(g: Giveaway, randomInt: RandomInt, now: number): Giveaway {
  const totalTickets = g.entries.reduce((n, x) => n + x.tickets, 0);
  if (!totalTickets) return g;
  let roll = randomInt(totalTickets);
  const winner = g.entries.find((x) => (roll -= x.tickets) < 0)!;
  const record: Winner = {
    name: winner.name,
    platform: winner.platform,
    at: now,
    entrants: g.entries.length,
    tickets: winner.tickets,
    totalTickets,
    source: g.source,
  };
  return {
    ...g,
    open: false,
    entries: g.entries.filter((x) => x !== winner),
    winners: [record, ...g.winners].slice(0, 50),
  };
}
