import { Cloud, readConfig, type CloudConfig } from './supabase.ts';

/** The site's public Supabase settings, from config.js. Null means accounts are not set up on this site. */
export const cloudConfig = (): CloudConfig | null => (__STATIC__ ? readConfig() : null);

let shared: Cloud | null | undefined;
/** One account client for the whole page. */
export function sharedCloud(): Cloud | null {
  if (shared === undefined) {
    const config = cloudConfig();
    shared = config ? new Cloud(config) : null;
  }
  return shared;
}
