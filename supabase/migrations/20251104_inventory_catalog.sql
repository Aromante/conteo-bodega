-- Catalog of products for inventory counting (includes zero-qty items)
create table if not exists public.inventory_products (
  product_id int primary key,
  product_name text not null,
  default_code text,
  barcode text,
  category_id int,
  category_name text,
  uom_id int,
  uom_name text,
  active boolean not null default true,
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.inventory_products enable row level security;
do $$ begin
  perform 1 from pg_policies where schemaname='public' and tablename='inventory_products' and policyname='inv_products_read_all';
  if not found then
    create policy inv_products_read_all on public.inventory_products for select using (true);
  end if;
  perform 1 from pg_policies where schemaname='public' and tablename='inventory_products' and policyname='inv_products_rw_all';
  if not found then
    create policy inv_products_rw_all on public.inventory_products for all using (true) with check (true);
  end if;
end $$;

