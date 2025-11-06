// conteo-inventario — routes defined in API.md
export default {
  async fetch(request: Request, env: any, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }))
    try {
      if (!allowCors(request, env)) return cors(json({ error: 'forbidden' }, 403))

      if (url.pathname === '/api/inventory/products' && request.method === 'GET') {
        return cors(await listProducts(url, env))
      }
      if (url.pathname === '/api/inventory/catalog' && request.method === 'GET') {
        return cors(await listCatalog(url, env))
      }
      if (url.pathname === '/api/inventory/catalog/refresh' && request.method === 'POST') {
        return cors(await refreshCatalog(env))
      }
      if (url.pathname === '/api/inventory/counts' && request.method === 'GET') {
        return cors(await listCounts(url, env))
      }
      if (url.pathname === '/api/inventory/counts' && request.method === 'POST') {
        return cors(await createCount(request, env, url))
      }
      const m = url.pathname.match(/^\/api\/inventory\/counts\/([^\/]+)(?:\/(.*))?$/)
      if (m) {
        const id = m[1]
        const tail = m[2] || ''
        if (!tail && request.method === 'GET') return cors(await getCount(id, env))
        if (tail === 'dashboard' && request.method === 'GET') return cors(await getCountDashboard(id, env))
        if (tail === 'lines' && request.method === 'PATCH') return cors(await patchLines(id, request, env))
        if (tail === 'submit' && request.method === 'POST') return cors(await submitCount(id, request, env))
        if (tail === 'apply' && request.method === 'POST') return cors(await applyCount(id, request, env))
      }
      if (url.pathname === '/api/inventory/snapshot/refresh' && request.method === 'POST') {
        return cors(await refreshSnapshot(request, env))
      }
  return cors(json({ error: 'not_found' }, 404))
    } catch (e: any) {
      return cors(json({ error: String(e?.message || e) }, 500))
    }
  },
  async scheduled(_event: ScheduledEvent, env: any, _ctx: ExecutionContext) {
    await doRefreshSnapshot(env)
    await doRefreshCatalog(env)
  }
} as any

function cors(res: Response): Response {
  res.headers.set('Access-Control-Allow-Origin', '*')
  res.headers.set('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS')
  res.headers.set('Access-Control-Allow-Headers', 'content-type,x-supervisor-pass,authorization')
  return res
}
function allowCors(req: Request, env: any) {
  const allow = (env.CORS_ORIGIN || '*').toString()
  if (allow === '*') return true
  const origin = req.headers.get('origin') || ''
  const list = allow.split(',').map((s: string) => s.trim()).filter(Boolean)
  if (!origin) return false
  return list.includes(origin)
}
function json(data: any, status = 200) { return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }) }

// Supabase helpers (Service Role)
function sbHeaders(env: any) {
  return {
    'content-type': 'application/json',
    apikey: env.SUPABASE_SERVICE_ROLE,
    authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE}`,
    prefer: 'return=representation'
  }
}
async function sbGet(env: any, path: string, params?: Record<string,string>) {
  const url = new URL(env.SUPABASE_URL + '/rest/v1/' + path)
  if (params) for (const [k,v] of Object.entries(params)) url.searchParams.set(k, v)
  const r = await fetch(url.toString(), { headers: sbHeaders(env) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}
async function sbInsert(env: any, table: string, rows: any[]) {
  const r = await fetch(env.SUPABASE_URL + '/rest/v1/' + table, { method: 'POST', headers: sbHeaders(env), body: JSON.stringify(rows) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}
async function sbRpc(env: any, fn: string, body: any) {
  const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: sbHeaders(env), body: JSON.stringify(body || {}) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}
async function sbUpsert(env: any, table: string, rows: any[]) {
  const h = sbHeaders(env) as any
  h['Prefer'] = 'resolution=merge-duplicates'
  const r = await fetch(env.SUPABASE_URL + '/rest/v1/' + table, { method: 'POST', headers: h, body: JSON.stringify(rows) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}
async function sbUpdate(env: any, table: string, filter: string, patch: any) {
  const url = env.SUPABASE_URL + '/rest/v1/' + table + '?' + filter
  const r = await fetch(url, { method: 'PATCH', headers: sbHeaders(env), body: JSON.stringify(patch) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

// Products from snapshot with filters
async function listCounts(url: URL, env: any): Promise<Response> {
  const limit = Math.max(0, Math.min(500, Number(url.searchParams.get('limit') || 100)))
  const offset = Math.max(0, Number(url.searchParams.get('offset') || 0))
  const params: Record<string, string> = { order: 'created_at.desc' }
  if (limit) params['limit'] = String(limit)
  if (offset) params['offset'] = String(offset)
  const rows = await sbGet(env, 'v_inventory_count_summary', params)
  return json({ items: rows, total: Array.isArray(rows) ? rows.length : 0 })
}

// Products from snapshot with filters
async function listProducts(url: URL, env: any): Promise<Response> {
  const q = (url.searchParams.get('q') || '').trim()
  const catCsv = (url.searchParams.get('category_ids') || '').trim()
  const params: Record<string,string> = {}
  if (q) {
    const like = '%' + q + '%'
    params['or'] = `(product_name.ilike.${like},default_code.ilike.${like},barcode.ilike.${like})`
  }
  if (catCsv) params['category_id'] = `in.(${catCsv})`
  const rows = await sbGet(env, 'inventory_snapshot', Object.keys(params).length ? params : undefined)
  return json({ items: rows, total: rows.length })
}

// Counts lifecycle
async function createCount(req: Request, env: any, url?: URL): Promise<Response> {
  const body = await req.json().catch(() => ({}))
  const location_id = Number(body.location_id || 8)
  const note = body.note || null
  await ensureFreshData(env)
  const [row] = await sbInsert(env, 'inventory_counts', [{ location_id, location_name: 'WH/Existencias', note }])
  const preload = (body.preload === true) || (url?.searchParams.get('preload') === 'true')
  if (preload) {
    // Precrear líneas por catálogo activo con system_qty desde snapshot
    const products = await sbGet(env, 'inventory_products', { active: 'is.true' })
    const ids = products.map((p: any) => Number(p.product_id)).filter(Boolean)
    let snapMap = new Map<number, number>()
    if (ids.length) {
      const inList = ids.join(',')
      const snaps = await sbGet(env, 'inventory_snapshot', { product_id: `in.(${inList})`, location_id: 'eq.8' })
      snapMap = new Map(snaps.map((s: any) => [Number(s.product_id), Number(s.qty_on_hand || 0)]))
    }
    const upserts = products.map((p: any) => ({
      count_id: row.id,
      product_id: Number(p.product_id),
      product_name: p.product_name,
      default_code: p.default_code,
      barcode: p.barcode,
      category_id: p.category_id,
      category_name: p.category_name,
      uom_id: p.uom_id,
      uom_name: p.uom_name,
      system_qty: snapMap.get(Number(p.product_id)) ?? 0,
      counted_qty: null
    }))
    if (upserts.length) await sbUpsert(env, 'inventory_count_lines', upserts)
  }
  return json({ id: row.id, status: row.status, created_at: row.created_at })
}

async function getCount(id: string, env: any): Promise<Response> {
  const [hdr] = await sbGet(env, 'inventory_counts', { id: `eq.${id}` })
  if (!hdr) return json({ error: 'not_found' }, 404)
  const lines = await sbGet(env, 'inventory_count_lines', { count_id: `eq.${id}`, order: 'product_name.asc' })
  return json({ ...hdr, lines })
}

async function getCountDashboard(id: string, env: any): Promise<Response> {
  const rows = await sbRpc(env, 'inventory_dashboard', { p_count_id: id })
  return json({ items: rows, total: Array.isArray(rows) ? rows.length : 0 })
}

async function patchLines(id: string, req: Request, env: any): Promise<Response> {
  const body = await req.json().catch(() => ({}))
  const lines = Array.isArray(body.lines) ? body.lines : []
  if (!lines.length) return json({ updated: 0 })
  // fetch snapshot for provided products
  const ids = lines.map((l: any) => Number(l.product_id)).filter(Boolean)
  const inList = ids.map(x => encodeURIComponent(x)).join(',')
  const snaps = await sbGet(env, 'inventory_snapshot', { product_id: `in.(${inList})`, location_id: 'eq.8' })
  const snapMap = new Map(snaps.map((s: any) => [s.product_id, s]))
  const upserts = ids.map(pid => {
    const s = snapMap.get(pid) || { product_id: pid, product_name: '', default_code: null, barcode: null, category_id: null, category_name: null, uom_id: null, uom_name: null, qty_on_hand: 0 }
    const counted_qty = Number(lines.find((l: any) => Number(l.product_id) === pid)?.counted_qty || 0)
    return {
      count_id: id,
      product_id: pid,
      product_name: s.product_name,
      default_code: s.default_code,
      barcode: s.barcode,
      category_id: s.category_id,
      category_name: s.category_name,
      uom_id: s.uom_id,
      uom_name: s.uom_name,
      system_qty: Number(s.qty_on_hand || 0),
      counted_qty
    }
  })
  await sbUpsert(env, 'inventory_count_lines', upserts)
  return json({ updated: upserts.length })
}

async function submitCount(id: string, req: Request, env: any): Promise<Response> {
  const body = await req.json().catch(() => ({}))
  await sbUpdate(env, 'inventory_counts', `id=eq.${id}`, { status: 'capture_done', note: body?.note ?? null })
  await sbInsert(env, 'inventory_count_logs', [{ count_id: id, kind: 'submit', detail: body || null }])
  return json({ ok: true, status: 'capture_done' })
}

async function applyCount(id: string, req: Request, env: any): Promise<Response> {
  const pass = req.headers.get('x-supervisor-pass') || ''
  // Very simple pass check for MVP: allow if settings.supervisor_pass_hash is null or matches sha256
  const [settings] = await sbGet(env, 'inventory_settings', { })
  if (settings && settings.supervisor_pass_hash && !await verifySha256(settings.supervisor_pass_hash, pass)) {
    return json({ error: 'invalid_pass' }, 403)
  }
  const [hdr] = await sbGet(env, 'inventory_counts', { id: `eq.${id}` })
  if (!hdr) return json({ error: 'not_found' }, 404)
  if (hdr.status === 'applied') return json({ error: 'already_applied' }, 409)
  await ensureFreshData(env)
  const lines = await sbGet(env, 'inventory_count_lines', { count_id: `eq.${id}` })
  // Solo ajustar productos con cantidad contada explícita (no null/undefined)
  const diffs = lines.filter((l: any) => l.counted_qty !== null && l.counted_qty !== undefined && String(l.counted_qty) !== '' && Number(l.counted_qty) !== Number(l.system_qty))

  // Drift-check opcional
  const tol = Number(env.APPLY_DRIFT_TOLERANCE || 0)
  const requireNoDrift = String(env.APPLY_REQUIRE_NO_DRIFT || '0') === '1'
  let driftIssues: any[] = []
  if (diffs.length) {
    const ids = diffs.map((l: any) => Number(l.product_id)).filter(Boolean)
    const inList = ids.join(',')
    const snaps = await sbGet(env, 'inventory_snapshot', { product_id: `in.(${inList})`, location_id: 'eq.8' })
    const curMap = new Map(snaps.map((s: any) => [Number(s.product_id), Number(s.qty_on_hand || 0)]))
    for (const l of diffs) {
      const current = curMap.get(Number(l.product_id)) ?? Number(l.system_qty)
      const drift = Number(current) - Number(l.system_qty)
      if (Math.abs(drift) > tol) driftIssues.push({ product_id: l.product_id, system_saved: l.system_qty, current, drift })
    }
  }
  if (driftIssues.length) {
    await sbInsert(env, 'inventory_count_logs', [{ count_id: id, kind: 'apply_drift', detail: { tol, issues: driftIssues } }])
    if (requireNoDrift) return json({ error: 'drift_detected', tol, issues: driftIssues }, 409)
  }
  let applied = 0
  const odooRes: any[] = []
  for (const l of diffs) {
    try {
      const ok = await odooApply(env, Number(l.product_id), 8, Number(l.counted_qty), hdr.apply_title || null)
      if (ok) applied++
      odooRes.push({ product_id: l.product_id, ok })
    } catch (e: any) {
      odooRes.push({ product_id: l.product_id, ok: false, error: String(e?.message || e) })
    }
  }
  await sbUpdate(env, 'inventory_counts', `id=eq.${id}`, { status: 'applied', odoo_result: { applied, total: diffs.length, details: odooRes, drift_issues: driftIssues } })
  await sbInsert(env, 'inventory_count_logs', [{ count_id: id, kind: 'apply', detail: { applied } }])
  return json({ ok: true, status: 'applied', odoo: { applied_lines: applied } })
}

async function refreshSnapshot(_req: Request, env: any): Promise<Response> { const n = await doRefreshSnapshot(env); return json({ ok: true, refreshed: n }) }
async function refreshCatalog(env: any): Promise<Response> { const n = await doRefreshCatalog(env); return json({ ok: true, refreshed: n }) }

// Odoo helpers
async function odooRpc(env: any, model: string, method: string, args: any[] = [], kwargs: any = {}) {
  const url = env.ODOO_URL
  const db = env.ODOO_DB
  const uid = Number(env.ODOO_UID)
  const password = env.ODOO_API_KEY
  const payload = {
    jsonrpc: '2.0', method: 'call', id: Date.now(), params: {
      service: 'object', method: 'execute_kw', args: [db, uid, password, model, method, args, kwargs]
    }
  }
  // Allow ODOO_URL to be provided with or without trailing /jsonrpc
  const endpoint = String(url).endsWith('/jsonrpc') ? String(url) : String(url).replace(/\/+$/,'') + '/jsonrpc'
  const r = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  const j = await r.json().catch(() => ({}))
  if (j?.error) throw new Error(j.error?.data?.message || j.error?.message || 'odoo_error')
  return j?.result
}

async function doRefreshSnapshot(env: any): Promise<number> {
  const locationId = Number(env.ODOO_LOCATION_ID || 8)
  const batch = 500
  let offset = 0
  const prodToQty = new Map<number, number>()
  while (true) {
    const ids = await odooRpc(env, 'stock.quant', 'search', [[['location_id', '=', locationId]] , offset, batch, 'id'])
    if (!ids || !ids.length) break
    const recs = await odooRpc(env, 'stock.quant', 'read', [ids, ['product_id', 'quantity']])
    for (const q of (recs || [])) {
      const pid = Array.isArray(q.product_id) ? Number(q.product_id[0]) : Number(q.product_id)
      const qty = Number(q.quantity || 0)
      prodToQty.set(pid, (prodToQty.get(pid) || 0) + qty)
    }
    offset += batch
  }
  const productIds = Array.from(prodToQty.keys())
  let meta: any[] = []
  for (let i = 0; i < productIds.length; i += 400) {
    const slice = productIds.slice(i, i + 400)
    const recs = await odooRpc(env, 'product.product', 'read', [slice, ['name', 'default_code', 'barcode', 'uom_id', 'categ_id']])
    meta = meta.concat(recs || [])
  }
  const metaMap = new Map<number, any>(meta.map((m: any) => [Number(m.id), m]))
  // Optional category filter via env var INCLUDE_CATEGORY_IDS (csv of ints)
  let includeSet: Set<number> | null = null
  if (env.INCLUDE_CATEGORY_IDS) {
    includeSet = new Set(String(env.INCLUDE_CATEGORY_IDS).split(',').map((s: string) => Number(s.trim())).filter((n: number) => Number.isFinite(n)))
  }
  const upserts = productIds.map(pid => {
    const m = metaMap.get(pid) || {}
    return {
      product_id: pid,
      product_name: m.name || '',
      default_code: m.default_code || null,
      barcode: m.barcode || null,
      category_id: m.categ_id ? Number(m.categ_id[0]) : null,
      category_name: m.categ_id ? String(m.categ_id[1]) : null,
      uom_id: m.uom_id ? Number(m.uom_id[0]) : null,
      uom_name: m.uom_id ? String(m.uom_id[1]) : null,
      location_id: locationId,
      qty_on_hand: prodToQty.get(pid) || 0,
      updated_at: new Date().toISOString()
    }
  }).filter(rec => {
    if (!includeSet || rec.category_id == null) return true
    return includeSet.has(Number(rec.category_id))
  })
  if (upserts.length) await sbUpsert(env, 'inventory_snapshot', upserts)
  return upserts.length
}

// Build catalog from Odoo product.product, filtering by INCLUDE_CATEGORY_IDS
async function doRefreshCatalog(env: any): Promise<number> {
  const includeCsv = (env.INCLUDE_CATEGORY_IDS || '').toString()
  const include = includeCsv.split(',').map((s: string) => Number(s.trim())).filter((n: number) => Number.isFinite(n))
  if (!include.length) return 0
  const domain = [[ 'categ_id', 'in', include ], ['active', '=', true]]
  const batch = 400
  let offset = 0
  let total = 0
  while (true) {
    const ids = await odooRpc(env, 'product.product', 'search', [domain, offset, batch, 'id'])
    if (!ids || !ids.length) break
    const recs = await odooRpc(env, 'product.product', 'read', [ids, ['name', 'default_code', 'barcode', 'uom_id', 'categ_id', 'active']])
    const rows = (recs || []).map((m: any) => ({
      product_id: Number(m.id),
      product_name: m.name || '',
      default_code: m.default_code || null,
      barcode: m.barcode || null,
      category_id: m.categ_id ? Number(m.categ_id[0]) : null,
      category_name: m.categ_id ? String(m.categ_id[1]) : null,
      uom_id: m.uom_id ? Number(m.uom_id[0]) : null,
      uom_name: m.uom_id ? String(m.uom_id[1]) : null,
      active: Boolean(m.active !== false),
      last_seen_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }))
    if (rows.length) await sbUpsert(env, 'inventory_products', rows)
    total += rows.length
    offset += batch
  }
  return total
}

async function listCatalog(url: URL, env: any): Promise<Response> {
  const q = (url.searchParams.get('q') || '').trim()
  const catCsv = (url.searchParams.get('category_ids') || '').trim()
  const params: Record<string,string> = { active: 'is.true' }
  if (q) {
    const like = '%' + q + '%'
    params['or'] = `(product_name.ilike.${like},default_code.ilike.${like},barcode.ilike.${like})`
  }
  if (catCsv) params['category_id'] = `in.(${catCsv})`
  const rows = await sbGet(env, 'inventory_products', params)
  return json({ items: rows, total: rows.length })
}

// Freshness helpers
async function ensureFreshData(env: any) {
  const maxAgeMin = Number(env.REFRESH_MAX_AGE_MIN || 15)
  const since = Date.now() - maxAgeMin * 60 * 1000
  const latestSnap = await latestUpdatedAt(env, 'inventory_snapshot')
  const latestCat = await latestUpdatedAt(env, 'inventory_products')
  if (!latestSnap || latestSnap.getTime() < since) await doRefreshSnapshot(env)
  if (!latestCat || latestCat.getTime() < since) await doRefreshCatalog(env)
}
async function latestUpdatedAt(env: any, table: string): Promise<Date | null> {
  const url = new URL(env.SUPABASE_URL + '/rest/v1/' + table)
  url.searchParams.set('select', 'updated_at')
  url.searchParams.set('order', 'updated_at.desc')
  url.searchParams.set('limit', '1')
  const r = await fetch(url.toString(), { headers: sbHeaders(env) })
  if (!r.ok) return null
  const rows = await r.json().catch(() => [])
  if (rows && rows[0]?.updated_at) return new Date(rows[0].updated_at)
  return null
}

async function odooApply(env: any, productId: number, locationId: number, countedQty: number, applyTitle: string | null): Promise<boolean> {
  // Find quant(s) for product/location
  const quantIds = await odooRpc(env, 'stock.quant', 'search', [[['product_id', '=', productId], ['location_id', '=', locationId]]])
  if (!quantIds || !quantIds.length) {
    // Create or force adjust by writing on a new quant may not be permitted; fallback: create inventory adjustment via quant context
    // Try creating an empty quant by writing inventory_quantity on new record via `create` with location
    const newId = await odooRpc(env, 'stock.quant', 'create', [{ product_id: productId, location_id: locationId, inventory_quantity: countedQty }])
    if (!newId) return false
    await odooRpc(env, 'stock.quant', 'action_apply_inventory', [[newId]], applyTitle ? { context: { inventory_name: applyTitle } } : {})
    return true
  }
  // Set inventory quantity and apply
  await odooRpc(env, 'stock.quant', 'write', [[quantIds, { inventory_quantity: countedQty }]])
  // Some versions expect context separate; try both patterns
  try {
    await odooRpc(env, 'stock.quant', 'action_apply_inventory', [[quantIds]], applyTitle ? { context: { inventory_name: applyTitle } } : {})
  } catch {
    await odooRpc(env, 'stock.quant', 'action_apply_inventory', [[quantIds]])
  }
  return true
}

async function verifySha256(stored: string, plain: string): Promise<boolean> {
  if (!stored) return true
  if (!plain) return false
  const [algo, hash] = String(stored).split(':')
  if (algo !== 'sha256') return false
  const enc = new TextEncoder()
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(plain))
  const got = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
  return got === hash
}
