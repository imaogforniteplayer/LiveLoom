import { useState } from 'react';
import type { StoredOverlay } from '../../core/overlays/schema.ts';
import { post, recall, remember, say, type Snapshot } from '../lib.ts';
import { copy, Select, Text } from '../ui.tsx';

type Mode = 'twitch' | 'helper' | 'studio' | 'demo';
const MODE_TEXT: Record<Mode, string> = {
  twitch:
    'The link reads this channel’s public chat on its own: chat, cheers, subscriptions, gifts and raids. No sign-in, and nothing needs to stay open. Follows are not available this way, because Twitch only sends them to a signed-in app. Your rules, commands and wheel are copied into the link when you create it.',
  helper:
    'The link reads a TikTok LIVE through LiveLoom Helper, a small program you run on your own computer while you stream. It is an unofficial connection that reads TikTok’s own live feed, TikTok has no public feed for this, and it can stop working whenever TikTok changes. The helper has to be running on the computer that shows the overlay. Not yet tested against a real TikTok LIVE.',
  studio:
    'The link shows what this LiveLoom tab sees (every event, game and alert), and updates the moment you edit the design. Browsers keep each app’s data separate, so it only works in a window of this same browser on this computer, not inside OBS’s own Browser Source. Open it and capture that window.',
  demo: 'The link plays sample events so you can check how the design looks. It never shows real viewers.',
};

/** Makes the overlay link for one design. Pages and apps that accept a web link can show it. */
export function LinkPanel({ o, state }: { o: StoredOverlay; state: Snapshot }) {
  const [mode, setMode] = useState<Mode>(() => recall<Mode>('liveloom.linkMode', 'twitch'));
  const [channel, setChannel] = useState(() =>
    recall('liveloom.channel', state.integrations.twitch.login ?? ''),
  );
  const [tiktok, setTikTok] = useState(() =>
    recall('liveloom.tiktok', state.integrations.tiktok?.username ?? ''),
  );
  const [made, setMade] = useState<{ url: string; length: number } | null>(null);
  const create = async () => {
    remember('liveloom.linkMode', mode);
    if (mode === 'twitch') remember('liveloom.channel', channel);
    if (mode === 'helper') remember('liveloom.tiktok', tiktok);
    const r = await post<{ url: string; length: number }>(`/api/overlays/${o.id}/link`, {
      mode,
      channel: mode === 'helper' ? tiktok : channel,
    });
    if (r) setMade(r);
  };
  return (
    <div className="panel mt-3" role="region" aria-label={`Overlay link for ${o.name}`}>
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label="Where the link gets its events"
          value={mode}
          onChange={(v) => {
            setMode(v as Mode);
            setMade(null);
          }}
          options={[
            ['twitch', 'A Twitch channel (works anywhere)'],
            ['helper', 'A TikTok LIVE (needs LiveLoom Helper)'],
            ['studio', 'This LiveLoom tab (same browser only)'],
            ['demo', 'Sample events (to check the look)'],
          ]}
        />
        {mode === 'twitch' && (
          <Text
            label="Twitch channel"
            value={channel}
            maxLength={26}
            placeholder="yourchannel"
            onChange={(v) => {
              setChannel(v);
              setMade(null);
            }}
          />
        )}
        {mode === 'helper' && (
          <Text
            label="TikTok user name"
            value={tiktok}
            maxLength={25}
            placeholder="yourname"
            onChange={(v) => {
              setTikTok(v);
              setMade(null);
            }}
          />
        )}
        <button className="btn btn-primary" onClick={() => void create()}>
          Create link
        </button>
      </div>
      <p className="mt-2 text-sm text-muted">{MODE_TEXT[mode]}</p>
      {made && (
        <div className="mt-3">
          <label className="field">
            <span>Your overlay link</span>
            <input
              className="input font-mono text-xs"
              readOnly
              value={made.url}
              onFocus={(e: { currentTarget: HTMLInputElement }) => e.currentTarget.select()}
            />
          </label>
          <div className="row mt-2">
            <button
              className="btn btn-primary"
              onClick={async () =>
                say((await copy(made.url)) ? 'Link copied' : 'Select the link above and copy it', false)
              }
            >
              Copy link
            </button>
            <a className="btn" href={made.url} target="_blank" rel="noreferrer">
              Open it
            </a>
          </div>
          <ul className="mt-3 grid list-disc gap-1 pl-5 text-xs text-muted">
            <li>
              Paste it wherever an app accepts a web link as a source, for example an OBS Browser Source at{' '}
              {o.width}×{o.height}. It has not been tried inside every app.
            </li>
            <li>
              {state.account?.mode === 'cloud'
                ? 'The design stays in your account and the link only points to it. Changes you save show up in the link within about 15 seconds, so you never need to replace the link.'
                : `The design is stored inside the link. ${mode === 'studio' ? 'Edits show up live.' : 'After you edit the design, create the link again.'}`}
            </li>
            <li>
              Anyone with the link can see this one overlay, so do not post it publicly. It holds no password,
              sign-in token or webhook address.
            </li>
            {made.length > 100_000 && (
              <li className="text-danger">
                This link is long because the design contains pictures. Some apps cut very long links; use
                fewer or smaller pictures, or an https picture address.
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
