/**
 * Reads Twitch's public chat feed (IRC over WebSocket). Anyone can read a channel's chat without
 * signing in, which is why this needs no password and no token. It carries chat, cheers, subscriptions,
 * gifted subscriptions and raids. It does NOT carry follows (Twitch only sends those to a signed-in
 * application) and it cannot send chat.
 */
import { universalEventSchema, type UniversalEvent } from '../events/schema.ts';

export interface IrcMessage {
  tags: Record<string, string>;
  prefix: string;
  command: string;
  params: string[];
  trailing?: string;
}

export const validChannel = (s: string) => /^[a-z0-9_]{3,25}$/i.test(s);
export const cleanChannel = (s: string) => s.trim().replace(/^#/, '').toLowerCase();

const unescapeTag = (v: string) =>
  v.replace(/\\(.)/g, (_m, c: string) => ({ s: ' ', ':': ';', r: '\r', n: '\n', '\\': '\\' })[c] ?? c);

export function parseIrc(raw: string): IrcMessage | null {
  let line = raw.replace(/\r?\n$/, '');
  if (!line || line.length > 8192) return null;
  const tags: Record<string, string> = {};
  if (line.startsWith('@')) {
    const sp = line.indexOf(' ');
    if (sp < 0) return null;
    for (const pair of line.slice(1, sp).split(';')) {
      const eq = pair.indexOf('=');
      tags[eq < 0 ? pair : pair.slice(0, eq)] = eq < 0 ? '' : unescapeTag(pair.slice(eq + 1));
    }
    line = line.slice(sp + 1);
  }
  let prefix = '';
  if (line.startsWith(':')) {
    const sp = line.indexOf(' ');
    if (sp < 0) return null;
    prefix = line.slice(1, sp);
    line = line.slice(sp + 1);
  }
  let trailing: string | undefined;
  const t = line.indexOf(' :');
  if (t >= 0) {
    trailing = line.slice(t + 2);
    line = line.slice(0, t);
  }
  const [command, ...params] = line.split(' ').filter(Boolean);
  if (!command) return null;
  return { tags, prefix, command, params, trailing };
}

const TIERS: Record<string, string> = { '1000': '1', '2000': '2', '3000': '3', Prime: 'prime' };

/** Turns one chat line into a LIVELOOM event, or null for lines that are not events. */
export function fromTwitchIrc(m: IrcMessage, now: () => number = Date.now): UniversalEvent | null {
  const t = m.tags;
  const at = Number(t['tmi-sent-ts']);
  const timestamp = new Date(Number.isFinite(at) && at > 0 ? at : now()).toISOString();
  const id = t.id ? `irc-${t.id}` : `irc-${m.command}-${timestamp}-${m.prefix}`;
  const nick = m.prefix.split('!')[0] ?? '';
  const name = t['display-name'] || t.login || nick || 'Anonymous';
  const user = { id: t['user-id'] || undefined, name };
  const base = { id, platform: 'twitch', source: 'live', timestamp, user };
  const parse = (e: unknown) => {
    const r = universalEventSchema.safeParse(e);
    return r.success ? r.data : null;
  };
  if (m.command === 'PRIVMSG') {
    let text = m.trailing ?? '';
    const action = /^\u0001ACTION (.*)\u0001$/.exec(text);
    if (action) text = action[1]!;
    const bits = Number(t.bits);
    if (bits > 0)
      return parse({
        ...base,
        type: 'gift',
        message: text.slice(0, 2000) || undefined,
        gift: { name: 'Bits', count: 1 },
        value: { amount: bits, unit: 'bits' },
        metadata: { via: 'chat feed' },
      });
    if (!text) return null;
    return parse({ ...base, type: 'comment', message: text.slice(0, 2000), metadata: { via: 'chat feed' } });
  }
  if (m.command === 'USERNOTICE') {
    const kind = t['msg-id'];
    const meta = { via: 'chat feed', notice: kind ?? '' };
    if (kind === 'sub' || kind === 'resub')
      return parse({
        ...base,
        type: 'subscription',
        message: m.trailing?.slice(0, 2000) || undefined,
        metadata: { ...meta, tier: TIERS[t['msg-param-sub-plan'] ?? ''] ?? 'unknown' },
      });
    if (kind === 'submysterygift') {
      const count = Math.max(1, Number(t['msg-param-mass-gift-count']) || 1);
      return parse({ ...base, type: 'gift', gift: { name: 'Gifted subscription', count }, metadata: meta });
    }
    // Each gift inside a mass gift also arrives as its own notice; the mass gift above already counted them.
    if (kind === 'subgift' && !t['msg-param-community-gift-id'] && !t['msg-param-origin-id'])
      return parse({
        ...base,
        type: 'gift',
        gift: { name: 'Gifted subscription', count: 1 },
        metadata: meta,
      });
    if (kind === 'raid')
      return parse({
        ...base,
        type: 'raid',
        count: Math.max(0, Number(t['msg-param-viewerCount']) || 0),
        metadata: meta,
      });
  }
  return null;
}
