begin;

create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '00000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated',
    'dayflow-owner@example.test', 'not-used', now(), '{}'::jsonb,
    '{"full_name":"Owner"}'::jsonb, now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated',
    'dayflow-other@example.test', 'not-used', now(), '{}'::jsonb,
    '{"full_name":"Other"}'::jsonb, now(), now()
  );

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
insert into public.dayflow_records (owner_id, store_name, record_id, data)
values (
  '00000000-0000-0000-0000-000000000001',
  'tasks',
  'private-task',
  '{"title":"owner only"}'::jsonb
);
select is(
  (select count(*) from public.dayflow_records where store_name = 'tasks'),
  1::bigint,
  'the owner can read their record'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select is(
  (select count(*) from public.dayflow_records where store_name = 'tasks'),
  0::bigint,
  'another user cannot read the owner record'
);
select is(
  (with changed as (
    update public.dayflow_records set data = '{"title":"changed"}'::jsonb
    where owner_id = '00000000-0000-0000-0000-000000000001'
    returning 1
  ) select count(*) from changed),
  0::bigint,
  'another user cannot update the owner record'
);
select throws_ok(
  $$insert into public.dayflow_records (owner_id, store_name, record_id, data)
    values ('00000000-0000-0000-0000-000000000001', 'tasks', 'forged', '{}'::jsonb)$$,
  '42501',
  null,
  'another user cannot create a record for the owner'
);
select is(
  (select count(*) from public.dayflow_profiles where id = '00000000-0000-0000-0000-000000000001'),
  0::bigint,
  'another user cannot read the owner profile'
);
select ok(
  public.migrate_dayflow_records(
    '[{"store_name":"tasks","record_id":"retry-task","data":{"title":"original"}}]'::jsonb
  ),
  'the migration RPC accepts records for the signed-in user'
);
select is(
  (
    select owner_id::text
    from public.dayflow_records
    where store_name = 'tasks' and record_id = 'retry-task'
  ),
  '00000000-0000-0000-0000-000000000002',
  'the migration RPC assigns records to the authenticated user'
);
select ok(
  public.migrate_dayflow_records(
    '[{"store_name":"tasks","record_id":"retry-task","data":{"title":"replacement"}},{"store_name":"tasks","record_id":"new-task","data":{"title":"new"}}]'::jsonb
  ),
  'retrying the migration RPC succeeds when records already exist'
);
select is(
  (
    select data ->> 'title'
    from public.dayflow_records
    where store_name = 'tasks' and record_id = 'retry-task'
  ),
  'original',
  'retrying does not overwrite existing remote data'
);
select is(
  (
    select count(*)
    from public.dayflow_records
    where owner_id = '00000000-0000-0000-0000-000000000002'
  ),
  2::bigint,
  'the retry inserts new records without duplicating existing records'
);

select * from finish();
rollback;
