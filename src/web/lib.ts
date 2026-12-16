import { useEffect, useState, useSyncExternalStore } from 'react';
import type { UniversalEvent } from '../core/events/schema.ts';
import type { Effect, Runtime } from '../core/runtime.ts';
import type { Rule } from '../core/automations/schema.ts';
import type { Execution } from '../core/automations/engine.ts';
import type { Command, Reply } from '../core/chat/commands.ts';
import type { Stats } from '../core/stats.ts';
import type { StoredOverlay } from '../core/overlays/schema.ts';
import type { PointsTx, Standing } from '../core/games/points.ts';
import type { Moderation } from '../core/moderation.ts';
import type { Drop } from '../core/games/drop.ts';
import type { Challenge } from '../core/games/challenges.ts';
import type { Redemption, Reward } from '../core/games/rewards.ts';
import type { GearItem } from '../core/gear.ts';
import type { ObsStatus } from './local/obsBrowser.ts';
import type { Shop, ShopView } from '../core/games/shop.ts';
import type { GiveawayView } from '../core/games/giveaway.ts';
import type { HelperStatus } from './local/helper.ts';
import type { TwitchStatus } from '../server/integrations/twitch.ts';
import { local } from './local/backend.ts';

export interface LiveData {
  stats: Stats;
  counters: Runtime['counters'];
  subathon: Runtime['state']['subathon'];
  likeathon: Runtime['state']['likeathon'];
  wheel: Runtime['state']['wheel'];
  lastSpin: Runtime['lastSpin'];
  /** Display-only view of the giveaway: open or not, how many entered, the latest winner. */
  raffle: GiveawayView;
  /** Display-only view of the pretend item shop. */
  shop: ShopView;
  now: number;
}
export interface Snapshot extends LiveData {
  giveaway: Runtime['state']['giveaway'];
  /** The whole pretend shop, with friend requests, for the Studio panel. */
  shopAdmin: Shop;
  rules: Rule[];
  executions: Execution[];
  commands: Command[];
  replies: Reply[];
  overlays: StoredOverlay[];
  /** Only the browser Studio has accounts; the self-hosted server does not send this. */
  account?:
    | { mode: 'local' }
    | {
        mode: 'cloud';
        state: 'loading' | 'ready' | 'error';
        error: string;
        email: string;
        providers: string[];
        level: {
          level: 'basic' | 'connected';
          overlays: number;
          overlayLimit: number;
          ruleLimit: number;
          customCss: boolean;
        };
      };
  simulating: boolean;
  leaderboard: Record<'demo' | 'live', { name: string; balance: number; level: number }[]>;
  standings: Record<'demo' | 'live', Standing[]>;
  transactions: PointsTx[];
  errors: { at: string; message: string }[];
  moderation: Moderation;
  hiddenCount: number;
  health: {
    version: string;
    node: string;
    uptimeSec: number;
    dataBytes: number;
    overlays: number;
    rules: number;
    uploads: number;
    studioTabs: number;
    browserSources: number;
    eventsInMemory: number;
    recentErrors: { at: string; message: string }[];
  };
  drop: Drop;
  challenges: Challenge[];
  rewards: Reward[];
  redemptions: Redemption[];
  gear: GearItem[];
  library: {
    favourites: string[];
    collections: { id: string; name: string; items: string[] }[];
    uploads: { id: string }[];
  };
  lockEnabled: boolean;
  hookPath: string;
  integrations: {
    destinations: { id: string; kind: 'discord' | 'webhook'; name: string; host: string }[];
    obs: ObsStatus & { config: { host: string; port: number; auto: boolean; hasPassword: boolean } | null };
    twitch: TwitchStatus & { clientId: string };
    /** Only the browser Studio has the TikTok helper. */
    tiktok?: HelperStatus;
    activity: { at: number; kind: string; target: string; ok: boolean; error?: string }[];
  };
}

// ---- router ----------------------------------------------------------------------
// The static website lives at an unknown sub-folder, so it keeps its route after the # sign.
const currentPath = () => (__STATIC__ ? location.hash.replace(/^#/, '') || '/' : location.pathname);
export const hrefFor = (to: string) => (__STATIC__ ? `#${to}` : to);
/** Where a bundled file lives. The website is served from any folder, so it uses relative paths. */
export const assetUrl = (name: string) => (__STATIC__ ? name : `/${name}`);
export function navigate(to: string) {
  if (__STATIC__) location.hash = to;
  else {
    history.pushState(null, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }
  scrollTo(0, 0);
}
export const usePath = () =>
  useSyncExternalStore((l) => {
    const event = __STATIC__ ? 'hashchange' : 'popstate';
    addEventListener(event, l);
    return () => removeEventListener(event, l);
  }, currentPath);

// ---- messages --------------------------------------------------------------------
function createValue<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
      listeners.forEach((l) => l());
    },
    use: () =>
      useSyncExternalStore(
        (l) => {
          listeners.add(l);
          return () => listeners.delete(l);
        },
        () => value,
      ),
  };
}
/** 'login' means the optional lock is on and this browser has no valid session. */
export const auth = createValue<'checking' | 'login' | 'ok'>('checking');
export const notice = createValue<{ text: string; bad: boolean } | null>(null);
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
export function say(text: string, bad = false) {
  notice.set({ text, bad });
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.set(null), bad ? 8000 : 2500);
}

/** One request to the Studio engine: the desktop server, or (on the website) the engine in this tab. */
async function call(method: 'GET' | 'POST', path: string, body?: unknown) {
  if (__STATIC__) return local().request(method, path, body ?? {});
  const res = await fetch(path, {
    method,
    headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

/** Sends a change to the Studio. Shows the error and returns null if it fails. */
export async function post<T = { ok: boolean }>(path: string, body: unknown = {}): Promise<T | null> {
  try {
    const { status, data } = await call('POST', path, body);
    if (status === 401 && data.error === 'locked') auth.set('login');
    if (status >= 400) throw new Error(data.error ?? `Request failed (${status})`);
    return data as T;
  } catch (err) {
    say(
      err instanceof TypeError
        ? 'Cannot reach the LiveLoom server. Check that it is running.'
        : (err as Error).message,
      true,
    );
    return null;
  }
}
export async function get<T>(path: string): Promise<T | null> {
  try {
    const { status, data } = await call('GET', path);
    if (status === 401) auth.set('login');
    return status < 400 ? (data as T) : null;
  } catch {
    return null;
  }
}
/** A picture from the Library. The desktop server serves it; the website holds it in the tab. */
export const libraryFile = (id: string) =>
  __STATIC__ ? (local().fileDataUri(id) ?? '') : `/api/library/file/${id}`;
/** Erases all of LiveLoom's data in this browser, then reloads. */
export function wipeBrowserData() {
  local().wipe();
  location.reload();
}
/** Saves a file the Studio made (events CSV or the backup). */
export function saveFile(kind: 'csv' | 'export') {
  const f = local().download(kind);
  const url = URL.createObjectURL(new Blob([f.text], { type: f.type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = f.filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const demo = (body: Record<string, unknown>) => post('/api/demo', body);

// ---- socket with reconnection -------------------------------------------------------
export function connect(
  path: string,
  onMessage: (m: any) => void,
  onStatus: (up: boolean, code?: number) => void,
) {
  let socket: WebSocket | null = null,
    retry = 0,
    stopped = false,
    timer: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`);
    socket.onopen = () => {
      retry = 0;
      onStatus(true);
    };
    socket.onmessage = (e) => onMessage(JSON.parse(e.data as string));
    socket.onclose = (e) => {
      onStatus(false, e.code);
      if (!stopped) timer = setTimeout(open, Math.min(10_000, 500 * 2 ** retry++));
    };
  };
  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    socket?.close();
  };
}

export const studio = createValue<{ up: boolean; state: Snapshot | null; events: UniversalEvent[] }>({
  up: false,
  state: null,
  events: [],
});
export const effects = new Set<(e: Effect) => void>();
export const startStudio = () => {
  const onMessage = (m: any) => {
    const s = studio.get();
    if (m.kind === 'hello') studio.set({ up: true, state: m.state, events: m.events });
    else if (m.kind === 'state') studio.set({ ...s, state: { ...s.state, ...m.state } });
    else if (m.kind === 'event') studio.set({ ...s, events: [...s.events, m.event].slice(-500) });
    else if (m.kind === 'cleared') studio.set({ ...s, events: [] });
    else if (m.kind === 'effect') effects.forEach((f) => f(m.effect));
  };
  if (__STATIC__) {
    const stop = local().subscribe(onMessage);
    studio.set({ ...studio.get(), up: true });
    return stop;
  }
  return connect('/ws/studio', onMessage, (up) => studio.set({ ...studio.get(), up }));
};

export function useNow(interval = 500) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}

// ---- browser storage (per-viewer conveniences only) -----------------------------------
export const remember = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked */
  }
};
export function recall<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}

// ---- sound and speech ------------------------------------------------------------------
let audio: AudioContext | null = null;
export function playSound(preset: 'chime' | 'pop' | 'fanfare', volume = 0.15) {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    const notes = { chime: [880, 1318], pop: [520], fanfare: [523, 659, 784, 1046] }[preset];
    notes.forEach((frequency, i) => {
      const at = audio!.currentTime + i * 0.11;
      const osc = audio!.createOscillator(),
        gain = audio!.createGain();
      osc.type = preset === 'pop' ? 'sine' : 'triangle';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.35);
      osc.connect(gain).connect(audio!.destination);
      osc.start(at);
      osc.stop(at + 0.36);
    });
  } catch {
    /* audio unavailable */
  }
}

export interface SpeechSettings {
  enabled: boolean;
  sounds: boolean;
  voice: string;
  rate: number;
  volume: number;
}
export const speech = createValue<SpeechSettings & { queue: string[]; paused: boolean }>({
  ...recall<SpeechSettings>('liveloom.speech', {
    enabled: false,
    sounds: false,
    voice: '',
    rate: 1,
    volume: 1,
  }),
  queue: [],
  paused: false,
});
export const speechSupported = () => 'speechSynthesis' in window;
let speaking: SpeechSynthesisUtterance | null = null;
function pump() {
  const s = speech.get();
  if (!speechSupported() || speaking || s.paused || !s.queue.length) return;
  const [text, ...queue] = s.queue as [string, ...string[]];
  const u = new SpeechSynthesisUtterance(text);
  u.rate = s.rate;
  u.volume = s.volume;
  u.voice = speechSynthesis.getVoices().find((v) => v.voiceURI === s.voice) ?? null;
  u.onend = u.onerror = () => {
    if (speaking === u) {
      speaking = null;
      pump();
    }
  };
  speaking = u;
  speech.set({ ...s, queue });
  speechSynthesis.speak(u);
}
export function enqueueSpeech(text: string) {
  const s = speech.get();
  speech.set({ ...s, queue: [...s.queue, text].slice(-20) });
  pump();
}
export function configureSpeech(patch: Partial<SpeechSettings>) {
  const next = { ...speech.get(), ...patch };
  speech.set(next);
  const { enabled, sounds, voice, rate, volume } = next;
  remember('liveloom.speech', { enabled, sounds, voice, rate, volume });
}
export function pauseSpeech(paused: boolean) {
  speech.set({ ...speech.get(), paused });
  if (speechSupported()) {
    if (paused) speechSynthesis.pause();
    else speechSynthesis.resume();
  }
  pump();
}
export function clearSpeech() {
  speaking = null;
  speech.set({ ...speech.get(), queue: [], paused: false });
  if (speechSupported()) {
    speechSynthesis.cancel();
    speechSynthesis.resume();
  }
}
effects.add((e) => {
  if (e.kind === 'tts' && speech.get().enabled) enqueueSpeech(e.text);
  if (e.kind === 'sound' && speech.get().sounds) playSound(e.preset);
});
