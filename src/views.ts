import { useEffect, useState } from "react"
import { supabase } from "./backend"

// عدّاد الزيارات: كل زائر (جهاز) يُحسب مرة كل 30 دقيقة لكل دعوة. ما نعدّ
// زيارات المشرفة (لو فيه تسجيل دخول) ولا المعاينة داخل لوحة التصميم (iframe).
export async function trackView(invId: number) {
  try {
    if (window.self !== window.top) return
    const { data } = await supabase.auth.getSession()
    if (data.session) return
    let vid = ""
    try {
      vid = localStorage.getItem("vid") || ""
      if (!vid) {
        vid = (crypto.randomUUID?.() || String(Math.random()).slice(2) + Date.now()).replace(/-/g, "")
        localStorage.setItem("vid", vid)
      }
    } catch {
      vid = String(Math.random()).slice(2) + Date.now()
    }
    await supabase.rpc("track_view", { p_invitation_id: invId, p_visitor: vid })
  } catch {
    /* العدّاد ما يكسر الدعوة */
  }
}

export type ViewStat = { total: number; uniq: number; last24: number }
let cache: { at: number; p: Promise<Map<number, ViewStat>> } | null = null

export function fetchViews(): Promise<Map<number, ViewStat>> {
  if (cache && Date.now() - cache.at < 20_000) return cache.p
  const p = (async () => {
    const m = new Map<number, ViewStat>()
    const { data } = await supabase.rpc("views_summary")
    for (const r of (data as any[]) || [])
      m.set(Number(r.invitation_id), { total: Number(r.total), uniq: Number(r.uniq), last24: Number(r.last_24h) })
    return m
  })()
  cache = { at: Date.now(), p }
  return p
}

export function useViewStat(id: number): ViewStat | null | undefined {
  const [s, setS] = useState<ViewStat | null | undefined>(undefined)
  useEffect(() => {
    let dead = false
    fetchViews()
      .then((m) => !dead && setS(m.get(id) || null))
      .catch(() => !dead && setS(null))
    return () => {
      dead = true
    }
  }, [id])
  return s
}

export type SizeStat = { total: number; files: number; biggest: number; biggestName: string }
let sizeCache: { at: number; p: Promise<Map<number, SizeStat>> } | null = null

export function fetchSizes(): Promise<Map<number, SizeStat>> {
  if (sizeCache && Date.now() - sizeCache.at < 60_000) return sizeCache.p
  const p = (async () => {
    const m = new Map<number, SizeStat>()
    const { data } = await supabase.rpc("invitation_sizes")
    for (const r of (data as any[]) || [])
      m.set(Number(r.invitation_id), {
        total: Number(r.total_bytes),
        files: Number(r.files),
        biggest: Number(r.biggest_bytes),
        biggestName: String(r.biggest_name || ""),
      })
    return m
  })()
  sizeCache = { at: Date.now(), p }
  return p
}

export function useSizeStat(id: number): SizeStat | null | undefined {
  const [s, setS] = useState<SizeStat | null | undefined>(undefined)
  useEffect(() => {
    let dead = false
    fetchSizes()
      .then((m) => !dead && setS(m.get(id) || null))
      .catch(() => !dead && setS(null))
    return () => {
      dead = true
    }
  }, [id])
  return s
}

// ملاحظات المشرفة على كل دعوة (جدول invitation_notes — للمسجّلة فقط، ما تظهر لأي زائر)
let notesCache: Promise<Map<number, string>> | null = null
function fetchNotes(): Promise<Map<number, string>> {
  if (notesCache) return notesCache
  const p = (async () => {
    const m = new Map<number, string>()
    const { data } = await supabase.from("invitation_notes").select("invitation_id, note")
    for (const r of (data as any[]) || []) m.set(Number(r.invitation_id), String(r.note || ""))
    return m
  })()
  notesCache = p
  p.catch(() => { notesCache = null })
  return p
}

export function useAdminNote(id: number) {
  const [note, setNote] = useState<string | undefined>(undefined)
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error">("")
  useEffect(() => {
    let dead = false
    fetchNotes().then((m) => !dead && setNote(m.get(id) || "")).catch(() => !dead && setNote(""))
    return () => { dead = true }
  }, [id])
  const save = async (text: string) => {
    setStatus("saving")
    const t = text.trim()
    const { error } = t
      ? await supabase.from("invitation_notes").upsert({ invitation_id: id, note: t, updated_at: new Date().toISOString() })
      : await supabase.from("invitation_notes").delete().eq("invitation_id", id)
    if (error) return setStatus("error")
    fetchNotes().then((m) => (t ? m.set(id, t) : m.delete(id))).catch(() => {})
    setStatus("saved")
  }
  return { note, setNote, status, save }
}
