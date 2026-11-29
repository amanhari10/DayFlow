export function applyRealtimeChange<T extends { id: string }>(
  records: T[],
  recordId: string,
  record: T | null
): T[] {
  if (!record) return records.filter((item) => item.id !== recordId);

  let inserted = false;
  const updated = records.flatMap((item) => {
    if (item.id !== recordId) return [item];
    if (inserted) return [];
    inserted = true;
    return [record];
  });

  return inserted ? updated : [...updated, record];
}

export function uniqueRecords<T extends { id: string }>(records: T[]): T[] {
  const unique = new Map<string, T>();
  records.forEach((record) => unique.set(record.id, record));
  return [...unique.values()];
}

export function parseRealtimeTimestamp(timestamp: string): number {
  const milliseconds = Date.parse(timestamp);
  if (!Number.isFinite(milliseconds)) return Number.NaN;

  const fraction = timestamp.match(/\.(\d+)/)?.[1] ?? '';
  const subMillisecond =
    fraction.length > 3
      ? Number(`0.${fraction.slice(3).padEnd(3, '0')}`)
      : 0;
  return milliseconds + subMillisecond;
}

export function isStaleRealtimeVersion(incoming: number, current: number | undefined): boolean {
  return Number.isFinite(incoming) && current !== undefined && incoming < current;
}
