import { useEffect, useRef, useState } from "react"
import { ColorInput } from "./ColorInput"
import { saveTrialDesign, loadTrialDesign, loadSiteSettings } from "./backend"
import { defaultSiteSettings } from "./data"

// صفحة "جرّب التصميم" التجريبية للزبون (?try=1): تعديل مباشر مبسط جداً.
// كل شي يبقى بمتصفح الزبون (بدون حفظ ولا رفع للسيرفر): الصورة تتصغّر وتنعرض محلياً.
// الحقول: صورة القسم الأول، أسماء العرسان، خلفية القسم الثاني + كلام + خط، موعد العرس، برنامج الحفل، لون الثيم والخلفية.

export const FONTS: { label: string; family: string }[] = [
  { label: "أميري", family: "Amiri" },
  { label: "عارف رقعة", family: "Aref Ruqaa" },
  { label: "المسيري", family: "El Messiri" },
  { label: "كايرو", family: "Cairo" },
  { label: "تجوال", family: "Tajawal" },
  { label: "ريم كوفي", family: "Reem Kufi" },
  { label: "نسخ", family: "Noto Naskh Arabic" },
  { label: "ليمونادا", family: "Lemonada" },
]
export const FONTS_HREF =
  "https://fonts.googleapis.com/css2?" +
  ["Amiri:wght@400;700", "Aref+Ruqaa:wght@400;700", "El+Messiri:wght@400;700", "Cairo:wght@400;700", "Tajawal:wght@400;700", "Reem+Kufi:wght@400;700", "Noto+Naskh+Arabic:wght@400;700", "Lemonada:wght@400;700"]
    .map((f) => "family=" + f)
    .join("&") +
  "&display=swap"

export const THEME_PRESETS = ["#D4AF37", "#C2185B", "#7A3546", "#2F7A4F", "#2A6F97", "#7E57C2", "#C75B12", "#1A1A1A"]
export const BG_PRESETS = ["#FEFCF8", "#F5E9E4", "#EBDCC3", "#FADADD", "#DDEFE0", "#DCEBF7", "#E6DDF5", "#1B1B1F"]

export const TEAL = "#1fb6a6"
export const INK = "#2C1810"

// يقرأ الصورة ويصغّرها (أقصى 1080px) ويرجّع رابط data محلي
function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const max = 900
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement("canvas")
      c.width = Math.round(img.width * k)
      c.height = Math.round(img.height * k)
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL("image/jpeg", 0.72))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("img"))
    }
    img.src = url
  })
}

// لون نص مناسب فوق خلفية معيّنة (فاتح/غامق)
function textOn(hex: string) {
  const h = hex.replace("#", "")
  const n = parseInt(h.length === 3 ? h.replace(/./g, (x) => x + x) : h, 16)
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#2C1810" : "#FFFFFF"
}

export const inputCls = "w-full rounded-xl border border-[#e8dccd] bg-[#fffdfa] px-3 py-2.5 text-sm outline-none focus:border-[#1fb6a6]"

export function Card({ k, title, sub, open, done, onToggle, children }: { k: string; title: string; sub: string; open: string; done: boolean; onToggle: (k: string) => void; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white border border-[#f0e6dc] shadow-sm overflow-hidden">
      <button type="button" onClick={() => onToggle(k)} className="w-full flex items-center gap-3 px-4 py-3.5 text-right">
        <span className="w-9 h-9 rounded-xl flex items-center justify-center text-sm shrink-0" style={{ background: done ? "#e6f7f4" : "#fdf3e7", color: done ? TEAL : "#c9a46a" }}>
          {done ? "✓" : "•"}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block font-bold text-[15px]" style={{ color: INK }}>{title}</span>
          <span className="block text-xs text-[#8a7561] truncate">{sub}</span>
        </span>
        <span className="text-[#8a7561] text-xs transition-transform" style={{ transform: open === k ? "rotate(180deg)" : "none" }}>⌄</span>
      </button>
      {open === k && <div className="px-4 pb-4 pt-1 flex flex-col gap-3 border-t border-[#f7eee5]">{children}</div>}
    </div>
  )
}

export function Swatches({ list, value, onChange }: { list: string[]; value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex items-center flex-wrap gap-2">
      {list.map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)} aria-label={c} className="w-8 h-8 rounded-full border-2" style={{ background: c, borderColor: value.toLowerCase() === c.toLowerCase() ? TEAL : "#e8dccd" }} />
      ))}
      <ColorInput  value={value} onChange={(e) => onChange(e.target.value)} className="w-9 h-9 rounded-full border border-[#e8dccd] bg-white p-0.5" aria-label="لون مخصص" />
    </div>
  )
}

export function ImagePick({ value, onPick, onClear, label }: { value: string; onPick: (f: File | undefined) => void; onClear: () => void; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <label className="flex-1 cursor-pointer rounded-xl border-2 border-dashed border-[#e0cfb8] bg-[#fffaf3] py-3 text-center text-sm font-bold text-[#8a6a1f]">
        {value ? "🔄 تغيير الصورة" : label}
        <input type="file" accept="image/*" className="hidden" onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = "" }} />
      </label>
      {value && (
        <>
          <img src={value} alt="" className="w-12 h-12 rounded-lg object-cover border border-[#e8dccd]" />
          <button type="button" onClick={onClear} className="text-xs text-red-500 font-bold">حذف</button>
        </>
      )}
    </div>
  )
}

type Row = { id: number; time: string; label: string }

export type TrialData = { heroImg: string; groom: string; bride: string; letters?: boolean; bgImg: string; msg: string; font: string; date: string; time: string; rows: { id: number; time: string; label: string }[]; theme: string; bg: string }

// معاينة الدعوة المبسطة (تُستعمل بصفحة التجربة وبصفحة عرض التصميم المرسل ?trial=ID)
export function TrialPreview({ d, scroller, secs }: { d: TrialData; scroller?: React.RefObject<HTMLDivElement | null>; secs?: React.MutableRefObject<Record<string, HTMLDivElement | null>> }) {
  const { heroImg, groom, bride, bgImg, msg, font, date, time, rows, theme, bg, letters } = d
  const when = date ? new Date(`${date}T${time || "19:00"}`) : null
  const valid = when && !isNaN(when.getTime())
  const dateText = valid ? when!.toLocaleDateString("ar", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""
  const timeText = valid ? when!.toLocaleTimeString("ar", { hour: "numeric", minute: "2-digit" }) : ""
  const daysLeft = valid ? Math.ceil((when!.getTime() - Date.now()) / 86400000) : null
  const fg = textOn(bg)
  const names = [groom.trim(), bride.trim()].filter(Boolean).join(" & ")
  const reg = (k: string) => (el: HTMLDivElement | null) => { if (secs) secs.current[k] = el }
  return (
    <div
      ref={scroller as any}
      className="relative overflow-y-auto overflow-x-hidden"
      style={{ width: "100%", height: "100%", background: bg, color: fg, fontFamily: `'${font}', 'Noto Naskh Arabic', serif`, direction: "rtl" }}
    >
      {/* القسم الأول */}
      <div ref={reg("hero")} className="relative flex flex-col items-center justify-end text-center px-6 pb-16" style={{ minHeight: "100%", background: heroImg ? `url("${heroImg}") center/cover` : `linear-gradient(160deg, ${theme}, ${bg})` }}>
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(0,0,0,0) 35%, rgba(0,0,0,.6))" }} />
        <div className="relative" style={{ color: "#fff", textShadow: "0 2px 12px rgba(0,0,0,.5)" }}>
          <div style={{ fontSize: 14, opacity: 0.9, letterSpacing: 1 }}>دعوة زفاف</div>
          <div style={{ fontSize: letters ? 64 : 34, fontWeight: 700, lineHeight: 1.35, marginTop: 8, letterSpacing: letters ? 6 : 0 }}>{names || (letters ? "ع & س" : "اسم العريس & اسم العروس")}</div>
          <div style={{ width: 56, height: 3, background: theme, margin: "14px auto 0", borderRadius: 2 }} />
        </div>
      </div>

      {/* القسم الثاني: خلفية + كلام */}
      <div ref={reg("msg")} className="relative flex items-center justify-center text-center px-8 py-20" style={{ minHeight: "70%", background: bgImg ? `url("${bgImg}") center/cover` : bg }}>
        {bgImg && <div className="absolute inset-0" style={{ background: "rgba(0,0,0,.35)" }} />}
        <p className="relative" style={{ fontSize: 22, lineHeight: 2, whiteSpace: "pre-wrap", color: bgImg ? "#fff" : fg, textShadow: bgImg ? "0 2px 10px rgba(0,0,0,.5)" : "none" }}>{msg}</p>
      </div>

      {/* الموعد */}
      <div ref={reg("date")} className="text-center px-6 py-14" style={{ background: bg }}>
        <div style={{ color: theme, fontWeight: 700, fontSize: 20 }}>موعد الحفل</div>
        {valid ? (
          <>
            <div style={{ fontSize: 21, marginTop: 14, lineHeight: 1.8 }}>{dateText}</div>
            <div style={{ fontSize: 18, opacity: 0.85 }}>الساعة {timeText}</div>
            <div className="inline-block mt-5 px-5 py-2 rounded-full" style={{ background: theme, color: textOn(theme), fontWeight: 700, fontSize: 15 }}>
              {daysLeft! > 0 ? `باقي ${daysLeft} يوم` : daysLeft === 0 ? "اليوم هو الموعد 🎉" : "انتهى الموعد"}
            </div>
          </>
        ) : (
          <div style={{ marginTop: 14, opacity: 0.55, fontSize: 15 }}>حددي موعد العرس من البطاقة</div>
        )}
      </div>

      {/* برنامج الحفل */}
      <div ref={reg("program")} className="px-8 pt-6 pb-20" style={{ background: bg }}>
        <div className="text-center" style={{ color: theme, fontWeight: 700, fontSize: 20, marginBottom: 22 }}>برنامج الحفل</div>
        <div className="relative pr-6">
          <div className="absolute top-2 bottom-2 right-[7px]" style={{ width: 2, background: theme, opacity: 0.5 }} />
          {rows.filter((r) => r.label.trim() || r.time.trim()).map((r) => (
            <div key={r.id} className="relative mb-6">
              <span className="absolute -right-6 top-2 w-4 h-4 rounded-full" style={{ background: theme, border: `3px solid ${bg}` }} />
              <div style={{ fontSize: 19, fontWeight: 700 }}>{r.label}</div>
              <div style={{ fontSize: 15, color: theme, fontWeight: 700 }}>{r.time}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const oneChar = (v: string) => Array.from(v.replace(/\s/g, "")).slice(0, 1).join("")

// خيار أسماء / حروف: بوضع "حروف" كل طرف يكتب حرف واحد فقط (حرفين بالمجموع، لكل حرف خانته)
export function NamesFields(p: {
  letters: boolean
  setLetters: (b: boolean) => void
  groomN: string; brideN: string; setGroomN: (s: string) => void; setBrideN: (s: string) => void
  groomL: string; brideL: string; setGroomL: (s: string) => void; setBrideL: (s: string) => void
}) {
  const seg = (on: boolean) => ({ borderColor: on ? TEAL : "#e8dccd", background: on ? "#e6f7f4" : "#fffdfa", color: INK })
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => p.setLetters(false)} className="rounded-xl border-2 py-2 text-sm font-bold" style={seg(!p.letters)}>أسماء</button>
        <button type="button" onClick={() => p.setLetters(true)} className="rounded-xl border-2 py-2 text-sm font-bold" style={seg(p.letters)}>حروف</button>
      </div>
      {p.letters ? (
        <>
          <div className="flex items-center justify-center gap-3" dir="rtl">
            <input className={inputCls} style={{ textAlign: "center", fontSize: 28, fontWeight: 700, padding: "10px 0" }} value={p.groomL} onChange={(e) => p.setGroomL(oneChar(e.target.value))} placeholder="حرف العريس" />
            <span className="text-xl font-bold text-[#8a7561]">&amp;</span>
            <input className={inputCls} style={{ textAlign: "center", fontSize: 28, fontWeight: 700, padding: "10px 0" }} value={p.brideL} onChange={(e) => p.setBrideL(oneChar(e.target.value))} placeholder="حرف العروس" />
          </div>
          <p className="text-xs text-[#8a7561]">حرف واحد لكل خانة (مثلاً: ع & س).</p>
        </>
      ) : (
        <>
          <input className={inputCls} value={p.groomN} maxLength={25} onChange={(e) => p.setGroomN(e.target.value)} placeholder="اسم العريس" />
          <input className={inputCls} value={p.brideN} maxLength={25} onChange={(e) => p.setBrideN(e.target.value)} placeholder="اسم العروس" />
        </>
      )}
    </>
  )
}

function ensureFonts() {
  const id = "try-fonts"
  if (document.getElementById(id)) return
  const l = document.createElement("link")
  l.id = id
  l.rel = "stylesheet"
  l.href = FONTS_HREF
  document.head.appendChild(l)
}

export default function TryPage() {
  const [heroImg, setHeroImg] = useState("")
  const [letters, setLetters] = useState(false)
  const [groomN, setGroomN] = useState("")
  const [brideN, setBrideN] = useState("")
  const [groomL, setGroomL] = useState("")
  const [brideL, setBrideL] = useState("")
  const groom = letters ? groomL : groomN
  const bride = letters ? brideL : brideN
  const [bgImg, setBgImg] = useState("")
  const [msg, setMsg] = useState("بقلوبٍ مفعمةٍ بالفرح، نتشرف بدعوتكم لحضور حفل زفافنا")
  const [font, setFont] = useState(FONTS[0].family)
  const [date, setDate] = useState("")
  const [time, setTime] = useState("19:00")
  const [rows, setRows] = useState<Row[]>([
    { id: 1, time: "7:00 م", label: "استقبال الضيوف" },
    { id: 2, time: "7:30 م", label: "عقد القران" },
    { id: 3, time: "9:00 م", label: "العشاء" },
  ])
  const [theme, setTheme] = useState("#D4AF37")
  const [bg, setBg] = useState("#FEFCF8")
  const [open, setOpen] = useState<string>("hero")
  const [tab, setTab] = useState<"edit" | "view">("edit")
  const [wa, setWa] = useState(defaultSiteSettings.whatsappNumberSaudi)
  const [sending, setSending] = useState(false)
  useEffect(() => { loadSiteSettings().then((x) => x?.whatsappNumberSaudi && setWa(x.whatsappNumberSaudi)).catch(() => {}) }, [])
  const sendToSama = async () => {
    if (sending) return
    setSending(true)
    try {
      const id = await saveTrialDesign({ letters, heroImg, groom, bride, bgImg, msg, font, date, time, rows, theme, bg })
      const link = `${window.location.origin}${window.location.pathname}?trial=${id}`
      const text = encodeURIComponent(`مرحباً سما 🌸\nهذا تصميم دعوتي:\n${link}`)
      window.location.href = `https://wa.me/${wa}?text=${text}`
    } catch {
      alert("تعذّر إرسال التصميم، تأكدي من الاتصال وجرّبي مرة ثانية (الصور الكبيرة قد تسبب المشكلة)")
    }
    setSending(false)
  }

  const scroller = useRef<HTMLDivElement>(null)
  const secs = useRef<Record<string, HTMLDivElement | null>>({})

  useEffect(() => {
    ensureFonts()
    document.title = "جرّب تصميم دعوتك"
  }, [])

  const toggle = (k: string) => {
    const next = open === k ? "" : k
    setOpen(next)
    if (next) {
      const map: Record<string, string> = { hero: "hero", names: "hero", msg: "msg", date: "date", program: "program", theme: "hero" }
      const el = secs.current[map[next]]
      if (el && scroller.current) scroller.current.scrollTo({ top: el.offsetTop, behavior: "smooth" })
    }
  }

  const pick = async (f: File | undefined, set: (s: string) => void) => {
    if (!f) return
    try {
      set(await fileToDataUrl(f))
    } catch {
      alert("تعذّر قراءة الصورة، جرّبي صورة ثانية")
    }
  }

  // تاريخ العرس
  const when = date ? new Date(`${date}T${time || "19:00"}`) : null
  const valid = when && !isNaN(when.getTime())
  const dateText = valid ? when!.toLocaleDateString("ar", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""
  const timeText = valid ? when!.toLocaleTimeString("ar", { hour: "numeric", minute: "2-digit" }) : ""
  const daysLeft = valid ? Math.ceil((when!.getTime() - Date.now()) / 86400000) : null

  const fg = textOn(bg)
  const names = [groom.trim(), bride.trim()].filter(Boolean).join(" & ")

  // ---------- واجهة البطاقات ----------
  const filled: Record<string, boolean> = {
    hero: !!heroImg,
    names: !!(groom.trim() && bride.trim()),
    msg: !!msg.trim(),
    date: !!valid,
    program: rows.some((r) => r.label.trim()),
    theme: true,
  }
  const preview = <TrialPreview d={{ letters, heroImg, groom, bride, bgImg, msg, font, date, time, rows, theme, bg }} scroller={scroller} secs={secs} />

  const form = (
    <div className="flex flex-col gap-3">
      <Card k="hero" open={open} done={filled.hero} onToggle={toggle} title="صورة القسم الأول" sub={heroImg ? "تم اختيار صورة" : "الصورة اللي تظهر أول شي"}>
        <ImagePick value={heroImg} onPick={(f) => pick(f, setHeroImg)} onClear={() => setHeroImg("")} label="📷 اختاري صورة" />
        <p className="text-xs text-[#8a7561]">يفضّل صورة طولية (9:16).</p>
      </Card>

      <Card k="names" open={open} done={filled.names} onToggle={toggle} title="أسماء العرسان" sub={names || (letters ? "حرف العريس · حرف العروس" : "اسم العريس · اسم العروس")}>
        <NamesFields letters={letters} setLetters={setLetters} groomN={groomN} brideN={brideN} setGroomN={setGroomN} setBrideN={setBrideN} groomL={groomL} brideL={brideL} setGroomL={setGroomL} setBrideL={setBrideL} />
      </Card>

      <Card k="msg" open={open} done={filled.msg} onToggle={toggle} title="خلفية القسم الثاني والكلام" sub={msg.slice(0, 40)}>
        <ImagePick value={bgImg} onPick={(f) => pick(f, setBgImg)} onClear={() => setBgImg("")} label="🖼️ خلفية (اختياري)" />
        <textarea className={inputCls} rows={4} maxLength={220} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="اكتبي الكلام اللي تبينه" />
        <div className="text-xs font-bold text-[#8a7561]">الخط</div>
        <div className="grid grid-cols-2 gap-2">
          {FONTS.map((f) => (
            <button
              key={f.family}
              type="button"
              onClick={() => setFont(f.family)}
              className="rounded-xl border-2 py-2 text-lg"
              style={{ fontFamily: `'${f.family}'`, borderColor: font === f.family ? TEAL : "#e8dccd", background: font === f.family ? "#e6f7f4" : "#fffdfa", color: INK }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </Card>

      <Card k="date" open={open} done={filled.date} onToggle={toggle} title="موعد العرس" sub={valid ? `${dateText} · ${timeText}` : "حددي التاريخ والوقت"}>
        <label className="text-xs font-bold text-[#8a7561]">التاريخ</label>
        <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        <label className="text-xs font-bold text-[#8a7561]">الوقت</label>
        <input type="time" className={inputCls} value={time} onChange={(e) => setTime(e.target.value)} />
      </Card>

      <Card k="program" open={open} done={filled.program} onToggle={toggle} title="برنامج الحفل" sub={`${rows.filter((r) => r.label.trim()).length} عناصر`}>
        {rows.map((r) => (
          <div key={r.id} className="flex items-center gap-2">
            <input className={inputCls} style={{ width: 96, flexShrink: 0 }} value={r.time} maxLength={12} placeholder="الوقت" onChange={(e) => setRows((l) => l.map((x) => (x.id === r.id ? { ...x, time: e.target.value } : x)))} />
            <input className={inputCls} value={r.label} maxLength={30} placeholder="الفقرة" onChange={(e) => setRows((l) => l.map((x) => (x.id === r.id ? { ...x, label: e.target.value } : x)))} />
            <button type="button" aria-label="حذف" onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))} className="text-red-400 text-lg px-1">✕</button>
          </div>
        ))}
        {rows.length < 8 && (
          <button type="button" onClick={() => setRows((l) => [...l, { id: Date.now(), time: "", label: "" }])} className="rounded-xl border-2 border-dashed border-[#e0cfb8] py-2.5 text-sm font-bold text-[#8a6a1f]">
            + إضافة فقرة
          </button>
        )}
      </Card>

      <Card k="theme" open={open} done={filled.theme} onToggle={toggle} title="ألوان الثيم" sub="لون الثيم والخلفية">
        <div className="text-xs font-bold text-[#8a7561]">لون الثيم</div>
        <Swatches list={THEME_PRESETS} value={theme} onChange={setTheme} />
        <div className="text-xs font-bold text-[#8a7561] mt-1">لون الخلفية</div>
        <Swatches list={BG_PRESETS} value={bg} onChange={setBg} />
      </Card>
    </div>
  )

  return (
    <div dir="rtl" className="min-h-screen" style={{ background: "#fdf8f2", fontFamily: "Tajawal, 'Noto Sans Arabic', sans-serif" }}>
      <div className="max-w-5xl mx-auto px-4 py-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold" style={{ color: INK }}>جرّبي تصميم دعوتك</h1>
            <p className="text-xs text-[#8a7561]">عدّلي وشوفي النتيجة مباشرة — التعديل هنا تجربة، ويتحفظ فقط لما ترسلينه لسما</p>
          </div>
          <a href={window.location.pathname} className="text-xs font-bold text-[#8a6a1f] underline">الرئيسية</a>
        </div>

        {/* تبويبات للجوال */}
        <div className="lg:hidden flex gap-2 mb-4">
          {(["edit", "view"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className="flex-1 rounded-full py-2.5 text-sm font-bold" style={{ background: tab === t ? TEAL : "#fff", color: tab === t ? "#fff" : INK, border: "1px solid #f0e6dc" }}>
              {t === "edit" ? "✏️ التعديل" : "👀 المعاينة"}
            </button>
          ))}
        </div>

        <div className="flex flex-col lg:flex-row-reverse gap-6 lg:items-start">
          <div className={`flex-1 ${tab === "edit" ? "" : "hidden lg:block"}`}>
            {form}
            <button type="button" onClick={sendToSama} disabled={sending} className="mt-4 w-full rounded-2xl py-3.5 text-base font-bold text-white shadow-md disabled:opacity-60" style={{ background: "#25D366" }}>
              {sending ? "جارٍ الإرسال..." : "💬 أرسل إلى سما في الواتساب"}
            </button>
            <p className="mt-2 text-center text-xs text-[#8a7561]">يوصل لسما رابط دعوتك كاملة، ويتحذف التصميم تلقائياً بعد 3 أيام.</p>
          </div>
          <div className={`${tab === "view" ? "flex" : "hidden"} lg:flex justify-center lg:sticky lg:top-5`}>
            <div className="rounded-[34px] p-2 bg-white shadow-xl border border-[#f0e6dc]">
              <div className="rounded-[28px] overflow-hidden" style={{ width: "min(88vw, 340px)", height: "min(76vh, 640px)" }}>{preview}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// عرض تصميم أرسله زبون (?trial=ID) — للقراءة فقط
export function TrialView({ id }: { id: string }) {
  const [d, setD] = useState<TrialData | null | undefined>(undefined)
  useEffect(() => {
    ensureFonts()
    loadTrialDesign(id).then(setD).catch(() => setD(null))
  }, [id])
  if (d === undefined) return <div dir="rtl" className="min-h-screen flex items-center justify-center text-sm text-[#8a7561]">...جارٍ التحميل</div>
  if (!d) return <div dir="rtl" className="min-h-screen flex items-center justify-center text-center p-6 text-[#8a7561]">انتهت صلاحية هذا التصميم أو الرابط غير صحيح</div>
  return (
    <div style={{ minHeight: "100dvh", background: "#14110f", display: "flex", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 430, height: "100dvh" }}>
        <TrialPreview d={d} />
      </div>
    </div>
  )
}
