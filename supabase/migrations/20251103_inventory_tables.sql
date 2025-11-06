-- Inventory dashboard schema (v1)
-- inventory_settings: global settings including supervisor password (hashed)
create table if not exists public.inventory_settings (
  id uuid primary key default gen_random_uuid(),
  supervisor_pass_hash text,
  refresh_cron_enabled boolean not null default true,
  refresh_interval_minutes int not null default 60,
  created_at timestamptz not null default now()
);

-- Snapshot of stock quantities by product/location
create table if not exists public.inventory_snapshot (
  product_id int not null,
  product_name text not null,
  default_code text,
  barcode text,
  category_id int,
  category_name text,
  uom_id int,
  uom_name text,
  location_id int not null,
  qty_on_hand numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (product_id, location_id)
);

-- Count headers
create table if not exists public.inventory_counts (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'in_progress' check (status in ('in_progress','capture_done','applied')),
  location_id int not null,
  location_name text,
  category_filter jsonb,
  note text,
  apply_title text,
  created_by text,
  approved_by text,
  applied_by text,
  odoo_context jsonb,
  odoo_result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Count lines
create table if not exists public.inventory_count_lines (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references public.inventory_counts(id) on delete cascade,
  product_id int not null,
  product_name text not null,
  default_code text,
  barcode text,
  category_id int,
  category_name text,
  uom_id int,
  uom_name text,
  system_qty numeric not null default 0,
  counted_qty numeric not null default 0,
  diff_qty numeric generated always as (counted_qty - system_qty) stored,
  unique (count_id, product_id)
);

-- Logs for auditing actions/events
create table if not exists public.inventory_count_logs (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references public.inventory_counts(id) on delete cascade,
  kind text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);

-- Helpful views (optional)
create or replace view public.v_inventory_count_summary as
select c.id, c.status, c.location_id, c.location_name, c.created_at, c.updated_at,
       sum(greatest(abs(l.diff_qty),0)) as total_abs_diff,
       count(*) as lines
from public.inventory_counts c
left join public.inventory_count_lines l on l.count_id = c.id
group by c.id;

-- RLS policies (initially permissive for dev; tighten in prod)
alter table public.inventory_settings enable row level security;
alter table public.inventory_snapshot enable row level security;
alter table public.inventory_counts enable row level security;
alter table public.inventory_count_lines enable row level security;
alter table public.inventory_count_logs enable row level security;

do $$ begin
  perform 1 from pg_policies where schemaname='public' and tablename='inventory_snapshot' and policyname='snapshot_read_all';
  if not found then
    create policy snapshot_read_all on public.inventory_snapshot for select using (true);
  end if;
  perform 1 from pg_policies where schemaname='public' and tablename='inventory_counts' and policyname='counts_rw_all';
  if not found then
    create policy counts_rw_all on public.inventory_counts for all using (true) with check (true);
  end if;
  perform 1 from pg_policies where schemaname='public' and tablename='inventory_count_lines' and policyname='count_lines_rw_all';
  if not found then
    create policy count_lines_rw_all on public.inventory_count_lines for all using (true) with check (true);
  end if;
  perform 1 from pg_policies where schemaname='public' and tablename='inventory_count_logs' and policyname='count_logs_read_all';
  if not found then
    create policy count_logs_read_all on public.inventory_count_logs for select using (true);
  end if;
  perform 1 from pg_policies where schemaname='public' and tablename='inventory_settings' and policyname='settings_rw_all';
  if not found then
    create policy settings_rw_all on public.inventory_settings for all using (true) with check (true);
  end if;
end $$;

