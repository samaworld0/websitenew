import { useEffect, useState } from "react"
import { loadInvitations, saveInvitationMerged, supabase, uploadMedia, lazyLoad } from "./backend"
import type { Invitation } from "./types"

type Row = { url: string; size: number; titles: string[]; state: string; busy: boolean }
type Rec = { id: number; old_url: string; new_url: string; old_size: number | null; new_size: number | null; titles: string | null; created_at: string }

const MIN = 6 * 1048576
const mb = (n: number) => (n / 1048576).toFixed(1)

// أداة: تفحص فيديوهات الدعوات الثقيلة، وبضغطة وحدة تنزّل الفيديو، تضغطه
// بالمتصفح، ترفعه، وتستبدل رابطه بكل الدعوات اللي تستخدمه. الملف القديم
// يبقى بالمخزن لين تنظفينه من "تنظيف الملفات" (ما نحذف شي هنا).
export default function VideoCompressor() {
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
      const found = JSON.stringify(inv).match(/https?:\/\/[^"\\\s]+\/invitation-media\/[^"\\\s]+\.(?:mp4|mov|webm|m4v)/gi) || []
      for (const u of new Set(found)) map.set(u, [...(map.get(u) || []), inv.title || String(inv.id)])
    }
    const out: Row[] = []
    await Promise.all(
      [...map.entries()].map(async ([url, titles]) => {
        try {
          const r = await fetch(url, { method: "HEAD" })
          const size = Number(r.headers.get("content-length") || 0)
          if (size >= MIN) out.push({ url, size, titles, state: "", busy: false })
        } catch {
          /* تجاهل */
        }
      }),
    )
    out.sort((a, b) => b.size - a.size)
    setRows(out)
    setBusy(false)
    if (!out.length) setMsg("ما فيه فيديوهات ثقيلة (أكبر من 6 MB) 👌")
  }

  const run = async (row: Row) => {
    patch(row.url, { busy: true, state: "جارٍ التنزيل..." })
    try {
      const res = await fetch(row.url)
      if (!res.ok) throw new Error("تعذّر تنزيل الفيديو")
      const blob = await res.blob()
      const name = decodeURIComponent(row.url.split("/").pop() || "video.mp4")
      const file = new File([blob], name, { type: blob.type || "video/mp4" })
      const { compressVideo } = await lazyLoad(() => import("./compressVideo"))
      const small = await compressVideo(file, (p) => patch(row.url, { state: `جارٍ الضغط... ${p}%` }))
      if (small === file) {
        patch(row.url, { busy: false, state: "ما أمكن تقليل حجمه (أو المتصفح ما يدعم الضغط) — ما تغيّر شي" })
        return
      }
      patch(row.url, { state: `جارٍ الرفع (${mb(small.size)} MB)...` })
      const folder = row.url.split("/invitation-media/")[1]?.split("/")[0] || "door-bg-video"
      const up = await uploadMedia(small, folder, undefined, { compress: false })
      if (!up.success || !up.url) throw new Error(up.error || "فشل الرفع")
      // استبدال الرابط بكل الدعوات اللي تستخدمه (دمج آمن مع آخر نسخة محفوظة)
      const fresh = await loadInvitations()
      if (!fresh) throw new Error("تعذّر تحميل الدعوات للاستبدال، الملف الجديد انرفع بس ما انربط")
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
        new_size: small.size,
        titles: row.titles.join("، "),
      })
      loadRecs()
      patch(row.url, {
        busy: false,
        state: `✅ تم: ${mb(row.size)} → ${mb(small.size)} MB واستُبدل بـ ${n} دعوة`,
      })
    } catch (e: any) {
      patch(row.url, { busy: false, state: "⚠️ " + (e?.message || "خطأ") })
    }
  }

  const [recs, setRecs] = useState<Rec[]>([])
  const [recMsg, setRecMsg] = useState("")
  const [recBusy, setRecBusy] = useState<number | null>(null)
  const loadRecs = async () => {
    const { data } = await supabase.from("video_replacements").select("*").order("id", { ascending: false })
    setRecs((data as Rec[]) || [])
  }
  useEffect(() => {
    loadRecs()
  }, [])

  const restore = async (rec: Rec) => {
    if (!confirm("ترجيع الملف الأصلي للدعوة؟")) return
    setRecBusy(rec.id)
    setRecMsg("")
    try {
      const head = await fetch(rec.old_url, { method: "HEAD" })
      if (!head.ok) throw new Error("الملف الأصلي ما عاد موجود بالمخزن — إذا كان بالسلة استرجعيه من «تنظيف الملفات» أول")
      const fresh = await loadInvitations()
      if (!fresh) throw new Error("تعذّر تحميل الدعوات")
      let n = 0
      for (const inv of fresh) {
        const s = JSON.stringify(inv)
        if (!s.includes(rec.new_url)) continue
        const next = JSON.parse(s.split(rec.new_url).join(rec.old_url)) as Invitation
        const r = await saveInvitationMerged(inv, next)
        if ((r as any)?.success === false) throw new Error("فشل حفظ دعوة: " + (inv.title || inv.id))
        n++
      }
      await supabase.from("video_replacements").delete().eq("id", rec.id)
      setRecMsg(`↩ رجع الملف الأصلي بـ ${n} دعوة`)
      await loadRecs()
    } catch (e: any) {
      setRecMsg("⚠️ " + (e?.message || "خطأ"))
    }
    setRecBusy(null)
  }

  return (
    <div className="rounded-2xl border border-[#e5d9c3] bg-white p-5 sm:p-7 flex flex-col gap-3">
      <div>
        <h3 className="text-lg font-bold" style={{ fontFamily: "Amiri, serif" }}>
          ضغط الفيديوهات الثقيلة
        </h3>
        <p className="text-sm text-[#8a7561] mt-1">
          تفحص فيديوهات الدعوات الأكبر من 6 MB، وبضغطة وحدة تضغط الفيديو لحدود 5–6 MB مع الحفاظ على الدقة وتستبدله بالدعوة تلقائياً. الملف
          القديم يبقى بالمخزن وتحذفينه بعدين من «تنظيف الملفات». لا تغلقين الصفحة أثناء الضغط.
        </p>
      </div>
      <button
        onClick={scan}
        disabled={busy}
        className="self-start px-5 py-2 rounded-full text-sm font-bold bg-[#2C1810] text-white disabled:opacity-40"
      >
        {busy ? "جارٍ الفحص..." : "🔍 فحص الفيديوهات"}
      </button>
      {msg && <p className="text-sm text-[#8a7561]">{msg}</p>}
      {rows?.map((r) => (
        <div key={r.url} className="flex flex-wrap items-center gap-3 border border-[#e5d9c3] rounded-xl p-3">
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-bold text-[#2C1810]">
              {mb(r.size)} MB — {r.titles.join("، ")}
            </div>
            <div className="text-xs text-[#8a7561] truncate" dir="ltr">
              {decodeURIComponent(r.url.split("/").pop() || "")}
            </div>
            {r.state && <div className="text-xs mt-1 text-[#2C1810]">{r.state}</div>}
          </div>
          <button
            onClick={() => run(r)}
            disabled={r.busy}
            className="px-4 py-2 rounded-full text-sm font-bold text-white bg-[#1a7f4b] disabled:opacity-40"
          >
            ضغط واستبدال
          </button>
        </div>
      ))}
      <div className="mt-3 border-t border-[#e5d9c3] pt-4">
        <h4 className="font-bold text-[#2C1810] mb-2">الملفات اللي انضغطت أو تحوّلت</h4>
        {recMsg && <p className="text-sm text-[#8a7561] mb-2">{recMsg}</p>}
        {recs.length === 0 ? (
          <p className="text-sm text-[#8a7561]">ما فيه فيديوهات مضغوطة لحد الحين.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead>
                <tr className="text-[#8a7561] border-b border-[#e5d9c3]">
                  <th className="py-2 px-2 font-bold">الدعوة</th>
                  <th className="py-2 px-2 font-bold">قبل</th>
                  <th className="py-2 px-2 font-bold">بعد</th>
                  <th className="py-2 px-2 font-bold">التاريخ</th>
                  <th className="py-2 px-2"></th>
                </tr>
              </thead>
              <tbody>
                {recs.map((c) => (
                  <tr key={c.id} className="border-b border-[#f0e8d8]">
                    <td className="py-2 px-2 font-bold text-[#2C1810]">{c.titles || <span className="text-[#8a7561] font-normal">ما عاد مستخدم بأي دعوة</span>}</td>
                    <td className="py-2 px-2">{c.old_size ? mb(c.old_size) + " MB" : "—"}</td>
                    <td className="py-2 px-2">{c.new_size ? mb(c.new_size) + " MB" : "—"}</td>
                    <td className="py-2 px-2 text-xs text-[#8a7561]">{new Date(c.created_at).toLocaleDateString("ar-IQ")}</td>
                    <td className="py-2 px-2">
                      <button
                        onClick={() => restore(c)}
                        disabled={recBusy === c.id || !c.titles}
                        title={c.titles ? "" : "هذا الفيديو ما عاد مستخدم بأي دعوة، ما فيه شي يرجّعه"}
                        className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#2C1810] text-[#2C1810] disabled:opacity-40"
                      >
                        ↩ استرجاع الأصلي
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
