create or replace function public.set_dayflow_record_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = clock_timestamp();
  return new;
end;
$$;

drop trigger if exists set_dayflow_record_updated_at on public.dayflow_records;
create trigger set_dayflow_record_updated_at
  before update on public.dayflow_records
  for each row execute procedure public.set_dayflow_record_updated_at();

revoke all on function public.set_dayflow_record_updated_at() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'dayflow_records'
  ) then
    alter publication supabase_realtime add table public.dayflow_records;
  end if;
end;
$$;
