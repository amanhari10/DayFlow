create table if not exists public.dayflow_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 120),
  age smallint check (age is null or age between 1 and 120),
  affiliation text check (affiliation is null or char_length(affiliation) <= 160),
  gender text check (
    gender is null or gender in ('woman', 'man', 'non_binary', 'self_describe', 'prefer_not_to_say')
  ),
  gender_self_described text check (
    gender_self_described is null or char_length(gender_self_described) <= 80
  ),
  migration_completed boolean not null default false
);

alter table public.dayflow_profiles enable row level security;

create policy "Users can read their own profile"
  on public.dayflow_profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "Users can update their own profile"
  on public.dayflow_profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

grant select, update on public.dayflow_profiles to authenticated;

create or replace function public.create_dayflow_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.dayflow_profiles (
    id,
    full_name,
    age,
    affiliation,
    gender,
    gender_self_described
  )
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 'DayFlow User'),
    nullif(new.raw_user_meta_data ->> 'age', '')::smallint,
    nullif(btrim(new.raw_user_meta_data ->> 'affiliation'), ''),
    nullif(new.raw_user_meta_data ->> 'gender', ''),
    nullif(btrim(new.raw_user_meta_data ->> 'gender_self_described'), '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created_dayflow_profile
  after insert on auth.users
  for each row execute procedure public.create_dayflow_profile();

revoke all on function public.create_dayflow_profile() from public, anon, authenticated;

create table if not exists public.dayflow_records (
  owner_id uuid not null references auth.users (id) on delete cascade,
  store_name text not null check (
    store_name in (
      'tasks', 'events', 'birthdays', 'habits', 'habitCheckins', 'notes',
      'focusSessions', 'notifications', 'settings', 'goals', 'bucketList',
      'timelineMemories', 'specialDates', 'studentCourses', 'skillsCerts',
      'jobApplications', 'knowledgeItems', 'expenses', 'savingsGoals',
      'wishlist', 'subscriptions', 'workouts', 'wellnessLogs', 'readingBooks',
      'tripPlans', 'mealPlans', 'householdChores', 'vaultDocuments',
      'decisionItems', 'reviewRecords'
    )
  ),
  record_id text not null check (char_length(record_id) between 1 and 200),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, store_name, record_id)
);

create index if not exists dayflow_records_owner_store_idx
  on public.dayflow_records (owner_id, store_name);

alter table public.dayflow_records enable row level security;

create policy "Users can access only their own DayFlow records"
  on public.dayflow_records for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.dayflow_records to authenticated;

create or replace function public.migrate_dayflow_records(p_records jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_records is null or jsonb_typeof(p_records) <> 'array' then
    raise exception 'Records must be an array';
  end if;
  if jsonb_array_length(p_records) > 5000 then
    raise exception 'Too many records in a single migration';
  end if;
  if exists (
    select 1 from public.dayflow_records where owner_id = current_user_id
  ) then
    return false;
  end if;

  insert into public.dayflow_records (owner_id, store_name, record_id, data)
  select current_user_id, records.store_name, records.record_id, records.data
  from jsonb_to_recordset(p_records) as records(
    store_name text,
    record_id text,
    data jsonb
  );
  return true;
end;
$$;

create or replace function public.replace_dayflow_records(p_records jsonb, p_replace boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_records is null or jsonb_typeof(p_records) <> 'array' then
    raise exception 'Records must be an array';
  end if;
  if jsonb_array_length(p_records) > 5000 then
    raise exception 'Too many records in a single restore';
  end if;

  if p_replace then
    delete from public.dayflow_records where owner_id = current_user_id;
  end if;

  insert into public.dayflow_records (owner_id, store_name, record_id, data)
  select current_user_id, records.store_name, records.record_id, records.data
  from jsonb_to_recordset(p_records) as records(
    store_name text,
    record_id text,
    data jsonb
  )
  on conflict (owner_id, store_name, record_id)
  do update set data = excluded.data, updated_at = now();
end;
$$;

revoke all on function public.migrate_dayflow_records(jsonb) from public, anon;
revoke all on function public.replace_dayflow_records(jsonb, boolean) from public, anon;
grant execute on function public.migrate_dayflow_records(jsonb) to authenticated;
grant execute on function public.replace_dayflow_records(jsonb, boolean) to authenticated;
