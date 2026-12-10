/** Fills {placeholders} in wording the person wrote. Unknown names are left as typed. Never produces markup. */
export function fillFormat(format: string, vars: Record<string, string | number>): string {
  return format.replace(/\{([a-z]{1,12})\}/g, (whole, name: string) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : whole,
  );
}
/** Placeholders each kind of overlay piece understands, shown next to the wording box in the editor. */
export const FORMAT_HELP: Partial<Record<string, { fallback: string; names: string[] }>> = {
  goal: { fallback: '{count} / {target}', names: ['count', 'target', 'percent', 'left'] },
  recent: { fallback: '{user}', names: ['user'] },
  giftfeed: { fallback: '{user} sent {gift} x{count}', names: ['user', 'gift', 'count', 'amount', 'unit'] },
  chat: { fallback: '{user} {message}', names: ['user', 'message'] },
  giftcounter: { fallback: '{count}', names: ['count', 'unit'] },
  viewers: { fallback: '{count}', names: ['count'] },
  counter: { fallback: '{count}', names: ['count'] },
  coinjar: { fallback: '{count} / {target}', names: ['count', 'target', 'percent', 'unit'] },
};
