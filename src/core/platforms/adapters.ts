/**
 * Pure translators from official platform payloads to the universal event.
 * These do NOT connect to any platform: OAuth, sockets and webhook signature
 * verification are still to be built (see docs/ROADMAP.md).
 */
import { z } from 'zod';
import { universalEventSchema, type UniversalEvent } from '../events/schema.ts';

const str = z.string();
const optStr = z.string().nullish();
const https = (u: string | null | undefined) => (u?.startsWith('https://') ? u : undefined);
const build = (input: unknown): UniversalEvent | null => {
  const r = universalEventSchema.safeParse(input);
  return r.success ? r.data : null;
};

const twitchUser = (id: string | null | undefined, name: string | null | undefined) =>
  name ? { id: id ?? undefined, name } : { name: 'Anonymous' };

/** `type` and `event` come from an EventSub notification; id and timestamp from its metadata. */
export function fromTwitch(
  type: string,
  event: unknown,
  messageId: string,
  timestamp: string,
): UniversalEvent | null {
  const e = z.record(z.unknown()).safeParse(event);
  if (!e.success) return null;
  const d = e.data as Record<string, any>;
  const base = {
    id: messageId,
    platform: 'twitch',
    source: 'live',
    timestamp,
    metadata: { eventType: type },
  };
  const user = twitchUser(d.user_id, d.user_name);
  switch (type) {
    case 'channel.chat.message':
      return build({
        ...base,
        type: 'comment',
        user: twitchUser(d.chatter_user_id, d.chatter_user_name),
        message: d.message?.text,
      });
    case 'channel.follow':
      return build({ ...base, type: 'follow', user });
    case 'channel.subscribe':
      return build({
        ...base,
        type: 'subscription',
        user,
        metadata: { eventType: type, tier: String(d.tier), gifted: Boolean(d.is_gift) },
      });
    case 'channel.subscription.gift':
      return build({ ...base, type: 'gift', user, gift: { name: 'Gifted subscription', count: d.total } });
    case 'channel.cheer':
      return build({
        ...base,
        type: 'gift',
        user,
        message: d.message,
        gift: { name: 'Bits', count: 1 },
        value: { amount: d.bits, unit: 'bits' },
      });
    case 'channel.raid':
      return build({
        ...base,
        type: 'raid',
        user: twitchUser(d.from_broadcaster_user_id, d.from_broadcaster_user_name),
        count: d.viewers,
      });
    default:
      return null;
  }
}

const kickUser = z.object({ user_id: z.number().nullish(), username: optStr, profile_picture: optStr });
const toKickUser = (u: unknown) => {
  const r = kickUser.safeParse(u);
  if (!r.success || !r.data.username) return { name: 'Anonymous' };
  return {
    id: r.data.user_id == null ? undefined : String(r.data.user_id),
    name: r.data.username,
    avatarUrl: https(r.data.profile_picture),
  };
};

/** `type` is the Kick-Event-Type header; `messageId` and `timestamp` come from the delivery headers. */
export function fromKick(
  type: string,
  body: unknown,
  messageId: string,
  timestamp: string,
): UniversalEvent | null {
  if (!body || typeof body !== 'object') return null;
  const d = body as Record<string, any>;
  const base = {
    id: d.message_id ?? messageId,
    platform: 'kick',
    source: 'live',
    timestamp: d.created_at ?? timestamp,
    metadata: { eventType: type },
  };
  switch (type) {
    case 'chat.message.sent':
      return build({ ...base, type: 'comment', user: toKickUser(d.sender), message: d.content });
    case 'channel.followed':
      return build({ ...base, type: 'follow', user: toKickUser(d.follower) });
    case 'channel.subscription.new':
      return build({ ...base, type: 'subscription', user: toKickUser(d.subscriber) });
    case 'channel.subscription.gifts':
      return Array.isArray(d.giftees)
        ? build({
            ...base,
            type: 'gift',
            user: toKickUser(d.gifter),
            gift: { name: 'Gifted subscription', count: d.giftees.length },
          })
        : null;
    default:
      return null;
  }
}

const youtubeMessage = z.object({
  id: str,
  snippet: z.object({
    type: str,
    publishedAt: str,
    displayMessage: optStr,
    superChatDetails: z.object({ amountMicros: z.coerce.number(), currency: str }).partial().nullish(),
    giftDetails: z
      .object({ giftName: str, jewelsAmount: z.coerce.number(), comboCount: z.coerce.number() })
      .partial()
      .nullish(),
  }),
  authorDetails: z.object({ channelId: str, displayName: str, profileImageUrl: optStr }),
});

export function fromYouTube(resource: unknown): UniversalEvent | null {
  const r = youtubeMessage.safeParse(resource);
  if (!r.success) return null;
  const { id, snippet: s, authorDetails: a } = r.data;
  const base = {
    id,
    platform: 'youtube',
    source: 'live',
    timestamp: s.publishedAt,
    metadata: { eventType: s.type },
    user: { id: a.channelId, name: a.displayName, avatarUrl: https(a.profileImageUrl) },
    message: s.displayMessage ?? undefined,
  };
  switch (s.type) {
    case 'textMessageEvent':
      return build({ ...base, type: 'comment' });
    case 'newSponsorEvent':
    case 'memberMilestoneChatEvent':
      return build({ ...base, type: 'subscription' });
    case 'superChatEvent': {
      const sc = s.superChatDetails;
      if (sc?.amountMicros == null || !sc.currency) return null;
      return build({
        ...base,
        type: 'gift',
        gift: { name: 'Super Chat', count: 1 },
        value: { amount: sc.amountMicros / 1e6, unit: sc.currency },
      });
    }
    case 'giftEvent': {
      const g = s.giftDetails;
      if (!g?.giftName) return null;
      return build({
        ...base,
        type: 'gift',
        gift: { name: g.giftName, count: Math.max(1, g.comboCount ?? 1) },
        value: g.jewelsAmount == null ? undefined : { amount: g.jewelsAmount, unit: 'jewels' },
      });
    }
    default:
      return null;
  }
}
