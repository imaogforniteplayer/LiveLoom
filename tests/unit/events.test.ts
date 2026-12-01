import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEngine } from '../../src/core/events/engine.ts';
import { demoEvent } from '../../src/core/events/simulator.ts';
import { EVENT_TYPES, universalEventSchema } from '../../src/core/events/schema.ts';
import { fromKick, fromTwitch, fromYouTube } from '../../src/core/platforms/adapters.ts';
import { applyEvent, emptyStats, topGifters } from '../../src/core/stats.ts';
import { csvCell } from '../../src/core/csv.ts';
import { ev } from './helpers.ts';

test('every demo event type passes the same validation as live events', () => {
  for (const type of EVENT_TYPES) {
    const e = universalEventSchema.parse(demoEvent({ type }));
    assert.equal(e.source, 'demo');
    assert.equal(e.type, type);
  }
});

test('engine rejects invalid and duplicate events and survives a failing listener', () => {
  const engine = new EventEngine(2);
  const seen: string[] = [];
  engine.subscribe(() => {
    throw new Error('boom');
  });
  engine.subscribe((e) => seen.push(e.id));
  const e = ev({ id: 'same' });
  assert.equal(engine.ingest(e).ok, true);
  assert.deepEqual(engine.ingest(e), { ok: false, reason: 'duplicate' });
  assert.equal(engine.ingest({ ...e, id: 'x', source: 'fake' }).ok, false);
  assert.equal(engine.ingest(ev({ id: 'same', platform: 'kick' })).ok, true);
  engine.ingest(ev({ id: 'third' }));
  assert.deepEqual(seen, ['same', 'same', 'third']);
  assert.equal(engine.history().length, 2);
  assert.ok(engine.errors.some((x) => x.message.includes('boom')));
});

test('avatar URLs must be https', () => {
  assert.equal(
    universalEventSchema.safeParse({ ...ev(), user: { name: 'a', avatarUrl: 'javascript:alert(1)' } })
      .success,
    false,
  );
});

test('Twitch payloads become universal events', () => {
  const at = '2026-12-01T10:00:00Z';
  const chat = fromTwitch(
    'channel.chat.message',
    { chatter_user_id: '7', chatter_user_name: 'Kai', message: { text: 'hi' } },
    'm1',
    at,
  );
  assert.deepEqual(
    [chat?.type, chat?.user?.name, chat?.message, chat?.source],
    ['comment', 'Kai', 'hi', 'live'],
  );
  const cheer = fromTwitch(
    'channel.cheer',
    { is_anonymous: true, user_id: null, user_name: null, bits: 100, message: 'yo' },
    'm2',
    at,
  );
  assert.deepEqual(
    [cheer?.type, cheer?.user?.name, cheer?.value],
    ['gift', 'Anonymous', { amount: 100, unit: 'bits' }],
  );
  assert.equal(fromTwitch('channel.follow', { user_id: '1', user_name: 'A' }, 'm3', at)?.type, 'follow');
  assert.equal(
    fromTwitch('channel.subscription.gift', { user_name: 'A', total: 5 }, 'm4', at)?.gift?.count,
    5,
  );
  assert.equal(
    fromTwitch('channel.raid', { from_broadcaster_user_name: 'R', viewers: 42 }, 'm5', at)?.count,
    42,
  );
  assert.equal(fromTwitch('channel.unknown', {}, 'm6', at), null);
  assert.equal(fromTwitch('channel.chat.message', 'junk', 'm7', at), null);
});

test('Kick payloads become universal events', () => {
  const at = '2026-12-01T10:00:00Z';
  const chat = fromKick(
    'chat.message.sent',
    { message_id: 'k1', content: 'hey', sender: { user_id: 3, username: 'Mika' }, created_at: at },
    'h1',
    at,
  );
  assert.deepEqual([chat?.id, chat?.type, chat?.user?.id], ['k1', 'comment', '3']);
  assert.equal(fromKick('channel.followed', { follower: { username: 'F' } }, 'h2', at)?.type, 'follow');
  assert.equal(
    fromKick('channel.subscription.gifts', { gifter: { username: 'G' }, giftees: [{}, {}] }, 'h3', at)?.gift
      ?.count,
    2,
  );
  assert.equal(fromKick('channel.subscription.gifts', { gifter: { username: 'G' } }, 'h4', at), null);
  assert.equal(fromKick('kicks.gifted', {}, 'h5', at), null);
});

test('YouTube messages become universal events', () => {
  const make = (type: string, extra = {}) => ({
    id: `y-${type}`,
    snippet: { type, publishedAt: '2026-12-01T10:00:00Z', displayMessage: 'msg', ...extra },
    authorDetails: { channelId: 'c', displayName: 'Noor' },
  });
  assert.equal(fromYouTube(make('textMessageEvent'))?.type, 'comment');
  assert.equal(fromYouTube(make('newSponsorEvent'))?.type, 'subscription');
  assert.deepEqual(
    fromYouTube(make('superChatEvent', { superChatDetails: { amountMicros: '5000000', currency: 'AUD' } }))
      ?.value,
    { amount: 5, unit: 'AUD' },
  );
  assert.equal(
    fromYouTube(make('giftEvent', { giftDetails: { giftName: 'Rose', jewelsAmount: 2, comboCount: 3 } }))
      ?.gift?.count,
    3,
  );
  assert.equal(fromYouTube(make('tombstone')), null);
  assert.equal(fromYouTube({}), null);
});

test('statistics keep demo and live apart and never merge units', () => {
  const stats = emptyStats();
  applyEvent(stats, ev({ type: 'like', count: 5 }));
  applyEvent(stats, ev({ type: 'like', count: 7, source: 'live' }));
  applyEvent(stats, ev({ type: 'gift', gift: { name: 'g', count: 3 }, value: { amount: 10, unit: 'bits' } }));
  applyEvent(
    stats,
    ev({
      type: 'gift',
      user: { name: '__proto__' },
      gift: { name: 'g', count: 1 },
      value: { amount: 2, unit: 'AUD' },
    }),
  );
  assert.equal(stats.demo.totals.likes, 5);
  assert.equal(stats.live.totals.likes, 7);
  assert.deepEqual({ ...stats.demo.valueByUnit }, { bits: 10, AUD: 2 });
  assert.deepEqual(topGifters(stats.demo), [
    ['Ava', 3],
    ['__proto__', 1],
  ]);
});

test('CSV export defuses formulas', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('plain, text'), '"plain, text"');
});
