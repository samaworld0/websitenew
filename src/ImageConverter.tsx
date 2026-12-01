import { useState } from "react"
import { loadInvitations, saveInvitationMerged, supabase, uploadMedia, lazyLoad } from "./backend"
import type { Invitation } from "./types"

type Row = { url: string; size: number; titles: string[]; state: string; busy: boolean }

const MIN = 40 * 1024
const SKIP_FOLDERS = ["share-image", "cover-image", "intro-poster"]
const mb = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(2) + " MB" : Math.round(n / 1024) + " KB")

// أداة: تفحص صور الدعوات (JPG/PNG/...) وتحوّلها إلى WebP وتستبدل رابطها
// بالدعوات. الأصلي يبقى بالمخزن، وتقدرين ترجعينه من جدول الاسترجاع.
// لا نلمس GIF (ممكن متحرك) ولا صور معاينة الرابط.
export default function ImageConverter() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState("")

  const patch = (url: string, p: Partial<Row>) =>
    setRows((r) => (r ? r.map((x) => (x.url === url ? { ...x, ...p } : x)) : r))

  const scan = async () => {
    setBusy(true)
    setMsg("")
    const list = await loadInvitations()
    if (!list) {
      setBusy(false)
      return setMsg("تعذّر تحميل الدعوات، حاولي مرة ثانية")
    }
    const map = new Map<string, string[]>()
    for (const inv of list) {
      const found =
        JSON.stringify(inv).match(/https?:\/\/[^"\\\s]+\/invitation-media\/[^"\\\s]+\.(?:jpe?g|png|jfif|bmp|tiff?)/gi) || []
      for (const u of new Set(found)) {
        const folder = u.split("/invitation-media/")[1]?.split("/")[0] || ""
        if (SKIP_FOLDERS.includes(folder)) continue
        map.set(u, [...(map.get(u) || []), inv.title || String(inv.id)])
      }
    }
    const out: Row[] = []
    for (let i = 0; i < [...map].length; i += 8) {
      await Promise.all(
        [...map.entries()].slice(i, i + 8).map(async ([url, titles]) => {
          try {
            const r = await fetch(url, { method: "HEAD" })
            const size = Number(r.headers.get("content-length") || 0)
            if (r.ok && size >= MIN) out.push({ url, size, titles, state: "", busy: false })
          } catch {
            /* تجاهل */
          }
        }),
      )
    }
    out.sort((a, b) => b.size - a.size)
    setRows(out)
    setBusy(false)
    if (!out.length) setMsg("ما فيه صور تحتاج تحويل 👌")
  }

  const convertOne = async (row: Row): Promise<boolean> => {
    patch(row.url, { busy: true, state: "جارٍ التحويل..." })
    try {
      const res = await fetch(row.url)
      if (!res.ok) throw new Error("تعذّر تنزيل الصورة")
      const blob = await res.blob()
      const name = decodeURIComponent(row.url.split("/").pop() || "image.png")
      const file = new File([blob], name, { type: blob.type || "image/png" })
      const { convertToWebp } = await lazyLoad(() => import("./toWebp"))
      const webp = await convertToWebp(file)
      if (webp === file) {
        patch(row.url, { busy: false, state: "ما نقص حجمها بالتحويل — ما تغيّر شي" })
        return false
      }
      const folder = row.url.split("/invitation-media/")[1]?.split("/")[0] || "design-uploads"
      const up = await uploadMedia(webp, folder, undefined, { compress: false })
      if (!up.success || !up.url) throw new Error(up.error || "فشل الرفع")
      const fresh = await loadInvitations()
      if (!fresh) throw new Error("تعذّر تحميل الدعوات للاستبدال")
      let n = 0
      for (const inv of fresh) {
        const s = JSON.stringify(inv)
        if (!s.includes(row.url)) continue
        const next = JSON.parse(s.split(row.url).join(up.url)) as Invitation
        const r = await saveInvitationMerged(inv, next)
        if ((r as any)?.success === false) throw new Error("فشل حفظ دعوة: " + (inv.title || inv.id))
        n++
      }
      await supabase.from("video_replacements").insert({
        old_url: row.url,
        new_url: up.url,
        old_size: row.size,
        new_size: webp.size,
        titles: "🖼 " + row.titles.join("، "),
      })
      patch(row.url, { busy: false, state: `✅ ${mb(row.size)} → ${mb(webp.size)} واستُبدلت بـ ${n} دعوة` })
      return true
    } catch (e: any) {
      patch(row.url, { busy: false, state: "⚠️ " + (e?.message || "خطأ") })
      return false
    }
  }

  const convertAll = async () => {
    if (!rows?.length) return
    if (!confirm(`تحويل ${rows.length} صورة إلى WebP؟ (الأصلية تبقى محفوظة وتقدرين ترجعينها)`)) return
    setBusy(true)
    let ok = 0
    for (const r of rows) if (await convertOne(r)) ok++
    setBusy(false)
    setMsg(`انتهى: تحوّلت ${ok} صورة من ${rows.length}. الباقي ما نقص حجمه أو فشل (شوفي الرسائل تحت كل صورة).`)
  }

  return (
    <div className="rounded-2xl border border-[#e5d9c3] bg-white p-5 sm:p-7 flex flex-col gap-3">
      <div>
        <h3 className="text-lg font-bold" style={{ fontFamily: "Amiri, serif" }}>
          تحويل الصور إلى WebP
        </h3>
        <p className="text-sm text-[#8a7561] mt-1">
          تفحص صور الدعوات (JPG / PNG ...) وتحوّلها إلى WebP الأخف وتستبدلها تلقائياً. الصور الجديدة اللي ترفعينها
          من اللوحة تتحول لوحدها. لا نلمس GIF ولا صور معاينة الرابط. الأصلية تبقى محفوظة، واسترجاعها من جدول
          «الملفات اللي انضغطت أو تحوّلت» تحت.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          onClick={scan}
          disabled={busy}
          className="px-5 py-2 rounded-full text-sm font-bold bg-[#2C1810] text-white disabled:opacity-40"
        >
          {busy ? "جارٍ العمل..." : "🔍 فحص الصور"}
        </button>
        {!!rows?.length && (
          <button
            onClick={convertAll}
            disabled={busy}
            className="px-5 py-2 rounded-full text-sm font-bold bg-[#1a7f4b] text-white disabled:opacity-40"
          >
            تحويل الكل
          </button>
        )}
      </div>
      {msg && <p className="text-sm text-[#8a7561]">{msg}</p>}
      {rows?.map((r) => (
        <div key={r.url} className="flex flex-wrap items-center gap-3 border border-[#e5d9c3] rounded-xl p-3">
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-bold text-[#2C1810]">
              {mb(r.size)} — {r.titles.join("، ")}
            </div>
            <div className="text-xs text-[#8a7561] truncate" dir="ltr">
              {decodeURIComponent(r.url.split("/").pop() || "")}
            </div>
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-xs text-[#1a7f4b] underline">
              عرض الصورة
            </a>
            {r.state && <div className="text-xs mt-1 text-[#2C1810]">{r.state}</div>}
          </div>
          <button
            onClick={() => convertOne(r)}
            disabled={r.busy || busy}
            className="px-4 py-2 rounded-full text-sm font-bold text-white bg-[#1a7f4b] disabled:opacity-40"
          >
            تحويل
          </button>
        </div>
      ))}
    </div>
  )
}
