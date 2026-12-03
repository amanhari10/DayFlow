create table if not exists public.dayflow_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dayflow_push_endpoint_length check (char_length(endpoint) between 1 and 2048)
);

create index if not exists dayflow_push_subscriptions_user_idx
  on public.dayflow_push_subscriptions (user_id);

alter table public.dayflow_push_subscriptions enable row level security;

create policy "Users manage their own DayFlow push subscriptions"
  on public.dayflow_push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.dayflow_push_subscriptions to authenticated;
grant select, insert, update, delete on public.dayflow_push_subscriptions to service_role;

drop trigger if exists set_dayflow_push_subscription_updated_at on public.dayflow_push_subscriptions;
create trigger set_dayflow_push_subscription_updated_at
  before update on public.dayflow_push_subscriptions
  for each row execute function public.set_dayflow_record_updated_at();

create table if not exists public.dayflow_task_notification_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  task_id text not null,
  notification_type text not null check (notification_type in ('reminder', 'alarm', 'overdue')),
  due_at timestamptz not null,
  deadline_at timestamptz not null,
  task_title text not null,
  reminder_minutes integer,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'cancelled', 'failed', 'skipped')),
  attempts integer not null default 0,
  locked_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (owner_id, task_id, notification_type, deadline_at)
);

create index if not exists dayflow_task_notification_jobs_due_idx
  on public.dayflow_task_notification_jobs (due_at)
  where status in ('pending', 'processing');
create index if not exists dayflow_task_notification_jobs_owner_idx
  on public.dayflow_task_notification_jobs (owner_id, task_id);

alter table public.dayflow_task_notification_jobs enable row level security;
revoke all on public.dayflow_task_notification_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.dayflow_task_notification_jobs to service_role;

create table if not exists public.dayflow_task_notification_deliveries (
  job_id uuid not null references public.dayflow_task_notification_jobs (id) on delete cascade,
  subscription_id uuid not null references public.dayflow_push_subscriptions (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'delivered', 'expired')),
  attempts integer not null default 0,
  last_error text,
  delivered_at timestamptz,
  primary key (job_id, subscription_id)
);

alter table public.dayflow_task_notification_deliveries enable row level security;
revoke all on public.dayflow_task_notification_deliveries from public, anon, authenticated;
grant select, insert, update, delete on public.dayflow_task_notification_deliveries to service_role;

create or replace function public.enqueue_dayflow_task_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  task_data jsonb;
  task_owner uuid;
  task_identifier text;
  task_deadline timestamptz;
  task_mode text;
  reminder_minutes integer;
  task_title text;
begin
  if tg_op = 'DELETE' then
    if old.store_name <> 'tasks' then return old; end if;
    update public.dayflow_task_notification_jobs
      set status = 'cancelled', locked_at = null
      where owner_id = old.owner_id
        and task_id = old.record_id
        and status in ('pending', 'processing');
    return old;
  end if;

  if new.store_name <> 'tasks' then return new; end if;

  if tg_op = 'UPDATE' then
    if old.data->>'deadlineAt' is not distinct from new.data->>'deadlineAt'
      and old.data->>'title' is not distinct from new.data->>'title'
      and old.data->>'status' is not distinct from new.data->>'status'
      and old.data->>'reminderMode' is not distinct from new.data->>'reminderMode'
      and old.data->>'reminderMinutesBefore' is not distinct from new.data->>'reminderMinutesBefore' then
      return new;
    end if;
  end if;

  task_data := new.data;
  task_owner := new.owner_id;
  task_identifier := new.record_id;
  task_title := coalesce(nullif(task_data->>'title', ''), 'DayFlow task');

  update public.dayflow_task_notification_jobs
    set status = 'cancelled', locked_at = null
    where owner_id = task_owner
      and task_id = task_identifier
      and status in ('pending', 'processing');

  if task_data->>'isDemo' = 'true' then
    return new;
  end if;

  if coalesce(task_data->>'status', '') = 'completed'
    or coalesce(task_data->>'deadlineAt', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:' then
    return new;
  end if;

  task_deadline := (task_data->>'deadlineAt')::timestamptz;
  task_mode := coalesce(
    nullif(task_data->>'reminderMode', ''),
    case when task_data->>'reminder' = 'true' then 'reminder' else 'none' end
  );
  reminder_minutes := case
    when task_data->>'reminderMinutesBefore' ~ '^(5|15|30|60)$'
      then (task_data->>'reminderMinutesBefore')::integer
    else 15
  end;

  if task_mode in ('reminder', 'both')
    and task_deadline - make_interval(mins => reminder_minutes) > clock_timestamp() then
    insert into public.dayflow_task_notification_jobs
      (owner_id, task_id, notification_type, due_at, deadline_at, task_title, reminder_minutes)
    values (
      task_owner,
      task_identifier,
      'reminder',
      task_deadline - make_interval(mins => reminder_minutes),
      task_deadline,
      task_title,
      reminder_minutes
    )
    on conflict (owner_id, task_id, notification_type, deadline_at)
    do update set
      status = 'pending',
      due_at = excluded.due_at,
      task_title = excluded.task_title,
      reminder_minutes = excluded.reminder_minutes,
      attempts = 0,
      locked_at = null,
      last_error = null
    where public.dayflow_task_notification_jobs.status = 'cancelled';
  end if;

  if task_mode in ('alarm', 'both') and task_deadline > clock_timestamp() then
    insert into public.dayflow_task_notification_jobs
      (owner_id, task_id, notification_type, due_at, deadline_at, task_title, reminder_minutes)
    values (task_owner, task_identifier, 'alarm', task_deadline, task_deadline, task_title, null)
    on conflict (owner_id, task_id, notification_type, deadline_at)
    do update set
      status = 'pending',
      due_at = excluded.due_at,
      task_title = excluded.task_title,
      reminder_minutes = excluded.reminder_minutes,
      attempts = 0,
      locked_at = null,
      last_error = null
    where public.dayflow_task_notification_jobs.status = 'cancelled';
  end if;

  if task_deadline <= clock_timestamp() then
    insert into public.dayflow_task_notification_jobs
      (owner_id, task_id, notification_type, due_at, deadline_at, task_title, reminder_minutes)
    values (task_owner, task_identifier, 'overdue', clock_timestamp(), task_deadline, task_title, null)
    on conflict (owner_id, task_id, notification_type, deadline_at)
    do update set
      status = 'pending',
      due_at = excluded.due_at,
      task_title = excluded.task_title,
      reminder_minutes = excluded.reminder_minutes,
      attempts = 0,
      locked_at = null,
      last_error = null
    where public.dayflow_task_notification_jobs.status = 'cancelled';
  else
    insert into public.dayflow_task_notification_jobs
      (owner_id, task_id, notification_type, due_at, deadline_at, task_title, reminder_minutes)
    values (task_owner, task_identifier, 'overdue', task_deadline, task_deadline, task_title, null)
    on conflict (owner_id, task_id, notification_type, deadline_at)
    do update set
      status = 'pending',
      due_at = excluded.due_at,
      task_title = excluded.task_title,
      reminder_minutes = excluded.reminder_minutes,
      attempts = 0,
      locked_at = null,
      last_error = null
    where public.dayflow_task_notification_jobs.status = 'cancelled';
  end if;

  return new;
end;
$$;

drop trigger if exists enqueue_dayflow_task_notifications on public.dayflow_records;
create trigger enqueue_dayflow_task_notifications
  after insert or update or delete on public.dayflow_records
  for each row execute function public.enqueue_dayflow_task_notifications();

revoke all on function public.enqueue_dayflow_task_notifications() from public, anon, authenticated;

create or replace function public.claim_dayflow_task_notification_jobs(p_limit integer default 100)
returns table (
  id uuid,
  owner_id uuid,
  task_id text,
  notification_type text,
  due_at timestamptz,
  deadline_at timestamptz,
  task_title text,
  reminder_minutes integer,
  attempts integer
)
language sql
security definer
set search_path = ''
as $$
  with ready_jobs as (
    select jobs.id
    from public.dayflow_task_notification_jobs as jobs
    where (
      jobs.status = 'pending'
      or (jobs.status = 'processing' and jobs.locked_at < now() - interval '5 minutes')
    )
      and jobs.due_at <= now()
    order by jobs.due_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 100), 200))
  )
  update public.dayflow_task_notification_jobs as jobs
    set status = 'processing', locked_at = now(), attempts = jobs.attempts + 1
    from ready_jobs
    where jobs.id = ready_jobs.id
  returning jobs.id, jobs.owner_id, jobs.task_id, jobs.notification_type,
    jobs.due_at, jobs.deadline_at, jobs.task_title, jobs.reminder_minutes, jobs.attempts;
$$;

revoke all on function public.claim_dayflow_task_notification_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_dayflow_task_notification_jobs(integer) to service_role;
