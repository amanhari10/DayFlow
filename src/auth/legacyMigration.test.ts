// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getDB: vi.fn(),
  getAll: vi.fn(),
  getSession: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  localRecords: {} as Record<string, Array<{ id?: string; key?: string }>>,
  localStoreNames: [] as string[],
  remoteRecords: [] as Array<{
    owner_id: string;
    store_name: string;
    record_id: string;
    data: unknown;
  }>,
  rpcBatches: [] as unknown[],
  ownerFilters: [] as unknown[],
}));

vi.mock('../db/indexedDB', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../db/indexedDB')>();
  return {
    ...actual,
    localDb: { getDB: mocks.getDB, getAll: mocks.getAll },
  };
});

vi.mock('./supabase', () => ({
  requireSupabaseClient: () => ({
    auth: { getSession: mocks.getSession },
    from: mocks.from,
    rpc: mocks.rpc,
  }),
}));

import { STORES } from '../db/indexedDB';
import { collectLegacyRecords, getMissingLegacyRecords, importLegacyRecords } from './legacyMigration';

describe('legacy DayFlow migration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.localRecords = {};
    mocks.localStoreNames = Object.values(STORES);
    mocks.remoteRecords = [];
    mocks.rpcBatches = [];
    mocks.ownerFilters = [];
    mocks.getDB.mockResolvedValue({
      objectStoreNames: {
        contains: (storeName: string) => mocks.localStoreNames.includes(storeName),
      },
    });
    mocks.getAll.mockImplementation(async (storeName: string) => mocks.localRecords[storeName] ?? []);
    mocks.getSession.mockResolvedValue({
      data: { session: { user: { id: 'signed-in-user' } } },
      error: null,
    });
    mocks.from.mockImplementation(() => {
      const filters: Record<string, unknown> = {};
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn((column: string, value: unknown) => {
          filters[column] = value;
          if (column === 'owner_id') mocks.ownerFilters.push(value);
          return query;
        }),
        in: vi.fn(async (_column: string, values: string[]) => ({
          data: mocks.remoteRecords
            .filter(
              (record) =>
                record.owner_id === filters.owner_id &&
                record.store_name === filters.store_name &&
                values.includes(record.record_id)
            )
            .map(({ store_name, record_id }) => ({ store_name, record_id })),
          error: null,
        })),
      };
      return query;
    });
    mocks.rpc.mockImplementation(async (_name: string, args: { p_records: Array<{
      store_name: string;
      record_id: string;
      data: unknown;
    }> }) => {
      mocks.rpcBatches.push(args.p_records);
      for (const record of args.p_records) {
        const alreadyExists = mocks.remoteRecords.some(
          (remote) =>
            remote.owner_id === 'signed-in-user' &&
            remote.store_name === record.store_name &&
            remote.record_id === record.record_id
        );
        if (!alreadyExists) {
          mocks.remoteRecords.push({
            owner_id: 'signed-in-user',
            ...record,
          });
        }
      }
      return { data: true, error: null };
    });
  });

  it('collects records from every declared store using each store key', async () => {
    for (const storeName of Object.values(STORES)) {
      mocks.localRecords[storeName] =
        storeName === STORES.SETTINGS
          ? [{ key: 'user_settings', value: { theme: 'dark' } } as { key: string }]
          : [{ id: `${storeName}-record` }];
    }

    const records = await collectLegacyRecords();

    expect(mocks.getAll).toHaveBeenCalledTimes(Object.values(STORES).length);
    expect(records).toHaveLength(Object.values(STORES).length);
    expect(records.find((record) => record.store_name === STORES.SETTINGS)).toEqual({
      store_name: STORES.SETTINGS,
      record_id: 'user_settings',
      data: { key: 'user_settings', value: { theme: 'dark' } },
    });
    expect(records.some((record) => record.record_id === 'tasks-record')).toBe(true);
  });

  it('fails instead of silently skipping an expected but missing store', async () => {
    mocks.localStoreNames = Object.values(STORES).filter((storeName) => storeName !== STORES.REVIEW_RECORDS);

    await expect(collectLegacyRecords()).rejects.toThrow('missing expected stores: reviewRecords');
    expect(mocks.getAll).not.toHaveBeenCalled();
  });

  it('checks only the signed-in user and imports large collections in retry-safe batches', async () => {
    const existing = {
      owner_id: 'signed-in-user',
      store_name: STORES.TASKS,
      record_id: 'task-0',
      data: { title: 'keep existing value' },
    };
    mocks.remoteRecords.push(existing);
    const records = Array.from({ length: 501 }, (_, index) => ({
      store_name: STORES.TASKS,
      record_id: `task-${index}`,
      data: { id: `task-${index}`, title: `Task ${index}` },
    }));

    const missing = await getMissingLegacyRecords(records);
    expect(missing).toHaveLength(500);
    expect(mocks.ownerFilters.every((ownerId) => ownerId === 'signed-in-user')).toBe(true);

    await importLegacyRecords(records);

    expect(mocks.rpcBatches.map((batch) => (batch as unknown[]).length)).toEqual([500, 1]);
    expect(mocks.remoteRecords).toHaveLength(501);
    expect(mocks.remoteRecords[0]).toEqual(existing);
    expect(mocks.rpc).toHaveBeenNthCalledWith(
      1,
      'migrate_dayflow_records',
      { p_records: records.slice(0, 500) }
    );
    expect(mocks.ownerFilters.every((ownerId) => ownerId === 'signed-in-user')).toBe(true);
  });

  it('does not report success when the imported record keys cannot be verified', async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    await expect(
      importLegacyRecords([{ store_name: STORES.TASKS, record_id: 'missing', data: {} }])
    ).rejects.toThrow('could not be verified');
  });
});
