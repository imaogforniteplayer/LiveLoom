/**
 * Turns what the TikTok connector library reports into LiveLoom events. TikTok has no public API for live
 * events, so this relies on the library's reading of TikTok's own web traffic. The field names below follow
 * that library's documentation but have not been checked against a real live stream, and TikTok can change
 * them at any time. Every reader is tolerant: a missing field produces a plainer event, never a crash.
 */
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const num = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : undefined);

function who(d) {
  const id = text(d?.user?.uniqueId ?? d?.uniqueId, 60) ?? text(d?.user?.userId ?? d?.userId, 60);
  if (!id) return undefined;
  const name = text(d?.user?.nickname ?? d?.nickname, 60) ?? id;
  const avatar = d?.user?.profilePictureUrl ?? d?.profilePictureUrl;
  return {
    id,
    name,
    ...(typeof avatar === 'string' && /^https:\/\//.test(avatar) && avatar.length < 2000
      ? { avatarUrl: avatar }
      : {}),
  };
}
let seq = 0;
const base = (type) => ({
  id: `tiktok-${Date.now()}-${++seq}`,
  platform: 'tiktok',
  type,
  source: 'live',
  timestamp: new Date().toISOString(),
  metadata: {},
});

/** Returns a LiveLoom event, or null for things that are not worth sending. */
export function mapEvent(kind, d) {
  const user = who(d);
  switch (kind) {
    case 'chat': {
      const message = text(d?.comment, 500);
      return message ? { ...base('comment'), ...(user ? { user } : {}), message } : null;
    }
    case 'gift': {
      // A streak of the same gift is announced many times; count it once, when the streak ends.
      if (d?.giftType === 1 && d?.repeatEnd === false) return null;
      const count = Math.max(1, num(d?.repeatCount) ?? 1);
      const name = text(d?.giftName, 60) ?? 'a gift';
      const each = num(d?.diamondCount);
      return {
        ...base('gift'),
        ...(user ? { user } : {}),
        gift: { name, count },
        ...(each !== undefined ? { value: { amount: each * count, unit: 'diamonds' } } : {}),
      };
    }
    case 'like':
      return { ...base('like'), ...(user ? { user } : {}), count: Math.max(1, num(d?.likeCount) ?? 1) };
    case 'follow':
      return { ...base('follow'), ...(user ? { user } : {}) };
    case 'share':
      return { ...base('share'), ...(user ? { user } : {}) };
    case 'subscribe':
      return { ...base('subscription'), ...(user ? { user } : {}) };
    case 'roomUser': {
      const count = num(d?.viewerCount);
      return count === undefined ? null : { ...base('viewer_count'), count };
    }
    default:
      return null;
  }
}
export const MAPPED_KINDS = ['chat', 'gift', 'like', 'follow', 'share', 'subscribe', 'roomUser'];
