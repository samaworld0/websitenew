import { useEffect, useRef, useState } from "react"
import type { Invitation } from "./types"
import { saveInvitationMerged, uploadMedia } from "./backend"
import { DEFAULT_SCHEDULE } from "./InvitationView"
import { ensureGoogleFonts } from "./googleFonts"
import { Card, Swatches, NamesFields, ImagePick, FONTS, THEME_PRESETS, BG_PRESETS, TEAL, INK, inputCls } from "./TryPage"

// "تعديل" مبسط للدعوات المعلّمة ✏️: بطاقات قليلة (صورة القسم الأول، الأسماء، خلفية القسم الثاني والكلام والخط،
// الموعد، برنامج الحفل، ألوان الثيم) تنحفظ تلقائياً على الدعوة الفعلية وتنعرض بمعاينة حقيقية.
type Row = { id: number; time: string; label: string }
const GOLD = "bg-invitation-gold"
const BG_IDS = ["bg-verse-section", "bg-countdown-section", "bg-venue-section", "bg-location-section"]

export default function SimpleEditPanel({ inv, onClose, onSaved }: { inv: Invitation; onClose: () => void; onSaved: () => void }) {
  const ts: any = inv.textStyles || {}
  const [heroImg, setHeroImg] = useState<string>(ts["bg-hero-section"]?.imageUrl || inv.heroBg || "")
  const [letters, setLetters] = useState<boolean>(!!ts["names-letters"]?.hidden)
  const [groomN, setGroomN] = useState(ts["names-letters"]?.hidden ? "" : inv.groom || "")
  const [brideN, setBrideN] = useState(ts["names-letters"]?.hidden ? "" : inv.bride || "")
  const [groomL, setGroomL] = useState(ts["names-letters"]?.hidden ? inv.groom || "" : "")
  const [brideL, setBrideL] = useState(ts["names-letters"]?.hidden ? inv.bride || "" : "")
  const groom = letters ? groomL : groomN
  const bride = letters ? brideL : brideN
  const [bgImg, setBgImg] = useState<string>(ts["bg-verse-section"]?.imageUrl || "")
  const [msg, setMsg] = useState(inv.verse || "")
  const [font, setFont] = useState<string>(ts.verse?.font || "")
  const ev = inv.eventDateTime || ""
  const [date, setDate] = useState(ev.slice(0, 10))
  const [time, setTime] = useState(ev.slice(11, 16) || "19:00")
  const [dateTouched, setDateTouched] = useState(false)
  const [rows, setRows] = useState<Row[]>((inv.schedule && inv.schedule.length ? inv.schedule : DEFAULT_SCHEDULE).map((r, i) => ({ id: i + 1, ...r })))
  const [theme, setTheme] = useState<string>(ts[GOLD]?.bgColor || "#D4AF37")
  const [bg, setBg] = useState<string>(ts["bg-verse-section"]?.bgColor || "#FAF7F2")
  const [open, setOpen] = useState("hero")
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error" | "uploading">("")
  const [pv, setPv] = useState(0)

  const base = useRef<Invitation>(inv)
  const first = useRef(true)
  const lastJson = useRef("")

  useEffect(() => { ensureGoogleFonts() }, [])

  const upload = async (f: File | undefined, folder: string, set: (u: string) => void) => {
    if (!f) return
    setStatus("uploading")
    const r = await uploadMedia(f, folder)
    if (r.success && r.url) { set(r.url); setStatus("") } else { setStatus("error"); alert("تعذّر رفع الصورة") }
  }

  const build = (): Invitation => {
    const prev: any = base.current.textStyles || {}
    const st: any = { ...prev }
    const put = (k: string, patch: any) => { st[k] = { ...(st[k] || {}), ...patch } }
    put("names-letters", { hidden: letters })
    // القسم الأول
    if (st["bg-hero-section"]?.imageUrl) put("bg-hero-section", { imageUrl: heroImg || undefined })
    // القسم الثاني
    put("bg-verse-section", { imageUrl: bgImg || undefined })
    put("verse", { font: font || undefined })
    // الألوان
    put(GOLD, { bgColor: theme })
    for (const id of BG_IDS) put(id, { bgColor: bg })
    const out: any = { ...base.current, groom, bride, verse: msg, heroBg: heroImg || base.current.heroBg, textStyles: st, schedule: rows.filter((r) => r.label.trim() || r.time.trim()).map(({ time, label }) => ({ time, label })) }
    if (date) {
      out.eventDateTime = `${date}T${time || "19:00"}`
      if (dateTouched) {
        const w = new Date(out.eventDateTime)
        if (!isNaN(w.getTime())) {
          out.date = w.toLocaleDateString("ar", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
          out.time = w.toLocaleTimeString("ar", { hour: "numeric", minute: "2-digit" })
        }
      }
    }
    return out
  }

  // حفظ تلقائي بعد توقف التعديل
  useEffect(() => {
    if (first.current) { first.current = false; lastJson.current = JSON.stringify(build()); return }
    const next = build()
    const j = JSON.stringify(next)
    if (j === lastJson.current) return
    setStatus("saving")
    const t = setTimeout(async () => {
      const r = await saveInvitationMerged(base.current, next)
      if (r.success) { base.current = next; lastJson.current = j; setStatus("saved"); setPv((k) => k + 1); onSaved() } else setStatus("error")
    }, 1300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroImg, groom, bride, letters, bgImg, msg, font, date, time, rows, theme, bg])

  const toggle = (k: string) => setOpen(open === k ? "" : k)
  const valid = !!date
  const names = [groom.trim(), bride.trim()].filter(Boolean).join(" · ")
  const filled = { hero: !!heroImg, names: !!(groom.trim() && bride.trim()), msg: !!msg.trim(), date: valid, program: rows.some((r) => r.label.trim()), theme: true }
  const src = `${window.location.pathname}?preview=${inv.id}&skipIntro=1&embed=1&v=${pv}`
  const upd = (id: number, p: Partial<Row>) => setRows((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)))

  return (
    <div dir="rtl">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-base font-bold">✏️ تعديل: {inv.title || `#${inv.id}`}</h2>
          <p className="text-xs text-[#8a7561]">التعديلات تنحفظ تلقائياً على الدعوة، والمعاينة تتحدث بعد كل حفظ.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold" style={{ color: status === "error" ? "#dc2626" : status === "saved" ? "#16a34a" : "#8a7561" }}>
            {status === "saving" ? "يحفظ..." : status === "uploading" ? "يرفع الصورة..." : status === "saved" ? "تم الحفظ ✓" : status === "error" ? "تعذّر الحفظ" : ""}
          </span>
          <button onClick={onClose} className="px-4 py-1.5 rounded-full text-xs font-bold border border-[#e5d9c3] bg-white">رجوع للقائمة</button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row-reverse gap-6 lg:items-start">
        <div className="flex-1 flex flex-col gap-3">
          <Card k="hero" title="صورة القسم الأول" sub={heroImg ? "تم اختيار صورة" : "الصورة اللي تظهر أول شي"} open={open} done={filled.hero} onToggle={toggle}>
            <ImagePick value={heroImg} onPick={(f) => upload(f, "hero", setHeroImg)} onClear={() => setHeroImg("")} label="📷 اختاري صورة" />
            <p className="text-xs text-[#8a7561]">يفضّل صورة طولية (9:16).</p>
          </Card>

          <Card k="names" title="أسماء العرسان" sub={names || (letters ? "حرف العريس · حرف العروس" : "اسم العريس · اسم العروس")} open={open} done={filled.names} onToggle={toggle}>
            <NamesFields letters={letters} setLetters={setLetters} groomN={groomN} brideN={brideN} setGroomN={setGroomN} setBrideN={setBrideN} groomL={groomL} brideL={brideL} setGroomL={setGroomL} setBrideL={setBrideL} />
          </Card>

          <Card k="msg" title="خلفية القسم الثاني والكلام" sub={msg.slice(0, 40)} open={open} done={filled.msg} onToggle={toggle}>
            <ImagePick value={bgImg} onPick={(f) => upload(f, "verse", setBgImg)} onClear={() => setBgImg("")} label="🖼️ خلفية (اختياري)" />
            <textarea className={inputCls} rows={4} maxLength={300} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="اكتبي الكلام اللي تبينه" />
            <div className="text-xs font-bold text-[#8a7561]">الخط</div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setFont("")} className="rounded-xl border-2 py-2 text-sm" style={{ borderColor: !font ? TEAL : "#e8dccd", background: !font ? "#e6f7f4" : "#fffdfa", color: INK }}>الافتراضي</button>
              {FONTS.map((f) => (
                <button key={f.family} type="button" onClick={() => setFont(f.family)} className="rounded-xl border-2 py-2 text-lg" style={{ fontFamily: `'${f.family}'`, borderColor: font === f.family ? TEAL : "#e8dccd", background: font === f.family ? "#e6f7f4" : "#fffdfa", color: INK }}>{f.label}</button>
              ))}
            </div>
          </Card>

          <Card k="date" title="موعد العرس" sub={valid ? `${date} · ${time}` : "حددي التاريخ والوقت"} open={open} done={filled.date} onToggle={toggle}>
            <label className="text-xs font-bold text-[#8a7561]">التاريخ</label>
            <input type="date" className={inputCls} value={date} onChange={(e) => { setDateTouched(true); setDate(e.target.value) }} />
            <label className="text-xs font-bold text-[#8a7561]">الوقت</label>
            <input type="time" className={inputCls} value={time} onChange={(e) => { setDateTouched(true); setTime(e.target.value) }} />
            <p className="text-xs text-[#8a7561]">يتحدث العد التنازلي ونص التاريخ بالدعوة تلقائياً.</p>
          </Card>

          <Card k="program" title="برنامج الحفل" sub={`${rows.filter((r) => r.label.trim()).length} عناصر`} open={open} done={filled.program} onToggle={toggle}>
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-2">
                <input className={inputCls} style={{ width: 110, flexShrink: 0 }} value={r.time} maxLength={14} placeholder="الوقت" onChange={(e) => upd(r.id, { time: e.target.value })} />
                <input className={inputCls} value={r.label} maxLength={30} placeholder="الفقرة" onChange={(e) => upd(r.id, { label: e.target.value })} />
                <button type="button" aria-label="حذف" onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))} className="text-red-400 text-lg px-1">✕</button>
              </div>
            ))}
            {rows.length < 8 && (
              <button type="button" onClick={() => setRows((l) => [...l, { id: Date.now(), time: "", label: "" }])} className="rounded-xl border-2 border-dashed border-[#e0cfb8] py-2.5 text-sm font-bold text-[#8a6a1f]">+ إضافة فقرة</button>
            )}
          </Card>

          <Card k="theme" title="ألوان الثيم" sub="لون الثيم والخلفية" open={open} done={filled.theme} onToggle={toggle}>
            <div className="text-xs font-bold text-[#8a7561]">لون الثيم (الذهبي)</div>
            <Swatches list={THEME_PRESETS} value={theme} onChange={setTheme} />
            <div className="text-xs font-bold text-[#8a7561] mt-1">لون خلفية الأقسام</div>
            <Swatches list={BG_PRESETS} value={bg} onChange={setBg} />
          </Card>
        </div>

        <div className="flex justify-center lg:sticky lg:top-5">
          <div className="rounded-[34px] p-2 bg-white shadow-xl border border-[#f0e6dc]">
            <div className="rounded-[28px] overflow-hidden bg-black" style={{ width: "min(88vw, 340px)", height: "min(76vh, 660px)" }}>
              <iframe key={pv} src={src} title="معاينة" allow="autoplay" style={{ width: "100%", height: "100%", border: 0, display: "block" }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
