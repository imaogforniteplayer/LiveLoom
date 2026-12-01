import { universalEventSchema, type UniversalEventInput } from '../../src/core/events/schema.ts';
let n = 0;
export const ev = (over: Partial<UniversalEventInput> = {}) =>
  universalEventSchema.parse({
    id: `t${++n}`,
    platform: 'twitch',
    type: 'comment',
    source: 'demo',
    timestamp: '2026-12-01T10:00:00Z',
    user: { id: 'u1', name: 'Ava' },
    ...over,
  });
export const seq =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0;
