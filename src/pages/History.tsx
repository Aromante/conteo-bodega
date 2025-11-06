import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

function apiBase() {
  const base = (import.meta as any).env?.VITE_API_BASE || ''
  return String(base || '').replace(/\/$/, '') || ''
}

type Summary = {
  id: string
  status: string
  created_at: string
  updated_at?: string
  location_id?: number
  location_name?: string
  total_abs_diff?: number
  lines?: number
}

export default function History() {
  const [items, setItems] = useState<Summary[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [detailRows, setDetailRows] = useState<any[] | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)

  async function fetchSummary() {
    setLoading(true); setError(null)
    try {
      const url = apiBase() + '/counts'
      const r = await fetch(url)
      const data = await r.json()
      if (!r.ok) throw new Error(data?.error || 'Error al cargar historial')
      setItems(Array.isArray(data?.items) ? data.items : [])
    } catch (e: any) { setError(String(e?.message || e)); setItems([]) }
    finally { setLoading(false) }
  }

  async function openDetail(id: string) {
    setDetailId(id); setDetailRows(null); setLoadingDetail(true)
    try {
      const r = await fetch(`${apiBase()}/counts/${id}/dashboard`)
      const data = await r.json()
      if (!r.ok) throw new Error(data?.error || 'Error al cargar detalle')
      setDetailRows(Array.isArray(data?.items) ? data.items : [])
    } catch (e: any) {
      setDetailRows([])
    } finally { setLoadingDetail(false) }
  }

  useEffect(() => { fetchSummary() }, [])

  const rows = useMemo(() => items.slice().sort((a,b) => (b.created_at || '').localeCompare(a.created_at || '')), [items])

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <nav className="sticky top-0 z-10 border-b bg-white/80 backdrop-blur supports-[backdrop-filter]:bg-white/60">
        <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between">
          <div className="font-semibold tracking-tight">Historial de Conteos</div>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            <button onClick={fetchSummary} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">Refrescar</button>
            <Link to="/" className="hover:text-slate-900">Volver</Link>
          </div>
        </div>
      </nav>
      <main className="mx-auto max-w-6xl p-4">
        <div className="rounded-lg border bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="px-3 py-2 border-b">ID</th>
                <th className="px-3 py-2 border-b">Estatus</th>
                <th className="px-3 py-2 border-b">Fecha</th>
                <th className="px-3 py-2 border-b">Total dif</th>
                <th className="px-3 py-2 border-b">Líneas</th>
                <th className="px-3 py-2 border-b"></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="px-3 py-3 text-slate-500">Cargando…</td></tr>
              ) : rows.length ? rows.map(it => (
                <tr key={it.id} className="odd:bg-white even:bg-slate-50/50">
                  <td className="px-3 py-2 border-b font-mono text-xs">{it.id}</td>
                  <td className="px-3 py-2 border-b">{it.status}</td>
                  <td className="px-3 py-2 border-b">{new Date(it.created_at).toLocaleString()}</td>
                  <td className="px-3 py-2 border-b">{it.total_abs_diff ?? ''}</td>
                  <td className="px-3 py-2 border-b">{it.lines ?? ''}</td>
                  <td className="px-3 py-2 border-b text-right"><button onClick={() => openDetail(it.id)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs hover:bg-slate-50">Ver</button></td>
                </tr>
              )) : (
                <tr><td colSpan={6} className="px-3 py-3 text-slate-500">Sin historial</td></tr>
              )}
              {error && <tr><td colSpan={6} className="px-3 py-3 text-red-600">{error}</td></tr>}
            </tbody>
          </table>
        </div>

        {detailId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
            <div className="w-full max-w-3xl rounded-lg bg-white p-4 shadow-lg">
              <div className="flex items-center justify-between">
                <div className="text-base font-semibold">Conteo {detailId}</div>
                <button onClick={() => setDetailId(null)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">Cerrar</button>
              </div>
              <div className="mt-3 rounded-lg border overflow-x-auto">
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
                    {loadingDetail ? (
                      <tr><td colSpan={6} className="px-3 py-3 text-slate-500">Cargando…</td></tr>
                    ) : Array.isArray(detailRows) && detailRows.length ? detailRows.map((r:any) => (
                      <tr key={r.product_id} className="odd:bg-white even:bg-slate-50/50">
                        <td className="px-3 py-2 border-b">{r.product_name}</td>
                        <td className="px-3 py-2 border-b font-mono text-xs">{r.default_code || ''}</td>
                        <td className="px-3 py-2 border-b">{r.uom_name || ''}</td>
                        <td className="px-3 py-2 border-b">{r.system_qty ?? ''}</td>
                        <td className="px-3 py-2 border-b">{r.counted_qty ?? ''}</td>
                        <td className="px-3 py-2 border-b">{r.diff_qty ?? ''}</td>
                      </tr>
                    )) : (
                      <tr><td colSpan={6} className="px-3 py-3 text-slate-500">Sin líneas</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
