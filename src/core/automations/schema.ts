import { z } from 'zod';
import { eventTypeSchema, platformSchema } from '../events/schema.ts';

const id = z.string().min(1).max(80);
const text = z.string().max(300);

export const triggerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('event'), event: eventTypeSchema, platform: platformSchema.optional() }),
  z.object({
    type: z.literal('gift'),
    giftName: text.optional(),
    minAmount: z.number().min(0).optional(),
    unit: z.string().max(20).optional(),
  }),
  z.object({
    type: z.literal('chat_command'),
    command: z.string().regex(/^![\w-]{1,30}$/, 'looks like !word'),
  }),
  z.object({ type: z.literal('chat_contains'), phrase: z.string().min(1).max(100) }),
  z.object({ type: z.literal('like_milestone'), every: z.number().int().min(1).max(10_000_000) }),
  z.object({ type: z.literal('timer'), intervalSec: z.number().int().min(10).max(86_400) }),
]);

export const conditionSchema = z.object({
  field: z.enum(['user', 'message', 'platform', 'giftCount', 'amount']),
  op: z.enum(['equals', 'contains', 'gte', 'lte']),
  value: text,
});

export const actionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('alert'),
    title: text,
    message: text,
    durationSec: z.number().min(1).max(30),
    imageUrl: z
      .string()
      .max(2048)
      .regex(/^(https:\/\/.*)?$/, 'must be https')
      .optional(),
  }),
  z.object({ type: z.literal('sound'), preset: z.enum(['chime', 'pop', 'fanfare']) }),
  z.object({ type: z.literal('tts'), template: text }),
  z.object({ type: z.literal('points'), amount: z.number().int().min(1).max(100_000) }),
  z.object({
    type: z.literal('counter'),
    key: z.string().regex(/^[a-z0-9_-]{1,30}$/i),
    delta: z.number().int().min(-10000).max(10000),
  }),
  z.object({ type: z.literal('spin_wheel') }),
  z.object({ type: z.literal('subathon_time'), seconds: z.number().int().min(1).max(3600) }),
  /** Sends a message through a Discord destination set up in Integrations. */
  z.object({ type: z.literal('discord'), destination: id, message: text.min(1) }),
  /** Posts a small JSON summary of the event to a web address set up in Integrations. */
  z.object({ type: z.literal('webhook'), destination: id }),
  /** Switches the current scene in OBS Studio through obs-websocket. */
  z.object({ type: z.literal('obs_scene'), scene: z.string().trim().min(1).max(200) }),
  /** Sends a chat message on the platform the event came from, if a live connection can do that. */
  z.object({ type: z.literal('chat_message'), text: text.min(1) }),
]);

/** Actions that contact something outside LIVELOOM. They only ever run for live events. */
export const OUTBOUND_ACTIONS = ['discord', 'webhook', 'obs_scene', 'chat_message'] as const;

export const ruleSchema = z.object({
  id,
  name: z.string().min(1).max(80),
  enabled: z.boolean(),
  priority: z.number().int().min(0).max(100),
  triggers: z.array(triggerSchema).min(1).max(10),
  conditions: z.array(conditionSchema).max(10),
  actions: z.array(actionSchema).min(1).max(10),
  cooldownSec: z.number().min(0).max(86_400),
  userCooldownSec: z.number().min(0).max(86_400),
});
export const ruleListSchema = z.array(ruleSchema).max(200);

export type Trigger = z.infer<typeof triggerSchema>;
export type Condition = z.infer<typeof conditionSchema>;
export type Action = z.infer<typeof actionSchema>;
export type Rule = z.infer<typeof ruleSchema>;
