import type { PlatformId } from '../events/schema.ts';

export const CAPABILITIES = [
  'comments',
  'gifts',
  'likes',
  'follows',
  'shares',
  'subscriptions',
  'viewers',
  'moderation',
  'sending',
] as const;
export type Capability = (typeof CAPABILITIES)[number];
export const CAPABILITY_LABELS: Record<Capability, string> = {
  comments: 'Comments',
  gifts: 'Gifts / paid support',
  likes: 'Likes',
  follows: 'Follows',
  shares: 'Shares',
  subscriptions: 'Subs / members',
  viewers: 'Viewer count',
  moderation: 'Moderation',
  sending: 'Send messages',
};
/** What the PLATFORM's official API offers. It says nothing about what LiveLoom has connected. */
export type Support = 'yes' | 'partial' | 'no' | 'unverified';

export interface PlatformInfo {
  id: PlatformId | 'trovo';
  name: string;
  status: 'active' | 'closed' | 'destination';
  support: Record<Capability, Support>;
  /** `connector`: an official connection is built, but has only been tested against a simulated service. */
  liveloom: 'demo' | 'normalizer' | 'connector' | 'unofficial' | 'none';
  note: string;
  sources: string[];
}

const fill = (base: Support, overrides: Partial<Record<Capability, Support>> = {}) =>
  ({ ...Object.fromEntries(CAPABILITIES.map((c) => [c, base])), ...overrides }) as Record<
    Capability,
    Support
  >;

export const CAPABILITIES_CHECKED_ON = '2026-12-01';

export const PLATFORMS: PlatformInfo[] = [
  {
    id: 'tiktok',
    name: 'TikTok LIVE',
    status: 'active',
    liveloom: 'unofficial',
    support: fill('no'),
    note: 'No official LIVE events API was found (based on third-party reports, not a TikTok statement). LiveLoom can read a LIVE through LiveLoom Helper, a program you run on your own computer that uses an open-source library to read TikTok’s own live feed. That is an unofficial connection: TikTok can change or block it, and its rules may not allow it. Signing in with TikTok only proves the account is yours; it does not give LiveLoom live data.',
    sources: [
      'https://dev.to/rngrow_26ac7d2e4c5dc10a00/there-is-no-official-tiktok-live-api-here-is-how-to-get-the-data-anyway-62n',
    ],
  },
  {
    id: 'twitch',
    name: 'Twitch',
    status: 'active',
    liveloom: 'connector',
    support: {
      comments: 'yes',
      gifts: 'partial',
      likes: 'no',
      follows: 'yes',
      shares: 'no',
      subscriptions: 'yes',
      viewers: 'unverified',
      moderation: 'unverified',
      sending: 'unverified',
    },
    note: 'EventSub covers chat, follows, subscriptions, gifted subs, cheers (Bits) and raids. Needs a Twitch app and OAuth.',
    sources: [
      'https://dev.twitch.tv/docs/eventsub/reference/channel',
      'https://dev.twitch.tv/docs/eventsub/reference/chat',
    ],
  },
  {
    id: 'youtube',
    name: 'YouTube LIVE',
    status: 'active',
    liveloom: 'normalizer',
    support: {
      comments: 'yes',
      gifts: 'yes',
      likes: 'unverified',
      follows: 'unverified',
      shares: 'unverified',
      subscriptions: 'yes',
      viewers: 'unverified',
      moderation: 'unverified',
      sending: 'unverified',
    },
    note: 'Live chat messages include Super Chats, Super Stickers, gifts and memberships. Needs Google API credentials and quota.',
    sources: ['https://developers.google.com/youtube/v3/live/docs/liveChatMessages'],
  },
  {
    id: 'kick',
    name: 'Kick',
    status: 'active',
    liveloom: 'normalizer',
    support: {
      comments: 'yes',
      gifts: 'yes',
      likes: 'unverified',
      follows: 'yes',
      shares: 'unverified',
      subscriptions: 'yes',
      viewers: 'unverified',
      moderation: 'partial',
      sending: 'unverified',
    },
    note: 'Official webhooks need a public HTTPS endpoint. KICKs gifts are listed by Kick but not mapped by LiveLoom yet.',
    sources: ['https://github.com/KickEngineering/KickDevDocs/blob/main/events/event-types.md'],
  },
  {
    id: 'instagram',
    name: 'Instagram LIVE',
    status: 'active',
    liveloom: 'demo',
    support: fill('unverified', { comments: 'partial' }),
    note: 'Meta documents Instagram webhooks; access needs app review. Live comment coverage must be confirmed before building.',
    sources: ['https://developers.facebook.com/docs/instagram-platform/webhooks'],
  },
  {
    id: 'facebook',
    name: 'Facebook Live',
    status: 'active',
    liveloom: 'demo',
    support: fill('unverified', { comments: 'yes', likes: 'partial' }),
    note: 'The Live Video API covers viewer interaction. Permissions need Meta app review.',
    sources: ['https://developers.facebook.com/docs/live-video-api/interact-with-viewers'],
  },
  {
    id: 'x',
    name: 'X Live',
    status: 'active',
    liveloom: 'demo',
    support: fill('unverified', { comments: 'yes', sending: 'yes', moderation: 'yes' }),
    note: 'X documents a Livestream API for chat and moderation. Access is by application and review.',
    sources: ['https://docs.x.com/livestream-api/introduction'],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn Live',
    status: 'active',
    liveloom: 'demo',
    support: fill('unverified'),
    note: 'The Live Events API documents publishing a stream (beta, approval required). It does not document incoming comments or reactions.',
    sources: ['https://learn.microsoft.com/en-us/linkedin/consumer/integrations/live-video'],
  },
  {
    id: 'custom',
    name: 'Custom RTMP / SRT',
    status: 'destination',
    liveloom: 'demo',
    support: fill('no'),
    note: 'A video destination configured in your streaming software. It carries no audience events.',
    sources: [],
  },
  {
    id: 'trovo',
    name: 'Trovo',
    status: 'closed',
    liveloom: 'none',
    support: fill('no'),
    note: 'Trovo ended all live streaming on 30 June 2026, so LiveLoom does not support it.',
    sources: ['https://streamscharts.com/news/trovo-shut-down'],
  },
];
