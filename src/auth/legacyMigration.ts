import { localDb, STORES, StoreName } from '../db/indexedDB';
import type { Json } from './database.types';
import { requireSupabaseClient } from './supabase';

export interface LegacyRecord {
  store_name: StoreName;
  record_id: string;
  data: Json;
}

const stores = Object.values(STORES) as StoreName[];
const MIGRATION_BATCH_SIZE = 500;

async function getAuthenticatedUserId(): Promise<string> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;

  const userId = data.session?.user.id;
  if (!userId) throw new Error('You must be signed in to migrate DayFlow records.');
  return userId;
}

function recordKey(storeName: string, recordId: string): string {
  return JSON.stringify([storeName, recordId]);
}

export async function collectLegacyRecords(): Promise<LegacyRecord[]> {
  const records: LegacyRecord[] = [];
  const database = await localDb.getDB();
  const missingStores = stores.filter((storeName) => !database.objectStoreNames.contains(storeName));
  if (missingStores.length > 0) {
    throw new Error(`The local DayFlow database is missing expected stores: ${missingStores.join(', ')}.`);
  }

  for (const storeName of stores) {
    const items = await localDb.getAll<{ id?: string; key?: string }>(storeName);
    for (const item of items) {
      const recordId = storeName === STORES.SETTINGS ? item.key : item.id;
      if (typeof recordId !== 'string' || recordId.length === 0) {
        throw new Error(`A local ${storeName} record is missing its id.`);
      }
      if (recordId.length > 200) {
        throw new Error(`A local ${storeName} record has an id longer than 200 characters.`);
      }
      records.push({
        store_name: storeName,
        record_id: recordId,
        data: item as Json,
      });
    }
  }

  const settingsIndex = records.findIndex(
    (record) => record.store_name === STORES.SETTINGS && record.record_id === 'user_settings'
  );
  const storedSettings = settingsIndex >= 0 ? records[settingsIndex].data : null;
  const currentSettings =
    storedSettings && typeof storedSettings === 'object' && !Array.isArray(storedSettings)
      ? storedSettings.value
      : null;
  let settingsValue =
    currentSettings && typeof currentSettings === 'object' && !Array.isArray(currentSettings)
      ? currentSettings as Record<string, Json | undefined>
      : {};

  const legacySettings = localStorage.getItem('dayflow_settings');
  if (legacySettings) {
    let value: Json;
    try {
      value = JSON.parse(legacySettings) as Json;
    } catch {
      throw new Error('The saved local settings are invalid. Export or remove them before migration.');
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      settingsValue = { ...settingsValue, ...value };
    }
  }

  const legacyCountdowns = localStorage.getItem('dayflow_custom_countdowns');
  if (legacyCountdowns) {
    let value: Json;
    try {
      value = JSON.parse(legacyCountdowns) as Json;
    } catch {
      throw new Error('The saved local countdowns are invalid. Export or remove them before migration.');
    }
    if (!Array.isArray(value)) throw new Error('The saved local countdown data has an invalid format.');
    settingsValue = { ...settingsValue, customCountdowns: value };
  }

  if (Object.keys(settingsValue).length > 0) {
    const settingsRecord: LegacyRecord = {
      store_name: STORES.SETTINGS,
      record_id: 'user_settings',
      data: { key: 'user_settings', value: settingsValue },
    };
    if (settingsIndex >= 0) records[settingsIndex] = settingsRecord;
    else records.push(settingsRecord);
  }

  return records;
}

export async function getMissingLegacyRecords(
  records: LegacyRecord[],
  expectedUserId?: string
): Promise<LegacyRecord[]> {
  if (records.length === 0) return [];

  const client = requireSupabaseClient();
  const userId = await getAuthenticatedUserId();
  if (expectedUserId && userId !== expectedUserId) {
    throw new Error('The signed-in account changed during migration. Sign back in and retry.');
  }
  const existingKeys = new Set<string>();
  const idsByStore = new Map<StoreName, string[]>();

  for (const record of records) {
    const ids = idsByStore.get(record.store_name) ?? [];
    ids.push(record.record_id);
    idsByStore.set(record.store_name, ids);
  }

  for (const [storeName, ids] of idsByStore) {
    for (let offset = 0; offset < ids.length; offset += MIGRATION_BATCH_SIZE) {
      const batchIds = ids.slice(offset, offset + MIGRATION_BATCH_SIZE);
      const { data, error } = await client
        .from('dayflow_records')
        .select('store_name, record_id')
        .eq('owner_id', userId)
        .eq('store_name', storeName)
        .in('record_id', batchIds);
      if (error) throw error;

      for (const remoteRecord of data ?? []) {
        existingKeys.add(recordKey(remoteRecord.store_name, remoteRecord.record_id));
      }
    }
  }

  return records.filter((record) => !existingKeys.has(recordKey(record.store_name, record.record_id)));
}

export async function importLegacyRecords(records: LegacyRecord[]): Promise<void> {
  if (records.length === 0) return;

  const client = requireSupabaseClient();
  const userId = await getAuthenticatedUserId();
  const batchCount = Math.ceil(records.length / MIGRATION_BATCH_SIZE);

  for (let offset = 0; offset < records.length; offset += MIGRATION_BATCH_SIZE) {
    const batch = records.slice(offset, offset + MIGRATION_BATCH_SIZE);
    const batchNumber = Math.floor(offset / MIGRATION_BATCH_SIZE) + 1;
    const { data, error } = await client.rpc('migrate_dayflow_records', {
      p_records: batch as unknown as Json,
    });
    if (error) {
      const details = [
        error.message,
        error.details,
        error.hint,
        error.code ? `Code: ${error.code}` : '',
      ].filter(Boolean);
      throw new Error(`Import batch ${batchNumber} of ${batchCount} failed: ${details.join(' ')}`);
    }
    if (data !== true) {
      throw new Error(
        `Supabase did not confirm import batch ${batchNumber} of ${batchCount}. Apply the retry-safe migration and retry.`
      );
    }
  }

  const missingRecords = await getMissingLegacyRecords(records, userId);
  const currentUserId = await getAuthenticatedUserId();
  if (currentUserId !== userId) {
    throw new Error('The signed-in account changed during migration. Sign back in and retry.');
  }
  if (missingRecords.length > 0) {
    throw new Error(
      `Supabase accepted the import but ${missingRecords.length} local records could not be verified for this account. Retry the import.`
    );
  }
}
