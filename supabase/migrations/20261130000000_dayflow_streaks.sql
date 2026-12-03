create table if not exists public.dayflow_streaks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  current_streak integer not null default 0 check (current_streak >= 0),
  freeze_count smallint not null default 3 check (freeze_count between 0 and 5),
  reward_progress smallint not null default 0 check (reward_progress between 0 and 13),
  last_processed_date date not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.dayflow_streak_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  status text not null check (status in ('active', 'freeze', 'missed')),
  timezone text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, local_date)
);

alter table public.dayflow_streaks enable row level security;
alter table public.dayflow_streak_days enable row level security;

create policy "Users can read their own streak"
  on public.dayflow_streaks for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can read their own streak days"
  on public.dayflow_streak_days for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.dayflow_streaks, public.dayflow_streak_days from public, anon, authenticated;
grant select on public.dayflow_streaks, public.dayflow_streak_days to authenticated;

create or replace function public.advance_dayflow_streak(
  p_user_id uuid,
  p_local_date date,
  p_timezone text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last_processed_date date;
  v_current_streak integer;
  v_freeze_count smallint;
  v_reward_progress smallint;
  v_missed_date date;
  v_existing_status text;
begin
  insert into public.dayflow_streaks (user_id, last_processed_date)
  values (p_user_id, p_local_date - 1)
  on conflict (user_id) do nothing;

  select last_processed_date, current_streak, freeze_count, reward_progress
    into v_last_processed_date, v_current_streak, v_freeze_count, v_reward_progress
  from public.dayflow_streaks
  where user_id = p_user_id
  for update;

  if v_last_processed_date < p_local_date - 1 then
    for v_missed_date in
      select generated_date::date
      from pg_catalog.generate_series(
        v_last_processed_date + 1,
        p_local_date - 1,
        interval '1 day'
      ) as generated_date
    loop
      select status
        into v_existing_status
      from public.dayflow_streak_days
      where user_id = p_user_id
        and local_date = v_missed_date;

      if not found then
        if v_freeze_count > 0 then
          v_freeze_count := v_freeze_count - 1;
          insert into public.dayflow_streak_days (user_id, local_date, status, timezone)
          values (p_user_id, v_missed_date, 'freeze', p_timezone);
        else
          v_current_streak := 0;
          v_reward_progress := 0;
          insert into public.dayflow_streak_days (user_id, local_date, status, timezone)
          values (p_user_id, v_missed_date, 'missed', p_timezone);
        end if;
      end if;
    end loop;

    update public.dayflow_streaks
    set current_streak = v_current_streak,
        freeze_count = v_freeze_count,
        reward_progress = v_reward_progress,
        last_processed_date = p_local_date - 1,
        updated_at = clock_timestamp()
    where user_id = p_user_id;
  end if;
end;
$$;

create or replace function public.dayflow_streak_snapshot(
  p_user_id uuid,
  p_local_date date
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'current_streak', streak.current_streak,
    'freeze_count', streak.freeze_count,
    'reward_progress', streak.reward_progress,
    'local_date', p_local_date,
    'week', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'date', calendar.local_date,
            'status', coalesce(
              streak_day.status,
              case when calendar.local_date > p_local_date then 'future' else 'pending' end
            )
          )
          order by calendar.local_date
        ),
        '[]'::jsonb
      )
      from (
        select generated_date::date as local_date
        from pg_catalog.generate_series(
          date_trunc('week', p_local_date::timestamp)::date,
          date_trunc('week', p_local_date::timestamp)::date + 6,
          interval '1 day'
        ) as generated_date
      ) as calendar
      left join public.dayflow_streak_days as streak_day
        on streak_day.user_id = streak.user_id
        and streak_day.local_date = calendar.local_date
    )
  )
  from public.dayflow_streaks as streak
  where streak.user_id = p_user_id;
$$;

create or replace function public.get_dayflow_streak(p_timezone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_local_date date;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_timezone is null or not exists (
    select 1 from pg_catalog.pg_timezone_names where name = p_timezone
  ) then
    raise exception 'A valid IANA timezone is required';
  end if;

  v_local_date := (clock_timestamp() at time zone p_timezone)::date;
  perform public.advance_dayflow_streak(v_user_id, v_local_date, p_timezone);
  v_result := public.dayflow_streak_snapshot(v_user_id, v_local_date);
  return v_result;
end;
$$;

create or replace function public.record_dayflow_activity(
  p_timezone text,
  p_activity_type text,
  p_store_name text,
  p_record_id text,
  p_data jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_local_date date;
  v_expected_store text;
  v_activity_date date;
  v_inserted_user_id uuid;
  v_current_streak integer;
  v_freeze_count smallint;
  v_reward_progress smallint;
  v_existing_task_status text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_timezone is null or not exists (
    select 1 from pg_catalog.pg_timezone_names where name = p_timezone
  ) then
    raise exception 'A valid IANA timezone is required';
  end if;
  if p_record_id is null or char_length(p_record_id) not between 1 and 200 then
    raise exception 'A valid activity record id is required';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or p_data ->> 'id' is distinct from p_record_id then
    raise exception 'Activity data must contain the matching record id';
  end if;
  v_local_date := (clock_timestamp() at time zone p_timezone)::date;

  case p_activity_type
    when 'task' then
      v_expected_store := 'tasks';
      if p_data ->> 'status' is distinct from 'completed'
        or nullif(p_data ->> 'completedAt', '') is null then
        raise exception 'Only a completed task qualifies as a streak activity';
      end if;
      select data ->> 'status'
        into v_existing_task_status
      from public.dayflow_records
      where owner_id = v_user_id
        and store_name = 'tasks'
        and record_id = p_record_id
      for update;
      if not found then
        raise exception 'The task must already exist before it can be completed';
      end if;
      if v_existing_task_status = 'completed' and not exists (
        select 1
        from public.dayflow_streak_days
        where user_id = v_user_id
          and local_date = v_local_date
          and status = 'active'
      ) then
        raise exception 'The task is already complete';
      end if;
      v_activity_date := ((p_data ->> 'completedAt')::timestamptz at time zone p_timezone)::date;
    when 'habit' then
      v_expected_store := 'habitCheckins';
      if p_data ->> 'completed' is distinct from 'true' then
        raise exception 'Only a completed habit check-in qualifies as a streak activity';
      end if;
      if not exists (
        select 1
        from public.dayflow_records
        where owner_id = v_user_id
          and store_name = 'habits'
          and record_id = p_data ->> 'habitId'
      ) then
        raise exception 'The habit must exist in this account';
      end if;
      v_activity_date := (p_data ->> 'date')::date;
    when 'focus' then
      v_expected_store := 'focusSessions';
      if p_data ->> 'type' is distinct from 'focus'
        or p_data ->> 'completed' is distinct from 'true' then
        raise exception 'Only a completed focus session qualifies as a streak activity';
      end if;
      v_activity_date := ((p_data ->> 'timestamp')::timestamptz at time zone p_timezone)::date;
    when 'journal' then
      v_expected_store := 'notes';
      if p_data ->> 'category' is distinct from 'journal'
        or nullif(p_data ->> 'createdAt', '') is null then
        raise exception 'Only a new journal entry qualifies as a streak activity';
      end if;
      v_activity_date := ((p_data ->> 'createdAt')::timestamptz at time zone p_timezone)::date;
    when 'expense' then
      v_expected_store := 'expenses';
      if nullif(p_data ->> 'createdAt', '') is null then
        raise exception 'A transaction creation timestamp is required';
      end if;
      v_activity_date := ((p_data ->> 'createdAt')::timestamptz at time zone p_timezone)::date;
    else
      raise exception 'Unsupported streak activity type';
  end case;

  if p_store_name is distinct from v_expected_store then
    raise exception 'Activity type does not match its DayFlow record store';
  end if;
  if v_activity_date is distinct from v_local_date then
    raise exception 'Only activity performed on the current local date qualifies';
  end if;

  insert into public.dayflow_records (owner_id, store_name, record_id, data)
  values (v_user_id, p_store_name, p_record_id, p_data)
  on conflict (owner_id, store_name, record_id)
  do update set data = excluded.data, updated_at = clock_timestamp();

  perform public.advance_dayflow_streak(v_user_id, v_local_date, p_timezone);

  insert into public.dayflow_streak_days (user_id, local_date, status, timezone)
  values (v_user_id, v_local_date, 'active', p_timezone)
  on conflict (user_id, local_date) do nothing
  returning user_id into v_inserted_user_id;

  if v_inserted_user_id is not null then
    select current_streak, freeze_count, reward_progress
      into v_current_streak, v_freeze_count, v_reward_progress
    from public.dayflow_streaks
    where user_id = v_user_id
    for update;

    v_reward_progress := v_reward_progress + 1;
    if v_reward_progress >= 14 then
      if v_freeze_count < 5 then
        v_freeze_count := v_freeze_count + 1;
      end if;
      v_reward_progress := 0;
    end if;

    update public.dayflow_streaks
    set current_streak = v_current_streak + 1,
        freeze_count = v_freeze_count,
        reward_progress = v_reward_progress,
        last_processed_date = greatest(last_processed_date, v_local_date),
        updated_at = clock_timestamp()
    where user_id = v_user_id;
  end if;

  return public.dayflow_streak_snapshot(v_user_id, v_local_date);
end;
$$;

revoke all on function public.advance_dayflow_streak(uuid, date, text) from public, anon, authenticated;
revoke all on function public.dayflow_streak_snapshot(uuid, date) from public, anon, authenticated;
revoke all on function public.get_dayflow_streak(text) from public, anon;
revoke all on function public.record_dayflow_activity(text, text, text, text, jsonb) from public, anon;
grant execute on function public.get_dayflow_streak(text) to authenticated;
grant execute on function public.record_dayflow_activity(text, text, text, text, jsonb) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'dayflow_streaks'
  ) then
    alter publication supabase_realtime add table public.dayflow_streaks;
  end if;
  if not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'dayflow_streak_days'
  ) then
    alter publication supabase_realtime add table public.dayflow_streak_days;
  end if;
end;
$$;
