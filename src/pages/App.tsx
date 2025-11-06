import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

type Row = {
  product_id: number
  product_name: string
  default_code?: string
  category_name?: string
  uom_name?: string
  qty_on_hand: number
  counted_qty?: number | null
}

function apiBase() {
  const base = (import.meta as any).env?.VITE_API_BASE || ''
  return String(base || '').replace(/\/$/, '') || ''
}

export default function App() {
  const [rows, setRows] = useState<Row[]>([])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<any>(null)
  const [categories, setCategories] = useState<number[]>([])
  const [countId, setCountId] = useState<string | null>(null)
  const [busyRefresh, setBusyRefresh] = useState(false)
  const [showApply, setShowApply] = useState(false)
  const [applyTitle, setApplyTitle] = useState('')
  const [applyPass, setApplyPass] = useState('')
  const [busyApply, setBusyApply] = useState(false)
  const [applyResp, setApplyResp] = useState<any>(null)

  // Carga catálogo completo (productos por categorías) y fusiona cantidades del snapshot
  async function fetchAllData() {
    try {
      const catUrl = apiBase() + '/catalog'
      const cat = await fetch(catUrl).then(r => r.json())
      const items: Row[] = (cat?.items || []).map((it: any) => ({
        product_id: it.product_id,
        product_name: it.product_name,
        default_code: it.default_code,
        category_name: it.category_name,
        uom_name: it.uom_name,
        qty_on_hand: 0,
      }))
      setRows(items)
      const uniqueCats = Array.from(new Set((cat?.items || []).map((it: any) => it.category_id).filter((x: any) => x != null)))
      setCategories(uniqueCats)
      const snapUrl = apiBase() + '/products'
      const snap = await fetch(snapUrl).then(r => r.json())
      const map = new Map<number, number>((snap?.items || []).map((s: any) => [Number(s.product_id), Number(s.qty_on_hand || 0)]))
      setRows(prev => prev.map(r => ({ ...r, qty_on_hand: map.get(r.product_id) ?? 0 })))
    } catch {
      setRows([])
    }
  }

  useEffect(() => { fetchAllData() }, [])

  // Búsqueda local sobre el catálogo cargado
  const filtered = useMemo(() => {
    const text = q.trim().toLowerCase()
    if (!text) return rows
    return rows.filter(r => (r.product_name?.toLowerCase().includes(text)) || (r.default_code || '').toLowerCase().includes(text))
  }, [rows, q])

  const onEdit = (id: number, val: number | null) => setRows(prev => prev.map(r => r.product_id === id ? { ...r, counted_qty: val } : r))
  const diffs = useMemo(() => rows.reduce((a, r) => {
    if (r.counted_qty === null || r.counted_qty === undefined) return a
    return a + Math.abs(Number(r.counted_qty) - r.qty_on_hand)
  }, 0), [rows])

  const submitCapture = async () => {
    setBusy(true); setResult(null)
    try {
      const body = { location_id: 8, preload: false }
      const c = await fetch(apiBase() + '/counts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json())
      const lines = rows
        .filter(r => r.counted_qty !== null && r.counted_qty !== undefined && Number(r.counted_qty) !== r.qty_on_hand)
        .map(r => ({ product_id: r.product_id, counted_qty: Number(r.counted_qty) }))
      if (lines.length) await fetch(apiBase() + `/counts/${c.id}/lines`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lines }) })
      await fetch(apiBase() + `/counts/${c.id}/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) })
      setResult({ ok: true, count_id: c.id })
      setCountId(c?.id || null)
      setRows([])
    } catch (e: any) { setResult({ ok: false, error: String(e?.message || e) }) } finally { setBusy(false) }
  }

  const onRefreshNow = async () => {
    setBusyRefresh(true)
    try {
      await fetch(apiBase() + '/catalog/refresh', { method: 'POST', headers: { 'content-type': 'application/json' } })
      await fetch(apiBase() + '/snapshot/refresh', { method: 'POST', headers: { 'content-type': 'application/json' } })
      await fetchAllData()
    } catch {}
    setBusyRefresh(false)
  }

  function defaultTitle() {
    const d = new Date()
    const yy = String(d.getFullYear()).slice(-2)
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    return `${yy}${mm}${dd} - Conteo inventario bodega`
  }

  const openApply = () => {
    setApplyTitle(defaultTitle())
    setApplyPass('')
    setApplyResp(null)
    setShowApply(true)
  }

  const doApply = async () => {
    if (!countId) return
    setBusyApply(true)
    setApplyResp(null)
    try {
      const headers: any = { 'content-type': 'application/json' }
      if (applyPass && applyPass.trim()) headers['x-supervisor-pass'] = applyPass.trim()
      const r = await fetch(`${apiBase()}/counts/${countId}/apply`, { method: 'POST', headers, body: JSON.stringify({ apply_title: applyTitle }) })
      const data = await r.json()
      setApplyResp({ ok: r.ok, data })
      if (r.ok) setShowApply(false)
    } catch (e: any) {
      setApplyResp({ ok: false, error: String(e?.message || e) })
    } finally { setBusyApply(false) }
  }

  // Agrupar por categoría
  const groups = useMemo(() => {
    const map = new Map<string, Row[]>()
    for (const r of filtered) {
      const key = r.category_name || 'Sin categoría'
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(r)
    }
    return Array.from(map.entries()).sort((a,b) => a[0].localeCompare(b[0]))
  }, [filtered])

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <nav className="sticky top-0 z-10 border-b bg-white/80 backdrop-blur supports-[backdrop-filter]:bg-white/60">
        <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="font-semibold tracking-tight">Conteo de Inventario — Bodega</span>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            <button onClick={onRefreshNow} disabled={busyRefresh} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50">{busyRefresh ? 'Refrescando…' : 'Refrescar ahora'}</button>
            <Link to="/history" className="hover:text-slate-900">Historial</Link>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-6xl p-4">
        <div className="flex gap-3 items-center">
          <input className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="Buscar producto o código" value={q} onChange={(e) => setQ(e.target.value)} />
          <button onClick={() => setQ('')} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-50">Limpiar</button>
        </div>

        <div className="mt-4 space-y-6">
          {groups.length ? groups.map(([cat, items]) => (
            <section key={cat} className="rounded-lg border bg-white">
              <header className="flex items-center justify-between border-b px-4 py-2 bg-slate-50">
                <div className="font-medium text-slate-800">{cat}</div>
                <div className="text-xs text-slate-500">{items.length} productos</div>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-left">
                      <th className="px-3 py-2 border-b">Producto</th>
                      <th className="px-3 py-2 border-b">Código</th>
                      <th className="px-3 py-2 border-b">UoM</th>
                      <th className="px-3 py-2 border-b">En sistema</th>
                      <th className="px-3 py-2 border-b">Contado</th>
                      <th className="px-3 py-2 border-b">Dif</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map(r => (
                      <tr key={r.product_id} className="odd:bg-white even:bg-slate-50/50">
                        <td className="px-3 py-2 border-b">{r.product_name}</td>
                        <td className="px-3 py-2 border-b font-mono text-xs">{r.default_code || ''}</td>
                        <td className="px-3 py-2 border-b">{r.uom_name || ''}</td>
                        <td className="px-3 py-2 border-b">{r.qty_on_hand}</td>
                        <td className="px-3 py-2 border-b">
                          <input
                            type="number"
                            value={r.counted_qty ?? ''}
                            onChange={(e) => {
                              const v = e.target.value
                              if (v === '' || v === null) onEdit(r.product_id, null)
                              else onEdit(r.product_id, Math.max(0, Math.floor(Number(v) || 0)))
                            }}
                            className="w-28 rounded-md border border-slate-300 px-2 py-1 text-sm"
                          />
                        </td>
                        <td className="px-3 py-2 border-b">{(r.counted_qty === null || r.counted_qty === undefined) ? '' : (Number(r.counted_qty) - r.qty_on_hand)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )) : (
            <div className="rounded-lg border bg-white px-4 py-3 text-slate-500">Sin datos</div>
          )}
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div className="text-slate-600">Total abs. diferencias: {diffs}</div>
          <button disabled={!rows.length || busy} onClick={submitCapture} className="inline-flex items-center rounded-md bg-black text-white px-3 py-2 text-sm disabled:opacity-50">
            {busy ? 'Guardando…' : 'Captura finalizada'}
          </button>
          <button disabled={!countId || busyApply} onClick={openApply} className="inline-flex items-center rounded-md border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm disabled:opacity-50">Aplicar en Odoo</button>
          {result && <code className="ml-2 text-xs">{JSON.stringify(result)}</code>}
        </div>

        {showApply && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
            <div className="w-full max-w-md rounded-lg bg-white p-4 shadow-lg">
              <div className="text-base font-semibold">Aplicar conteo en Odoo</div>
              <div className="mt-3 text-sm text-slate-600">Conteo: <span className="font-mono">{countId}</span></div>
              <label className="block mt-4 text-sm">
                <div className="text-slate-600 mb-1">Título (Odoo)</div>
                <input value={applyTitle} onChange={e => setApplyTitle(e.target.value)} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="block mt-3 text-sm">
                <div className="text-slate-600 mb-1">Contraseña supervisor (si configurada)</div>
                <input type="password" value={applyPass} onChange={e => setApplyPass(e.target.value)} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              {applyResp && (
                <pre className="mt-3 rounded bg-slate-900 text-slate-100 p-2 text-xs overflow-auto max-h-40">{JSON.stringify(applyResp, null, 2)}</pre>
              )}
              <div className="mt-4 flex items-center justify-end gap-2">
                <button onClick={() => setShowApply(false)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">Cancelar</button>
                <button disabled={busyApply} onClick={doApply} className="rounded-md bg-black text-white px-3 py-1.5 text-sm disabled:opacity-50">{busyApply ? 'Aplicando…' : 'Aplicar'}</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
