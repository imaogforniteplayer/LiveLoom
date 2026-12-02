export type DestinationKind = 'discord' | 'webhook';
export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: string };

const DISCORD_HOSTS = new Set(['discord.com', 'ptb.discord.com', 'canary.discord.com', 'discordapp.com']);

/**
 * Accepts only public https addresses a person could reasonably paste: no passwords in the URL,
 * no IP addresses, no local names, no unusual ports. DNS answers are checked again at connect time.
 */
export function checkDestinationUrl(kind: DestinationKind, raw: string): UrlCheck {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'That is not a valid web address.' };
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'The address must start with https://.' };
  if (url.username || url.password)
    return { ok: false, reason: 'Remove the user name or password from the address.' };
  if (url.port && url.port !== '443')
    return { ok: false, reason: 'Only the standard https port is allowed.' };
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('[') || /^[\d.]+$/.test(host))
    return { ok: false, reason: 'Use a host name, not an IP address.' };
  if (
    !host.includes('.') ||
    host === 'localhost' ||
    /\.(local|localhost|internal|lan|home|corp|test|invalid)$/.test(host)
  )
    return { ok: false, reason: 'That host name is not on the public internet.' };
  if (kind === 'discord' && (!DISCORD_HOSTS.has(host) || !url.pathname.startsWith('/api/webhooks/')))
    return { ok: false, reason: 'Paste the full Discord webhook address (discord.com/api/webhooks/…).' };
  return { ok: true, url };
}

/** True for addresses that must never be contacted from a user-supplied destination. */
export function isPrivateAddress(ip: string): boolean {
  const v = ip.toLowerCase();
  if (v.includes(':')) {
    if (v === '::' || v === '::1') return true;
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return /^(fc|fd|fe[89ab]|ff)/.test(v) || v.startsWith('2001:db8') || v.startsWith('64:ff9b');
  }
  const p = v.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p as [number, number, number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0)) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0)
  );
}
