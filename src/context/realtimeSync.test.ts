import { describe, expect, it } from 'vitest';
import {
  applyRealtimeChange,
  isStaleRealtimeVersion,
  parseRealtimeTimestamp,
  uniqueRecords,
} from './realtimeSync';

type TestRecord = { id: string; value: string };

describe('Realtime record updates', () => {
  it('inserts and updates records without creating duplicates', () => {
    const first = { id: 'one', value: 'first' };
    const updated = { id: 'one', value: 'updated' };

    expect(applyRealtimeChange([], first.id, first)).toEqual([first]);
    expect(applyRealtimeChange([first], updated.id, updated)).toEqual([updated]);
    expect(applyRealtimeChange([first, first], updated.id, updated)).toEqual([updated]);
  });

  it('removes all copies of a deleted record and deduplicates snapshots', () => {
    const record = { id: 'one', value: 'saved' };

    expect(applyRealtimeChange([record, record], record.id, null)).toEqual([]);
    expect(uniqueRecords([record, record])).toEqual([record]);
  });

  it('orders record versions more precisely than JavaScript millisecond timestamps', () => {
    const first = parseRealtimeTimestamp('2026-11-29T01:00:00.123400Z');
    const second = parseRealtimeTimestamp('2026-11-29T01:00:00.123900Z');

    expect(second).toBeGreaterThan(first);
    expect(isStaleRealtimeVersion(first, second)).toBe(true);
    expect(isStaleRealtimeVersion(second, first)).toBe(false);
  });
});
