import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export interface LockRecord {
  salt: string;
  hash: string;
}
const KEY_LEN = 64;
const SESSION_MS = 12 * 60 * 60 * 1000;
export const MIN_PASSWORD = 8;

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password.normalize('NFKC'),
      salt,
      KEY_LEN,
      { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (e, k) => (e ? reject(e) : resolve(k)),
    ),
  );

export async function makeLock(password: string): Promise<LockRecord> {
  const salt = randomBytes(16);
  return { salt: salt.toString('base64'), hash: (await derive(password, salt)).toString('base64') };
}
export async function checkPassword(record: LockRecord, password: string): Promise<boolean> {
  const want = Buffer.from(record.hash, 'base64');
  const got = await derive(password, Buffer.from(record.salt, 'base64'));
  return want.length === got.length && timingSafeEqual(want, got);
}

/**
 * Optional lock for the Studio. When on, the interface and its API need a signed-in session cookie.
 * Overlay browser sources keep working because they authenticate with their own secret address.
 */
export class Lock {
  private sessions = new Map<string, number>();
  private failures: number[] = [];
  constructor(
    private record: LockRecord | null,
    private readonly save: (r: LockRecord | null) => void,
    private readonly now: () => number = Date.now,
  ) {}
  get enabled() {
    return this.record !== null;
  }
  async set(password: string, current?: string) {
    if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
    if (password.length > 200) throw new Error('That password is too long.');
    if (this.record && !(await checkPassword(this.record, current ?? '')))
      throw new Error('The current password is not right.');
    this.record = await makeLock(password);
    this.sessions.clear();
    this.save(this.record);
  }
  async remove(password: string) {
    if (this.record && !(await checkPassword(this.record, password)))
      throw new Error('The password is not right.');
    this.record = null;
    this.sessions.clear();
    this.save(null);
  }
  /** Returns a session token, or null. Five wrong tries in a minute pause further tries. */
  async login(password: string): Promise<{ token: string } | { error: string; wait?: boolean }> {
    const t = this.now();
    this.failures = this.failures.filter((x) => t - x < 60_000);
    if (this.failures.length >= 5) return { error: 'Too many tries. Wait a minute.', wait: true };
    if (!this.record || !(await checkPassword(this.record, password))) {
      this.failures.push(t);
      return { error: 'That password is not right.' };
    }
    const token = randomBytes(32).toString('base64url');
    this.sessions.set(token, t + SESSION_MS);
    return { token };
  }
  valid(token: string | undefined): boolean {
    if (!this.record) return true;
    if (!token) return false;
    const exp = this.sessions.get(token);
    if (!exp || exp < this.now()) {
      this.sessions.delete(token);
      return false;
    }
    return true;
  }
  logout(token: string | undefined) {
    if (token) this.sessions.delete(token);
  }
}
