import { useRef, useState } from 'react';
import {
  ruleListSchema,
  type Action,
  type Condition,
  type Rule,
  type Trigger,
} from '../../core/automations/schema.ts';
import { EVENT_TYPES } from '../../core/events/schema.ts';
import { post, say, studio, type Snapshot } from '../lib.ts';
import { Check, download, Empty, Num, PageHead, Panel, Select, Text } from '../ui.tsx';

const TRIGGERS: Record<Trigger['type'], [string, Trigger]> = {
  event: ['An event happens', { type: 'event', event: 'follow' }],
  gift: ['A gift arrives', { type: 'gift' }],
  chat_command: ['A chat command', { type: 'chat_command', command: '!hello' }],
  chat_contains: ['Chat contains a phrase', { type: 'chat_contains', phrase: 'hello' }],
  like_milestone: ['Likes reach a milestone', { type: 'like_milestone', every: 100 }],
  timer: ['Every so often', { type: 'timer', intervalSec: 300 }],
};
const ACTIONS: Record<Action['type'], [string, Action]> = {
  alert: ['Show an alert', { type: 'alert', title: 'Thank you, {user}', message: '', durationSec: 5 }],
  sound: ['Play a sound', { type: 'sound', preset: 'chime' }],
  tts: ['Speak a message', { type: 'tts', template: '{user} says {message}' }],
  points: ['Give viewer points', { type: 'points', amount: 10 }],
  counter: ['Change a counter', { type: 'counter', key: 'wins', delta: 1 }],
  spin_wheel: ['Spin the wheel', { type: 'spin_wheel' }],
  subathon_time: ['Add subathon time', { type: 'subathon_time', seconds: 30 }],
  discord: [
    'Send a Discord message (live only)',
    { type: 'discord', destination: '', message: '{user} just followed' },
  ],
  webhook: ['Call a webhook (live only)', { type: 'webhook', destination: '' }],
  obs_scene: ['Switch OBS scene (live only)', { type: 'obs_scene', scene: '' }],
  chat_message: ['Reply in chat (live only)', { type: 'chat_message', text: 'Thanks, {user}!' }],
};
const kinds = (map: Record<string, [string, unknown]>) =>
  Object.entries(map).map(([k, v]) => [k, v[0]] as [string, string]);

function TriggerFields({ t, set }: { t: Trigger; set: (t: Trigger) => void }) {
  switch (t.type) {
    case 'event':
      return (
        <Select
          label="Event"
          value={t.event}
          options={EVENT_TYPES}
          onChange={(event) => set({ ...t, event: event as typeof t.event })}
        />
      );
    case 'gift':
      return (
        <>
          <Text
            label="Gift name (blank means any)"
            value={t.giftName ?? ''}
            onChange={(v) => set({ ...t, giftName: v || undefined })}
          />
          <Num
            label="Minimum value (0 means any)"
            value={t.minAmount ?? 0}
            min={0}
            onChange={(v) => set({ ...t, minAmount: v || undefined })}
          />
          <Text
            label="Value unit, such as bits"
            value={t.unit ?? ''}
            onChange={(v) => set({ ...t, unit: v || undefined })}
          />
        </>
      );
    case 'chat_command':
      return <Text label="Command" value={t.command} onChange={(command) => set({ ...t, command })} />;
    case 'chat_contains':
      return <Text label="Phrase" value={t.phrase} onChange={(phrase) => set({ ...t, phrase })} />;
    case 'like_milestone':
      return (
        <Num
          label="Every this many likes"
          value={t.every}
          min={1}
          onChange={(every) => set({ ...t, every })}
        />
      );
    case 'timer':
      return (
        <Num
          label="Seconds between runs"
          value={t.intervalSec}
          min={10}
          max={86400}
          onChange={(intervalSec) => set({ ...t, intervalSec })}
        />
      );
  }
}
function ActionFields({ a, set }: { a: Action; set: (a: Action) => void }) {
  const dest = studio.use().state?.integrations.destinations ?? [];
  switch (a.type) {
    case 'alert':
      return (
        <>
          <Text label="Title" value={a.title} onChange={(title) => set({ ...a, title })} />
          <Text label="Message" value={a.message} onChange={(message) => set({ ...a, message })} />
          <Num
            label="Seconds on screen"
            value={a.durationSec}
            min={1}
            max={30}
            onChange={(durationSec) => set({ ...a, durationSec })}
          />
          <Text
            label="Image or GIF address (https, optional)"
            value={a.imageUrl ?? ''}
            onChange={(imageUrl) => set({ ...a, imageUrl })}
          />
        </>
      );
    case 'sound':
      return (
        <Select
          label="Sound"
          value={a.preset}
          options={['chime', 'pop', 'fanfare']}
          onChange={(preset) => set({ ...a, preset: preset as typeof a.preset })}
        />
      );
    case 'tts':
      return (
        <Text label="Words to speak" value={a.template} onChange={(template) => set({ ...a, template })} />
      );
    case 'points':
      return (
        <Num
          label="Points"
          value={a.amount}
          min={1}
          max={100000}
          onChange={(amount) => set({ ...a, amount })}
        />
      );
    case 'counter':
      return (
        <>
          <Text label="Counter name" value={a.key} onChange={(key) => set({ ...a, key })} />
          <Num
            label="Change by"
            value={a.delta}
            min={-10000}
            max={10000}
            onChange={(delta) => set({ ...a, delta })}
          />
        </>
      );
    case 'subathon_time':
      return (
        <Num
          label="Seconds to add"
          value={a.seconds}
          min={1}
          max={3600}
          onChange={(seconds) => set({ ...a, seconds })}
        />
      );
    case 'discord':
      return (
        <>
          <Select
            label="Discord destination"
            value={a.destination}
            options={[
              ['', 'Choose…'],
              ...dest.filter((d) => d.kind === 'discord').map((d) => [d.id, d.name] as [string, string]),
            ]}
            onChange={(destination) => set({ ...a, destination })}
          />
          <Text
            label="Message"
            value={a.message}
            maxLength={300}
            onChange={(message) => set({ ...a, message })}
          />
        </>
      );
    case 'webhook':
      return (
        <Select
          label="Webhook destination"
          value={a.destination}
          options={[
            ['', 'Choose…'],
            ...dest.filter((d) => d.kind === 'webhook').map((d) => [d.id, d.name] as [string, string]),
          ]}
          onChange={(destination) => set({ ...a, destination })}
        />
      );
    case 'obs_scene':
      return (
        <Text
          label="OBS scene name (exactly as in OBS)"
          value={a.scene}
          maxLength={200}
          onChange={(scene) => set({ ...a, scene })}
        />
      );
    case 'chat_message':
      return (
        <Text label="Chat message" value={a.text} maxLength={300} onChange={(text) => set({ ...a, text })} />
      );
    case 'spin_wheel':
      return null;
  }
}

function Parts<T extends { type: string }>({
  title,
  items,
  map,
  set,
  render,
}: {
  title: string;
  items: T[];
  map: Record<string, [string, T]>;
  set: (items: T[]) => void;
  render: (item: T, set: (v: T) => void) => unknown;
}) {
  const replace = (i: number, v: T) => set(items.map((x, j) => (j === i ? v : x)));
  return (
    <fieldset className="mt-4">
      <legend className="font-semibold">{title}</legend>
      {items.map((item, i) => (
        <div key={i} className="mt-2 grid items-end gap-3 rounded-lg border border-line p-3 sm:grid-cols-2">
          <Select
            label="Type"
            value={item.type}
            options={kinds(map)}
            onChange={(k) => replace(i, structuredClone(map[k]![1]))}
          />
          {render(item, (v) => replace(i, v)) as never}
          <button
            type="button"
            className="btn justify-self-start"
            disabled={items.length === 1}
            onClick={() => set(items.filter((_, j) => j !== i))}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn mt-2"
        disabled={items.length >= 10}
        onClick={() => set([...items, structuredClone(Object.values(map)[0]![1])])}
      >
        Add another
      </button>
    </fieldset>
  );
}

const newRule = (): Rule => ({
  id: crypto.randomUUID(),
  name: 'New rule',
  enabled: true,
  priority: 50,
  triggers: [{ type: 'event', event: 'follow' }],
  conditions: [],
  actions: [structuredClone(ACTIONS.alert[1])],
  cooldownSec: 0,
  userCooldownSec: 0,
});

export function Automations({ state }: { state: Snapshot }) {
  const [draft, setDraft] = useState<Rule | null>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const save = async (rules: Rule[], message: string) => {
    const ok = await post('/api/rules', { rules });
    if (ok) say(message);
    return ok;
  };
  const submit = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    const d = draft!;
    const exists = state.rules.some((r) => r.id === d.id);
    if (
      await save(exists ? state.rules.map((r) => (r.id === d.id ? d : r)) : [...state.rules, d], 'Rule saved')
    )
      setDraft(null);
  };
  const importFile = async (f: File) => {
    try {
      const parsed = ruleListSchema.parse(JSON.parse(await f.text()));
      await save(
        [...state.rules, ...parsed.map((r) => ({ ...r, id: crypto.randomUUID(), enabled: false }))],
        `Imported ${parsed.length} rules, switched off for review`,
      );
    } catch {
      say('That file is not a LiveLoom rule export.', true);
    }
  };
  const set = (patch: Partial<Rule>) => setDraft({ ...draft!, ...patch });
  return (
    <>
      <PageHead
        title="Automations"
        intro="When something happens, do something. Use {user}, {gift}, {count}, {amount}, {message} or {platform} in text."
      >
        <button className="btn btn-primary" onClick={() => setDraft(newRule())}>
          New rule
        </button>
        <button className="btn" onClick={() => file.current?.click()}>
          Import
        </button>
        <button
          className="btn"
          onClick={() => download('liveloom-rules.json', JSON.stringify(state.rules, null, 2))}
        >
          Export
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importFile(f);
            e.target.value = '';
          }}
        />
      </PageHead>
      {draft && (
        <form className="panel mb-4" onSubmit={submit}>
          <div className="grid items-end gap-3 sm:grid-cols-4">
            <Text label="Rule name" value={draft.name} onChange={(name) => set({ name })} maxLength={80} />
            <Num
              label="Priority (higher runs first)"
              value={draft.priority}
              min={0}
              max={100}
              onChange={(priority) => set({ priority })}
            />
            <Num
              label="Cooldown, seconds"
              value={draft.cooldownSec}
              min={0}
              onChange={(cooldownSec) => set({ cooldownSec })}
            />
            <Num
              label="Per-viewer cooldown"
              value={draft.userCooldownSec}
              min={0}
              onChange={(userCooldownSec) => set({ userCooldownSec })}
            />
          </div>
          <Parts
            title="When any of these happen"
            items={draft.triggers}
            map={TRIGGERS}
            set={(triggers) => set({ triggers })}
            render={(t, s) => <TriggerFields t={t} set={s} />}
          />
          <fieldset className="mt-4">
            <legend className="font-semibold">Only if all of these are true</legend>
            <p className="text-sm text-muted">Timed runs have no event, so they skip these checks.</p>
            {draft.conditions.map((c, i) => {
              const s = (patch: Partial<Condition>) =>
                set({ conditions: draft.conditions.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
              return (
                <div key={i} className="mt-2 grid items-end gap-3 sm:grid-cols-4">
                  <Select
                    label="Field"
                    value={c.field}
                    options={['user', 'message', 'platform', 'giftCount', 'amount']}
                    onChange={(v) => s({ field: v as Condition['field'] })}
                  />
                  <Select
                    label="Comparison"
                    value={c.op}
                    options={[
                      ['equals', 'equals'],
                      ['contains', 'contains'],
                      ['gte', 'is at least'],
                      ['lte', 'is at most'],
                    ]}
                    onChange={(v) => s({ op: v as Condition['op'] })}
                  />
                  <Text label="Value" value={c.value} onChange={(value) => s({ value })} />
                  <button
                    type="button"
                    className="btn justify-self-start"
                    onClick={() => set({ conditions: draft.conditions.filter((_, j) => j !== i) })}
                  >
                    Remove
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="btn mt-2"
              onClick={() =>
                set({ conditions: [...draft.conditions, { field: 'message', op: 'contains', value: '' }] })
              }
            >
              Add condition
            </button>
          </fieldset>
          <Parts
            title="Then do all of these"
            items={draft.actions}
            map={ACTIONS}
            set={(actions) => set({ actions })}
            render={(a, s) => <ActionFields a={a} set={s} />}
          />
          <div className="row mt-4">
            <button className="btn btn-primary" type="submit">
              Save rule
            </button>
            <button type="button" className="btn" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <div className="grid gap-3">
        {state.rules.length === 0 && <Empty>No rules yet. Create one to react to your audience.</Empty>}
        {state.rules.map((r) => (
          <article key={r.id} className="panel flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2>{r.name}</h2>
              <p className="text-sm text-muted">
                {r.triggers.map((t) => TRIGGERS[t.type][0]).join(' or ')}, then{' '}
                {r.actions.map((a) => ACTIONS[a.type][0].toLowerCase()).join(' and ')}
              </p>
            </div>
            <div className="row">
              <Check
                label="On"
                checked={r.enabled}
                onChange={(enabled) =>
                  void save(
                    state.rules.map((x) => (x.id === r.id ? { ...x, enabled } : x)),
                    enabled ? 'Rule on' : 'Rule off',
                  )
                }
              />
              <button
                className="btn"
                onClick={async () => (await post(`/api/rules/${r.id}/test`)) && say('Test sent')}
              >
                Test
              </button>
              <button className="btn" onClick={() => setDraft(structuredClone(r))}>
                Edit
              </button>
              <button
                className="btn"
                onClick={() =>
                  void save(
                    [
                      ...state.rules,
                      { ...r, id: crypto.randomUUID(), name: `${r.name} copy`.slice(0, 80), enabled: false },
                    ],
                    'Copy created, switched off',
                  )
                }
              >
                Duplicate
              </button>
              <button
                className="btn"
                onClick={() => {
                  if (confirm(`Delete "${r.name}"?`))
                    void save(
                      state.rules.filter((x) => x.id !== r.id),
                      'Rule deleted',
                    );
                }}
              >
                Delete
              </button>
            </div>
          </article>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted">
        Tests show alerts, sounds, speech and wheel spins. They do not change points, counters or timers, and
        actions marked live only never run for tests or demo events.
      </p>
      <Panel title="Run history" className="mt-4">
        {state.executions.length ? (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Rule</th>
                  <th>Viewer</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {state.executions.map((x, i) => (
                  <tr key={i}>
                    <td>{new Date(x.at).toLocaleTimeString()}</td>
                    <td>{x.ruleName}</td>
                    <td>{x.user ?? 'Timer'}</td>
                    <td>{x.status.replace('_', ' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No rules have run in this session.</Empty>
        )}
        {state.errors.length > 0 && (
          <>
            <h3 className="mt-4">Event errors</h3>
            <ul className="text-sm text-danger">
              {state.errors.map((e, i) => (
                <li key={i}>{e.message}</li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </>
  );
}
