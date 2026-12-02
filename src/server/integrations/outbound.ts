import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { checkDestinationUrl, isPrivateAddress, type DestinationKind } from '../../core/net/safeUrl.ts';

export type Resolve = (host: string) => Promise<{ address: string; family: number }[]>;
export interface TransportRequest {
  url: URL;
  address: string;
  family: number;
  body: string;
  timeoutMs: number;
}
export type Transport = (req: TransportRequest) => Promise<{ status: number }>;
export type SendResult = { ok: true; status: number } | { ok: false; error: string };

const MAX_BODY = 100_000;
const defaultResolve: Resolve = (host) => dnsLookup(host, { all: true });

/** Connects to the address we already vetted, so a second DNS answer cannot redirect the request. */
const defaultTransport: Transport = ({ url, address, family, body, timeoutMs }) =>
  new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        method: 'POST',
        hostname: url.hostname,
        path: url.pathname + url.search,
        port: 443,
        servername: url.hostname,
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'User-Agent': 'LIVELOOM-local',
        },
        lookup: (_h, _o, cb) => (cb as (e: null, a: string, f: number) => void)(null, address, family),
      },
      (res) => {
        res.resume();
        resolve({ status: res.statusCode ?? 0 });
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(body);
  });

/**
 * Sends one JSON POST to a person-supplied address. Redirects are not followed, private network
 * addresses are refused, and errors never repeat the address (it can contain a secret token).
 */
export async function postJson(
  kind: DestinationKind,
  rawUrl: string,
  payload: unknown,
  deps: { resolve?: Resolve; transport?: Transport; timeoutMs?: number } = {},
): Promise<SendResult> {
  const checked = checkDestinationUrl(kind, rawUrl);
  if (!checked.ok) return { ok: false, error: checked.reason };
  const body = JSON.stringify(payload);
  if (body.length > MAX_BODY) return { ok: false, error: 'The message is too large to send.' };
  let addresses: { address: string; family: number }[];
  try {
    addresses = await (deps.resolve ?? defaultResolve)(checked.url.hostname);
  } catch {
    return { ok: false, error: 'The host name could not be found.' };
  }
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address)))
    return { ok: false, error: 'That address points at a private network, so it was not contacted.' };
  try {
    const { status } = await (deps.transport ?? defaultTransport)({
      url: checked.url,
      address: addresses[0]!.address,
      family: addresses[0]!.family,
      body,
      timeoutMs: deps.timeoutMs ?? 8000,
    });
    if (status >= 200 && status < 300) return { ok: true, status };
    if (status === 429) return { ok: false, error: 'The service said slow down (HTTP 429).' };
    if (status >= 300 && status < 400)
      return { ok: false, error: 'The service redirected the request, which is not followed.' };
    return { ok: false, error: `The service answered HTTP ${status}.` };
  } catch (err) {
    return {
      ok: false,
      error:
        (err as Error).message === 'timeout'
          ? 'The service did not answer in time.'
          : 'The connection failed.',
    };
  }
}
