import { requireSupabaseClient } from '../auth/supabase';
import type { Json } from '../auth/database.types';

export type StreakActivityType = 'task' | 'habit' | 'focus' | 'journal' | 'expense';
export type StreakDayStatus = 'active' | 'freeze' | 'missed' | 'pending' | 'future';

export interface StreakDay {
  date: string;
  status: StreakDayStatus;
}

export interface StreakSnapshot {
  currentStreak: number;
  freezeCount: number;
  rewardProgress: number;
  localDate: string;
  week: StreakDay[];
}

function isObject(value: Json | null): value is { [key: string]: Json | undefined } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSnapshot(value: Json | null): StreakSnapshot {
  if (!isObject(value)) throw new Error('Supabase returned an invalid streak response.');

  const { current_streak, freeze_count, reward_progress, local_date, week } = value;
  if (
    typeof current_streak !== 'number'
    || !Number.isInteger(current_streak)
    || current_streak < 0
    || typeof freeze_count !== 'number'
    || !Number.isInteger(freeze_count)
    || freeze_count < 0
    || freeze_count > 5
    || typeof reward_progress !== 'number'
    || !Number.isInteger(reward_progress)
    || reward_progress < 0
    || reward_progress > 13
    || typeof local_date !== 'string'
    || !Array.isArray(week)
  ) {
    throw new Error('Supabase returned an invalid streak response.');
  }

  const parsedWeek = week.map((day): StreakDay => {
    if (!isObject(day)) throw new Error('Supabase returned an invalid streak week.');
    const date = day.date;
    const status = day.status;
    if (
      typeof date !== 'string'
      || typeof status !== 'string'
      || !['active', 'freeze', 'missed', 'pending', 'future'].includes(status)
    ) {
      throw new Error('Supabase returned an invalid streak week.');
    }
    return { date, status: status as StreakDayStatus };
  });

  if (parsedWeek.length !== 7) throw new Error('Supabase returned an invalid streak week.');

  return {
    currentStreak: current_streak,
    freezeCount: freeze_count,
    rewardProgress: reward_progress,
    localDate: local_date,
    week: parsedWeek,
  };
}

function getLocalTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export async function fetchStreakSnapshot(): Promise<StreakSnapshot> {
  const { data, error } = await requireSupabaseClient().rpc('get_dayflow_streak', {
    p_timezone: getLocalTimezone(),
  });
  if (error) throw error;
  return parseSnapshot(data);
}

export async function saveStreakActivity<T extends { id: string }>(
  activityType: StreakActivityType,
  storeName: string,
  record: T
): Promise<StreakSnapshot> {
  const { data, error } = await requireSupabaseClient().rpc('record_dayflow_activity', {
    p_timezone: getLocalTimezone(),
    p_activity_type: activityType,
    p_store_name: storeName,
    p_record_id: record.id,
    p_data: record as unknown as Json,
  });
  if (error) throw error;
  return parseSnapshot(data);
}
