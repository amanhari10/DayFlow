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

  insert into public.dayflow_records (owner_id, store_name, record_id, data)
  select current_user_id, records.store_name, records.record_id, records.data
  from jsonb_to_recordset(p_records) as records(
    store_name text,
    record_id text,
    data jsonb
  )
  on conflict (owner_id, store_name, record_id) do nothing;

  return true;
end;
$$;

revoke all on function public.migrate_dayflow_records(jsonb) from public, anon;
grant execute on function public.migrate_dayflow_records(jsonb) to authenticated;
