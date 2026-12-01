import type { UniversalEvent } from './events/schema.ts';

/** Quotes every cell and defuses spreadsheet formulas typed by viewers. */
export function csvCell(value: unknown): string {
  let s = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
}
export function eventsToCsv(events: UniversalEvent[]): string {
  const head = [
    'timestamp',
    'source',
    'platform',
    'type',
    'user',
    'message',
    'gift',
    'gift_count',
    'value',
    'unit',
    'count',
  ];
  const rows = events.map((e) => [
    e.timestamp,
    e.source,
    e.platform,
    e.type,
    e.user?.name,
    e.message,
    e.gift?.name,
    e.gift?.count,
    e.value?.amount,
    e.value?.unit,
    e.count,
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
