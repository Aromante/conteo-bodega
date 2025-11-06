conteo-inventario (Cloudflare Worker)
===================================

Rutas: ver `../API.md`.

Variables (vars)
- `SUPABASE_URL` (var), `SUPABASE_SERVICE_ROLE` (secret)
- `CORS_ORIGIN` (var) — dominio(s) del Shell/Pages.
- Odoo JSON-RPC:
  - `ODOO_URL`, `ODOO_DB`, `ODOO_UID`, `ODOO_API_KEY` (secrets)
  - `ODOO_LOCATION_ID=8` (var)  — WH/Existencias

Desarrollo local
```bash
cd conteo-bodega/worker
npm i
npx wrangler dev
```

Producción
```bash
npx wrangler login
npx wrangler secret put SUPABASE_SERVICE_ROLE --env=production
npx wrangler secret put ODOO_API_KEY --env=production
npx wrangler secret put ODOO_UID --env=production
wrangler publish --env=production --name conteo-inventario
```

Cron (snapshot cada hora)
```toml
[triggers]
crons = ["0 * * * *"]
```

Notas Odoo v18 (stock.quant)
- Estrategia v1: por cada línea con diferencia, localizar `stock.quant` (product_id, location_id=8), set `inventory_quantity` y accionar `action_apply_inventory`.
- Título del ajuste: pasar `apply_title` en contexto o como referencia; si no aplica directo, guardar en logs y considerar nota en moves.
