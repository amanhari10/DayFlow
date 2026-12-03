begin;

create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '00000000-0000-0000-0000-000000000201', 'authenticated', 'authenticated',
    'reminder-owner@example.test', 'not-used', now(), '{}'::jsonb,
    '{"full_name":"Reminder Owner"}'::jsonb, now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000202', 'authenticated', 'authenticated',
    'reminder-other@example.test', 'not-used', now(), '{}'::jsonb,
    '{"full_name":"Other User"}'::jsonb, now(), now()
  );

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000201', true);
insert into public.dayflow_push_subscriptions (user_id, endpoint, p256dh, auth)
values (
  '00000000-0000-0000-0000-000000000201',
  'https://push.example.test/device-owner',
  'public-key',
  'auth-secret'
);
select is(
  (select count(*) from public.dayflow_push_subscriptions),
  1::bigint,
  'a user can register their own push device'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000202', true);
select is(
  (select count(*) from public.dayflow_push_subscriptions),
  0::bigint,
  'another user cannot read a push subscription'
);
select throws_ok(
  $$insert into public.dayflow_push_subscriptions (user_id, endpoint, p256dh, auth)
    values (
      '00000000-0000-0000-0000-000000000201',
      'https://push.example.test/forged',
      'public-key',
      'auth-secret'
    )$$,
  '42501',
  null,
  'another user cannot register a device for the owner'
);

reset role;
insert into public.dayflow_records (owner_id, store_name, record_id, data)
values (
  '00000000-0000-0000-0000-000000000201',
  'tasks',
  'reminder-task',
  jsonb_build_object(
    'id', 'reminder-task',
    'title', 'Prepare presentation',
    'status', 'todo',
    'priority', 'low',
    'dueTimezone', 'UTC',
    'deadlineAt', to_char((clock_timestamp() + interval '2 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'reminderMode', 'both',
    'reminderMinutesBefore', 30
  )
);
select is(
  (
    select count(*) from public.dayflow_task_notification_jobs
    where task_id = 'reminder-task' and status = 'pending'
  ),
  3::bigint,
  'a task queues a reminder, alarm, and overdue accountability job'
);

update public.dayflow_records
set data = data
where owner_id = '00000000-0000-0000-0000-000000000201'
  and store_name = 'tasks'
  and record_id = 'reminder-task';
select is(
  (
    select count(*) from public.dayflow_task_notification_jobs
    where task_id = 'reminder-task'
  ),
  3::bigint,
  'writing an unchanged task does not duplicate scheduled jobs'
);

update public.dayflow_records
set data = jsonb_set(
  data,
  '{deadlineAt}',
  to_jsonb(to_char((clock_timestamp() + interval '3 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
)
where owner_id = '00000000-0000-0000-0000-000000000201'
  and store_name = 'tasks'
  and record_id = 'reminder-task';
select is(
  (
    select count(*) from public.dayflow_task_notification_jobs
    where task_id = 'reminder-task' and status = 'cancelled'
  ),
  3::bigint,
  'changing a deadline cancels the old scheduled jobs'
);
select is(
  (
    select count(*) from public.dayflow_task_notification_jobs
    where task_id = 'reminder-task' and status = 'pending'
  ),
  3::bigint,
  'changing a deadline schedules jobs for the new deadline'
);

update public.dayflow_records
set data = jsonb_set(data, '{status}', '"completed"'::jsonb)
where owner_id = '00000000-0000-0000-0000-000000000201'
  and store_name = 'tasks'
  and record_id = 'reminder-task';
select is(
  (
    select count(*) from public.dayflow_task_notification_jobs
    where task_id = 'reminder-task' and status in ('pending', 'processing')
  ),
  0::bigint,
  'completing a task cancels all future notifications'
);

insert into public.dayflow_records (owner_id, store_name, record_id, data)
values (
  '00000000-0000-0000-0000-000000000201',
  'tasks',
  'demo-reminder-task',
  jsonb_build_object(
    'id', 'demo-reminder-task',
    'title', 'Sample task',
    'status', 'todo',
    'dueTimezone', 'UTC',
    'deadlineAt', to_char((clock_timestamp() + interval '2 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'reminderMode', 'both',
    'isDemo', true
  )
);
select is(
  (
    select count(*) from public.dayflow_task_notification_jobs
    where task_id = 'demo-reminder-task'
  ),
  0::bigint,
  'sample demo tasks never queue push notifications'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000201', true);
select throws_ok(
  $$select * from public.dayflow_task_notification_jobs$$,
  '42501',
  null,
  'authenticated clients cannot access the internal job queue'
);

select * from finish();
rollback;
