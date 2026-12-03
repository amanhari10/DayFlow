begin;

create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '00000000-0000-0000-0000-000000000101', 'authenticated', 'authenticated',
    'streak-owner@example.test', 'not-used', now(), '{}'::jsonb,
    '{"full_name":"Streak Owner"}'::jsonb, now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000102', 'authenticated', 'authenticated',
    'streak-other@example.test', 'not-used', now(), '{}'::jsonb,
    '{"full_name":"Other User"}'::jsonb, now(), now()
  );

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);

select is(
  (public.get_dayflow_streak('UTC') ->> 'freeze_count')::integer,
  3,
  'a first visit initializes three freezes'
);
select is(
  (public.get_dayflow_streak('UTC') ->> 'current_streak')::integer,
  0,
  'logging in without an activity does not start a streak'
);
select is(
  (select count(*) from public.dayflow_streak_days),
  0::bigint,
  'logging in without an activity does not create an active day'
);
select throws_ok(
  $$insert into public.dayflow_streaks (user_id, last_processed_date)
    values ('00000000-0000-0000-0000-000000000101', current_date)$$,
  '42501',
  null,
  'clients cannot directly create streak state'
);

insert into public.dayflow_records (owner_id, store_name, record_id, data)
values (
  '00000000-0000-0000-0000-000000000101',
  'tasks',
  'task-one',
  '{"id":"task-one","status":"todo","isDemo":false}'::jsonb
);
select is(
  (
    public.record_dayflow_activity(
      'UTC',
      'task',
      'tasks',
      'task-one',
      jsonb_build_object('id', 'task-one', 'status', 'completed', 'completedAt', clock_timestamp())
    ) ->> 'current_streak'
  )::integer,
  1,
  'a completed task starts the streak'
);
select is(
  (select count(*) from public.dayflow_streak_days where status = 'active'),
  1::bigint,
  'the qualifying day is recorded once'
);
select is(
  (public.get_dayflow_streak('UTC') ->> 'freeze_count')::integer,
  3,
  'a qualifying day does not consume a freeze'
);
select is(
  (
    public.record_dayflow_activity(
      'UTC',
      'task',
      'tasks',
      'task-one',
      jsonb_build_object('id', 'task-one', 'status', 'completed', 'completedAt', clock_timestamp())
    ) ->> 'current_streak'
  )::integer,
  1,
  'repeating an activity on the same day does not increment the streak'
);
insert into public.dayflow_records (owner_id, store_name, record_id, data)
values (
  '00000000-0000-0000-0000-000000000101',
  'habits',
  'habit-one',
  '{"id":"habit-one","title":"Test habit","isDemo":false}'::jsonb
);
select is(
  (
    public.record_dayflow_activity(
      'UTC',
      'habit',
      'habitCheckins',
      'checkin-one',
      jsonb_build_object(
        'id', 'checkin-one',
        'habitId', 'habit-one',
        'date', timezone('UTC', clock_timestamp())::date,
        'completed', true
      )
    ) ->> 'current_streak'
  )::integer,
  1,
  'a second qualifying activity on the same day does not increment the streak'
);

reset role;
delete from public.dayflow_streak_days
where user_id = '00000000-0000-0000-0000-000000000101';
update public.dayflow_streaks
set current_streak = 5,
    freeze_count = 3,
    reward_progress = 9,
    last_processed_date = timezone('UTC', now())::date - 2
where user_id = '00000000-0000-0000-0000-000000000101';

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
select public.get_dayflow_streak('UTC');
select is(
  (public.get_dayflow_streak('UTC') ->> 'freeze_count')::integer,
  2,
  'one missed day automatically consumes one freeze'
);
select is(
  (public.get_dayflow_streak('UTC') ->> 'current_streak')::integer,
  5,
  'a freeze protects the existing streak count'
);
select is(
  (public.get_dayflow_streak('UTC') ->> 'reward_progress')::integer,
  0,
  'using a freeze resets progress toward the next reward'
);
select is(
  (
    select status
    from public.dayflow_streak_days
    where local_date = timezone('UTC', now())::date - 1
  ),
  'freeze',
  'the weekly ledger marks the consumed freeze'
);

reset role;
delete from public.dayflow_streak_days
where user_id = '00000000-0000-0000-0000-000000000101';
update public.dayflow_streaks
set current_streak = 8,
    freeze_count = 2,
    reward_progress = 6,
    last_processed_date = timezone('UTC', now())::date - 4
where user_id = '00000000-0000-0000-0000-000000000101';

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
select public.get_dayflow_streak('UTC');
select is(
  (public.get_dayflow_streak('UTC') ->> 'freeze_count')::integer,
  0,
  'consecutive missed days consume one freeze per date'
);
select is(
  (public.get_dayflow_streak('UTC') ->> 'current_streak')::integer,
  0,
  'a missed day after freeze inventory is exhausted resets the streak'
);
select is(
  (
    select count(*)
    from public.dayflow_streak_days
    where user_id = '00000000-0000-0000-0000-000000000101'
      and status = 'freeze'
  ),
  2::bigint,
  'two consecutive missed days are protected by two freezes'
);
select is(
  (
    select count(*)
    from public.dayflow_streak_days
    where user_id = '00000000-0000-0000-0000-000000000101'
      and status = 'missed'
  ),
  1::bigint,
  'later missed days are recorded after freezes run out'
);

reset role;
delete from public.dayflow_streak_days
where user_id = '00000000-0000-0000-0000-000000000101';
update public.dayflow_streaks
set current_streak = 13,
    freeze_count = 3,
    reward_progress = 13,
    last_processed_date = timezone('UTC', now())::date - 1
where user_id = '00000000-0000-0000-0000-000000000101';

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
insert into public.dayflow_records (owner_id, store_name, record_id, data)
values (
  '00000000-0000-0000-0000-000000000101',
  'tasks',
  'task-fourteen',
  '{"id":"task-fourteen","status":"todo","isDemo":false}'::jsonb
);
select public.record_dayflow_activity(
  'UTC',
  'task',
  'tasks',
  'task-fourteen',
  jsonb_build_object('id', 'task-fourteen', 'status', 'completed', 'completedAt', clock_timestamp())
);
select is(
  (public.get_dayflow_streak('UTC') ->> 'freeze_count')::integer,
  4,
  'fourteen consecutive active days earn one freeze'
);
select is(
  (public.get_dayflow_streak('UTC') ->> 'current_streak')::integer,
  14,
  'the fourteenth active day increments the streak exactly once'
);
select is(
  (public.get_dayflow_streak('UTC') ->> 'reward_progress')::integer,
  0,
  'earning a freeze resets reward progress'
);

reset role;
delete from public.dayflow_streak_days
where user_id = '00000000-0000-0000-0000-000000000101';
update public.dayflow_streaks
set current_streak = 13,
    freeze_count = 5,
    reward_progress = 13,
    last_processed_date = timezone('UTC', now())::date - 1
where user_id = '00000000-0000-0000-0000-000000000101';

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
insert into public.dayflow_records (owner_id, store_name, record_id, data)
values (
  '00000000-0000-0000-0000-000000000101',
  'tasks',
  'task-at-cap',
  '{"id":"task-at-cap","status":"todo","isDemo":false}'::jsonb
);
select public.record_dayflow_activity(
  'UTC',
  'task',
  'tasks',
  'task-at-cap',
  jsonb_build_object('id', 'task-at-cap', 'status', 'completed', 'completedAt', clock_timestamp())
);
select is(
  (public.get_dayflow_streak('UTC') ->> 'freeze_count')::integer,
  5,
  'earning a freeze at maximum inventory never exceeds five'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000102', true);
select is(
  (select count(*) from public.dayflow_streaks),
  0::bigint,
  'another user cannot read the owner streak'
);
select is(
  (select count(*) from public.dayflow_streak_days),
  0::bigint,
  'another user cannot read the owner activity ledger'
);
select throws_ok(
  $$update public.dayflow_streaks set freeze_count = 5
    where user_id = '00000000-0000-0000-0000-000000000101'$$,
  '42501',
  null,
  'clients cannot directly update streak state'
);

reset role;
select is(
  (
    select count(*)
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'dayflow_streaks'
  ),
  1::bigint,
  'streak state is published for cross-device Realtime updates'
);
select is(
  (
    select count(*)
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'dayflow_streak_days'
  ),
  1::bigint,
  'the weekly activity ledger is published for Realtime updates'
);

select * from finish();
rollback;
