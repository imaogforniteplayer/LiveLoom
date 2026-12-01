import { useEffect, useState } from 'react';
import { EARN_RATES } from '../../core/games/points.ts';
import {
  clearSpeech,
  configureSpeech,
  demo,
  enqueueSpeech,
  pauseSpeech,
  post,
  say,
  speech,
  speechSupported,
  type Snapshot,
} from '../lib.ts';
import { Check, Empty, Field, Num, PageHead, Panel, SourceTag, Text } from '../ui.tsx';

function Speech() {
  const s = speech.use();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [sample, setSample] = useState('Welcome to the stream');
  useEffect(() => {
    if (!speechSupported()) return;
    const load = () => setVoices(speechSynthesis.getVoices());
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
    return () => speechSynthesis.removeEventListener('voiceschanged', load);
  }, []);
  if (!speechSupported())
    return (
      <Panel title="Text-to-speech">
        <p>This browser does not offer speech. Try a current desktop browser.</p>
      </Panel>
    );
  return (
    <Panel title="Text-to-speech">
      <Check
        label="Read automation messages in this tab"
        checked={s.enabled}
        onChange={(enabled) => configureSpeech({ enabled })}
      />
      <Field label={voices.length ? 'Voice' : 'Voice (none reported by this browser)'} className="mt-3">
        <select
          className="input"
          value={s.voice}
          onChange={(e) => configureSpeech({ voice: e.target.value })}
        >
          <option value="">Browser default</option>
          {voices.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name} ({v.lang})
            </option>
          ))}
        </select>
      </Field>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Num
          label="Speed"
          value={s.rate}
          min={0.5}
          max={2}
          step={0.1}
          onChange={(rate) => configureSpeech({ rate })}
        />
        <Num
          label="Volume"
          value={s.volume}
          min={0}
          max={1}
          step={0.1}
          onChange={(volume) => configureSpeech({ volume })}
        />
      </div>
      <Text className="mt-2" label="Preview text" value={sample} onChange={setSample} maxLength={300} />
      <div className="row mt-3">
        <button className="btn btn-primary" onClick={() => enqueueSpeech(sample)}>
          Preview voice
        </button>
        <button className="btn" onClick={() => pauseSpeech(!s.paused)}>
          {s.paused ? 'Resume' : 'Pause'}
        </button>
        <button className="btn" onClick={clearSpeech}>
          Clear queue
        </button>
      </div>
      <p className="mt-2 text-sm text-muted">
        {s.queue.length} waiting. Speech plays from this browser, so capture desktop audio in your streaming
        software.
      </p>
    </Panel>
  );
}

function Commands({ state }: { state: Snapshot }) {
  const [list, setList] = useState(state.commands);
  const set = (i: number, patch: object) => setList(list.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <Panel title="Chat commands">
      <p className="text-sm text-warn">
        Replies are previewed here only. LiveLoom cannot send messages to any platform yet.
      </p>
      {list.map((c, i) => (
        <div key={i} className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-[8rem_1fr_6rem]">
          <Text label="Command" value={c.command} onChange={(command) => set(i, { command })} />
          <Text
            label="Reply"
            value={c.response}
            maxLength={300}
            onChange={(response) => set(i, { response })}
          />
          <Num
            label="Cooldown (s)"
            value={c.cooldownSec}
            min={0}
            max={3600}
            onChange={(cooldownSec) => set(i, { cooldownSec })}
          />
          <div className="row sm:col-span-3">
            <Check label="On" checked={c.enabled} onChange={(enabled) => set(i, { enabled })} />
            <button className="btn" onClick={() => setList(list.filter((_, j) => j !== i))}>
              Remove
            </button>
            <button className="btn" onClick={() => void demo({ type: 'comment', message: c.command })}>
              Test saved command
            </button>
          </div>
        </div>
      ))}
      <div className="row mt-3">
        <button
          className="btn"
          onClick={() =>
            setList([...list, { command: '!new', response: 'Hello {user}', cooldownSec: 10, enabled: true }])
          }
        >
          Add command
        </button>
        <button
          className="btn btn-primary"
          onClick={async () => (await post('/api/commands', { commands: list })) && say('Commands saved')}
        >
          Save commands
        </button>
      </div>
      <h3 className="mt-4">Reply preview</h3>
      {state.replies.length ? (
        <ul className="text-sm">
          {state.replies.slice(0, 8).map((r, i) => (
            <li key={i} className="flex justify-between gap-3 border-t border-line py-2">
              <span>
                <b>{r.command}</b> from {r.user}: {r.text}
              </span>
              <SourceTag source={r.source} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No commands used yet.</Empty>
      )}
    </Panel>
  );
}

export function Tools({ state }: { state: Snapshot }) {
  return (
    <>
      <PageHead title="Tools" intro="Speech, chat commands and viewer points." />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Speech />
        <Commands state={state} />
        <Panel title="Viewer points" actions={<SourceTag source="demo" />}>
          <p className="mb-2 text-sm text-muted">
            Comment {EARN_RATES.comment} (once per 30 s), follow {EARN_RATES.follow} (once), subscription{' '}
            {EARN_RATES.subscription}, gift {EARN_RATES.gift} each. Calculated by the server.
          </p>
          {state.leaderboard.demo.length ? (
            <ol className="text-sm">
              {state.leaderboard.demo.map((v, i) => (
                <li key={i} className="flex justify-between border-t border-line py-2">
                  <span>
                    {i + 1}. {v.name}
                  </span>
                  <b>{v.balance}</b>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>Send demo events to earn points.</Empty>
          )}
        </Panel>
        <Panel title="Recent point changes">
          {state.transactions.length ? (
            <ul className="text-sm">
              {state.transactions.slice(0, 10).map((t, i) => (
                <li key={i} className="flex justify-between gap-3 border-t border-line py-2">
                  <span>
                    {t.name}: {t.reason}
                  </span>
                  <b>+{t.amount}</b>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No point changes yet.</Empty>
          )}
        </Panel>
      </div>
    </>
  );
}
