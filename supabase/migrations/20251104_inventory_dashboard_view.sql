-- View + RPC for consolidated dashboard data
create or replace view public.v_inventory_product_with_stock as
select
  p.product_id,
  p.product_name,
  p.default_code,
  p.barcode,
  p.category_id,
  p.category_name,
  p.uom_id,
  p.uom_name,
  coalesce(s.qty_on_hand, 0)::numeric as system_qty
from public.inventory_products p
left join public.inventory_snapshot s
  on s.product_id = p.product_id
 and s.location_id = 8
where coalesce(p.active, true) is true;

create or replace function public.inventory_dashboard(p_count_id uuid)
returns table (
  product_id int,
  product_name text,
  default_code text,
  barcode text,
  category_id int,
  category_name text,
  uom_id int,
  uom_name text,
  system_qty numeric,
  counted_qty numeric,
  diff_qty numeric
)
language sql
stable
as $$
  select
    v.product_id, v.product_name, v.default_code, v.barcode,
    v.category_id, v.category_name, v.uom_id, v.uom_name,
    v.system_qty,
    l.counted_qty,
    case when l.counted_qty is null then null else (l.counted_qty - v.system_qty) end as diff_qty
  from public.v_inventory_product_with_stock v
  left join public.inventory_count_lines l
    on l.count_id = p_count_id and l.product_id = v.product_id
  order by v.category_name nulls last, v.product_name;
$$;

