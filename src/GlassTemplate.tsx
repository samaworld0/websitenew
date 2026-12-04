import { useEffect, useRef, useState, type ReactNode } from "react"
import type { Invitation, TextStyle, CustomFont } from "./types"
import { submitRSVP, uploadMedia } from "./backend"
import { isQrEnabled, registerRsvpQr, RsvpQrCard } from "./rsvpQr"
import {
  EditModeProvider,
  DeselectSurface,
  EditableText,
  EditableBackground,
  EditPanel,
  BackgroundsMenu,
} from "./LiveEditor"

// ─── قالب "زجاج" (wisal4): شاشة أولى بشعار داخل زجاج ناعم → ضغطة تشق الشاشة
// نصفين (يمين/يسار) → القسم الأول → شريط أيقونات زجاجي بالنص (صوت، موقع،
// تأكيد حضور، تواصل). الصور الحالية مؤقتة وتتغير من التصميم المباشر.
// ───────────────────────────────────────────────────────────────────────────

const EASE = "cubic-bezier(.65,.02,.2,1)"
const SOFT = "cubic-bezier(.22,.61,.36,1)"
const GOLD = "#C9971C"
const PLACEHOLDER_BG = "/images/hero-bg.jpg"

const fieldOff = (inv: any, k: string) => !!inv?.textStyles?.[`field-off-${k}`]?.hidden

async function uploadDesignImage(file: File): Promise<string> {
  const res = await uploadMedia(file, "design-uploads")
  if (!res.success || !res.url) throw new Error(res.error || "تعذر رفع الملف، حاول مرة أخرى")
  return res.url
}

function normalizeUrl(url: string | undefined, fallback: string) {
  const t = (url ?? "").trim()
  if (!t) return fallback
  return /^https?:\/\//i.test(t) ? t : `https://${t}`
}

const DEFAULT_SCHEDULE = [
  { label: "استقبال الضيوف", time: "٧:٠٠ مساءً" },
  { label: "عقد القران", time: "٧:٣٠ مساءً" },
  { label: "العشاء", time: "٩:٠٠ مساءً" },
]

// ── أيقونات ──
const ico = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const
const PhoneIcon = () => (
  <svg {...ico}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></svg>
)
const MusicIcon = () => (
  <svg {...ico}><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>
)
const MuteIcon = () => (
  <svg {...ico}><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /><path d="M3 3l18 18" /></svg>
)
const PinIcon = () => (
  <svg {...ico}><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
)
const HeartIcon = () => (
  <svg {...ico}><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" /></svg>
)

// بطاقة تظهر بسلاسة لما تدخل الشاشة وتختفي لما تطلع منها، وتعيد الظهور كل مرة
function InViewCard({ id, active, always, style, children, flush }: { id: string; active: boolean; always: boolean; style: React.CSSProperties; children: ReactNode; flush?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.3 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const show = always || (active && inView)
  return (
    <div ref={ref} className="w-full max-w-[360px] flex justify-center" style={{ pointerEvents: "auto" }}>
      <EditableBackground
        id={id}
        className={"w-full rounded-[32px] text-center" + (flush ? "" : " px-7 py-10")}
        style={{
          ...style,
          opacity: show ? 1 : 0,
          transform: show ? "translate3d(0,0,0) scale(1)" : "translate3d(0,48px,0) scale(.96)",
          filter: show ? "blur(0)" : "blur(10px)",
          transition: `opacity 1.1s ${SOFT}, transform 1.2s ${SOFT}, filter 1.1s ${SOFT}`,
          willChange: "opacity, transform",
        }}
      >
        {children}
      </EditableBackground>
    </div>
  )
}

export default function GlassTemplateView({
  inv,
  editable = false,
  onStylesChange,
  customFonts = [],
  skipIntro = false,
  scrollBg = false,
}: {
  inv: Invitation
  editable?: boolean
  onStylesChange?: (styles: Record<string, TextStyle>) => void
  customFonts?: CustomFont[]
  skipIntro?: boolean
  scrollBg?: boolean
}) {
  const startRemoved = !!inv.textStyles?.["start-screen-removed"]?.hidden && !editable
  const startsOpen = skipIntro || startRemoved
  // closed → splitting (النصفين ينفتحون) → open
  const [phase, setPhase] = useState<"closed" | "splitting" | "open">(startsOpen ? "open" : "closed")
  const [playing, setPlaying] = useState(false)
  const [sheet, setSheet] = useState(false)
  const audioRef = useRef<HTMLAudioElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const bg = inv.heroBg || PLACEHOLDER_BG

  const tryPlay = () => {
    const a = audioRef.current
    if (!a) return
    a.volume = 0.0
    a.play()
      .then(() => {
        setPlaying(true)
        // دخول الصوت تدريجياً (ناعم)
        let v = 0
        const iv = setInterval(() => {
          v = Math.min(1, v + 0.08)
          a.volume = v
          if (v >= 1) clearInterval(iv)
        }, 90)
      })
      .catch(() => {})
  }

  const openDoor = () => {
    if (phase !== "closed") return
    setPhase("splitting")
    tryPlay()
    timer.current = setTimeout(() => setPhase("open"), 1900)
  }
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  // بدون شاشة بداية: أول لمسة تشغّل الموسيقى
  useEffect(() => {
    if (!(startsOpen && !editable)) return
    const h = () => tryPlay()
    window.addEventListener("pointerdown", h, { once: true })
    return () => window.removeEventListener("pointerdown", h)
  }, [])

  const toggleMusic = () => {
    const a = audioRef.current
    if (!a) return
    if (a.paused) {
      a.volume = 1
      a.play().then(() => setPlaying(true)).catch(() => {})
    } else {
      a.pause()
      setPlaying(false)
    }
  }

  // ── العداد التنازلي ──
  const calc = () => {
    if (!inv.eventDateTime) return { d: 0, h: 0, m: 0, s: 0 }
    const diff = new Date(inv.eventDateTime).getTime() - Date.now()
    if (isNaN(diff) || diff <= 0) return { d: 0, h: 0, m: 0, s: 0 }
    return {
      d: Math.floor(diff / 864e5),
      h: Math.floor((diff / 36e5) % 24),
      m: Math.floor((diff / 6e4) % 60),
      s: Math.floor((diff / 1e3) % 60),
    }
  }
  const [left, setLeft] = useState(calc)
  useEffect(() => {
    const t = setInterval(() => setLeft(calc()), 1000)
    return () => clearInterval(t)
  }, [inv.eventDateTime])

  // ── تأكيد الحضور ──
  const [attendance, setAttendance] = useState("نعم")
  const [companions, setCompanions] = useState(0)
  const [guestName, setGuestName] = useState("")
  const [guestNote, setGuestNote] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const [qrId, setQrId] = useState<string | null>(null)
  const [qrFull, setQrFull] = useState(false)
  const [qrDup, setQrDup] = useState(false)
  const [busy, setBusy] = useState(false)
  const noCompanions = !!inv.textStyles?.["rsvp-companions"]?.hidden
  const maxComp = Math.max(0, Math.min(20, inv.textStyles?.["rsvp-companions"]?.max ?? 20))
  const compValue = noCompanions ? 0 : Math.min(companions, maxComp)

  const handleRSVP = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      setQrFull(false)
      setQrDup(false)
      if (!editable && isQrEnabled(inv) && attendance === "نعم" && guestName.trim()) {
        const r = await registerRsvpQr(inv, guestName, attendance, compValue, guestNote)
        if (r.full) return setQrFull(true)
        if (r.dup) return setQrDup(true)
        if (r.existing && r.id) {
          if (r.name) setGuestName(r.name)
          setQrId(r.id)
          setSubmitted(true)
          return
        }
        if (r.id) setQrId(r.id)
      }
      if (inv.sheetId) {
        const res = await submitRSVP({
          sheetId: inv.sheetId,
          name: guestName,
          attendance,
          companions: compValue,
          message: guestNote,
        })
        if (!res.success) console.error("فشل إرسال تأكيد الحضور للشيت")
      }
      setSubmitted(true)
    } finally {
      setBusy(false)
    }
  }

  const phone = (inv.textStyles?.["contact-phone"] as any)?.text?.replace(/[^\d+]/g, "") || ""
  const contactHref = phone ? `https://wa.me/${phone.replace(/^\+/, "").replace(/^00/, "")}` : ""
  const schedule = inv.schedule && inv.schedule.length ? inv.schedule : DEFAULT_SCHEDULE
  const showMapBtn = !fieldOff(inv, "mapUrl")

  // ── ستايلات مشتركة ──
  const glass: React.CSSProperties = {
    background: "rgba(255,255,255,.22)",
    backdropFilter: "blur(18px) saturate(1.25)",
    WebkitBackdropFilter: "blur(18px) saturate(1.25)",
    border: "1px solid rgba(255,255,255,.45)",
    boxShadow: "0 10px 40px rgba(60,30,20,.12), inset 0 1px 0 rgba(255,255,255,.5)",
  }
  const sectionStyle = (img: string): React.CSSProperties => ({
    backgroundImage: `url("${img}")`,
    backgroundSize: "cover",
    backgroundPosition: "center",
  })
  const sectionCls = "relative w-full min-h-dvh flex items-center justify-center px-6 py-24"
  const reveal = (i = 0): React.CSSProperties =>
    phase === "open"
      ? { animation: `glassIn 1.1s ${SOFT} ${0.15 + i * 0.12}s both` }
      : { opacity: 0 }

  const card = (id: string, children: ReactNode) => (
    <InViewCard id={id} active={phase === "open"} always={editable} style={{ ...glass, background: "rgba(255,250,244,.58)" }}>
      {children}
    </InViewCard>
  )

  const halfBg = (side: "left" | "right"): React.CSSProperties => ({
    position: "absolute",
    top: 0,
    bottom: 0,
    width: "200%",
    [side]: 0,
    ...sectionStyle(bg),
    filter: "blur(7px) saturate(1.05)",
    transform: "scale(1.04)",
  })

  // ── بطاقة التقويم + زر "احفظ الموعد" ──
  const evDate = inv.eventDateTime ? new Date(inv.eventDateTime) : null
  const validDate = !!evDate && !isNaN(evDate.getTime())
  const pad = (n: number) => String(n).padStart(2, "0")
  const saveToCalendar = () => {
    if (!evDate || !validDate) return
    const f = (d: Date) =>
      `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`
    const end = new Date(evDate.getTime() + 4 * 36e5)
    const esc = (t: string) => t.replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n")
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//samainvite//AR",
      "BEGIN:VEVENT",
      `UID:${inv.id}-${evDate.getTime()}@samainvite.com`,
      `DTSTAMP:${f(new Date())}`,
      `DTSTART:${f(evDate)}`,
      `DTEND:${f(end)}`,
      `SUMMARY:${esc(`حفل زفاف ${inv.groom || ""} & ${inv.bride || ""}`.trim())}`,
      `LOCATION:${esc([inv.venue, inv.city].filter(Boolean).join(" - "))}`,
      inv.mapUrl ? `DESCRIPTION:${esc(inv.mapUrl)}` : "",
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .filter(Boolean)
      .join("\r\n")
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = "wedding.ics"
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  const calBlock =
    validDate && evDate ? (
      <>
        <InViewCard id="bg-glass-card-date" active={phase === "open"} always={editable} style={{ ...glass, background: "rgba(255,250,244,.5)", padding: 0, overflow: "hidden", maxWidth: 300 }} flush>
          <div style={{ background: "#474745", color: "#fff", borderRadius: "32px 32px 0 0", padding: "10px 0", fontWeight: 700, fontSize: 18, letterSpacing: 1, position: "relative" }}>
            <span style={{ position: "absolute", top: 8, left: 14, width: 9, height: 9, borderRadius: 99, background: "rgba(255,255,255,.65)" }} />
            <span style={{ position: "absolute", top: 8, right: 14, width: 9, height: 9, borderRadius: 99, background: "rgba(255,255,255,.65)" }} />
            <EditableText id="glass-cal-month" as="span">{evDate.toLocaleString("en-US", { month: "long" })}</EditableText>
          </div>
          <div className="py-5 px-4" style={{ color: "#474745" }}>
            <EditableText id="glass-cal-day" as="div" className="font-bold leading-none" style={{ fontSize: 84 }}>{pad(evDate.getDate())}</EditableText>
            <EditableText id="glass-cal-weekday" as="div" className="text-[13px] mt-2">{`${evDate.toLocaleString("en-US", { weekday: "long" })} · ${evDate.getFullYear()}`}</EditableText>
            <div className="mx-auto my-3 h-px w-20 bg-black/15" />
            <EditableText id="glass-cal-time" as="div" className="text-xl font-medium">{`${evDate.getHours() >= 12 ? "PM" : "AM"} ${evDate.getHours() % 12 || 12}:${pad(evDate.getMinutes())}`}</EditableText>
          </div>
        </InViewCard>
        <div style={{ pointerEvents: "auto" }}>
          <button
            type="button"
            onClick={saveToCalendar}
            className="flex items-center gap-2 rounded-full px-8 py-3 text-[15px] active:scale-95 transition"
            style={{ ...glass, background: "rgba(255,250,244,.45)", color: "#3d2f27", cursor: "pointer" }}
          >
            <EditableText id="glass-save-date" as="span">احفظ الموعد</EditableText>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
          </button>
        </div>
      </>
    ) : null

  const closedUi = phase !== "open" && (
    <div
      className="absolute inset-0 z-40 overflow-hidden"
      style={{ direction: "ltr", pointerEvents: phase === "closed" ? "auto" : "none" }}
      onClick={openDoor}
    >
      {/* نصف يسار */}
      <div
        className="absolute top-0 bottom-0 left-0 overflow-hidden"
        style={{
          width: "50%",
          transform: phase === "splitting" ? "translate3d(-101%,0,0)" : "translate3d(0,0,0)",
          transition: `transform 1.5s ${EASE} .35s`,
          willChange: "transform",
          boxShadow: phase === "splitting" ? "8px 0 40px rgba(0,0,0,.25)" : "none",
        }}
      >
        <div style={halfBg("left")} />
        <div className="absolute inset-0" style={{ background: "rgba(255,248,238,.18)" }} />
      </div>
      {/* نصف يمين */}
      <div
        className="absolute top-0 bottom-0 right-0 overflow-hidden"
        style={{
          width: "50%",
          transform: phase === "splitting" ? "translate3d(101%,0,0)" : "translate3d(0,0,0)",
          transition: `transform 1.5s ${EASE} .35s`,
          willChange: "transform",
          boxShadow: phase === "splitting" ? "-8px 0 40px rgba(0,0,0,.25)" : "none",
        }}
      >
        <div style={halfBg("right")} />
        <div className="absolute inset-0" style={{ background: "rgba(255,248,238,.18)" }} />
      </div>

      {/* لوح زجاج كبير + اللوقو */}
      <div
        className="absolute inset-0 flex items-center justify-center"
        style={{
          opacity: phase === "splitting" ? 0 : 1,
          transform: phase === "splitting" ? "scale(.86)" : "scale(1)",
          transition: `opacity .7s ${SOFT}, transform .9s ${SOFT}`,
          direction: "rtl",
        }}
      >
        <EditableBackground
          id="bg-glass-logo"
          className="relative rounded-full flex flex-col items-center justify-center text-center overflow-hidden"
          style={{
            width: 168,
            height: 168,
            ...glass,
            background: "rgba(250,232,210,.78)",
            border: "none",
            boxShadow: "0 16px 36px rgba(40,20,10,.32), 0 4px 10px rgba(40,20,10,.14)",
          }}
        >
          <div style={{ color: "#4a3a30", lineHeight: 1.5 }}>
            <EditableText id="glass-logo-a" as="div" className="text-xl font-bold">{inv.groom || "العريس"}</EditableText>
            <EditableText id="glass-logo-amp" as="div" className="text-sm opacity-70">&amp;</EditableText>
            <EditableText id="glass-logo-b" as="div" className="text-xl font-bold">{inv.bride || "العروس"}</EditableText>
            <EditableText id="glass-logo-open" as="div" className="text-[11px] mt-1 tracking-widest opacity-60">Open</EditableText>
          </div>
        </EditableBackground>
      </div>
    </div>
  )

  const dockBtn = (
    label: string,
    icon: ReactNode,
    onClick?: () => void,
    href?: string,
    big = false,
  ) => {
    const style: React.CSSProperties = {
      width: big ? 64 : 52,
      height: big ? 64 : 52,
      borderRadius: 999,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      color: big ? "#fff" : "#5a463a",
      background: big ? "linear-gradient(135deg,#e7a7a7,#c9776f)" : "rgba(255,255,255,.35)",
      boxShadow: big ? "0 8px 24px rgba(201,119,111,.55)" : "none",
      transform: big ? "translateY(-8px)" : "none",
      transition: `transform .5s ${SOFT}, background .4s`,
      cursor: "pointer",
      border: "none",
    }
    const inner = (
      <span className="flex flex-col items-center gap-1" style={{ width: 64 }}>
        <span style={style} className="active:scale-90">{icon}</span>
        <span style={{ fontSize: 10.5, color: "#4a3a30", marginTop: big ? -2 : 0 }}>{label}</span>
      </span>
    )
    return href ? (
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label}>{inner}</a>
    ) : (
      <button type="button" onClick={onClick} aria-label={label}>{inner}</button>
    )
  }

  const dock = (phase === "open" || editable) && (
    <div
      className="fixed left-1/2 z-30"
      style={{
        bottom: 18,
        transform: `translate(-50%, ${phase === "open" ? 0 : 140}px)`,
        opacity: phase === "open" ? 1 : 0,
        transition: `transform 1.2s ${SOFT} .5s, opacity 1s ${SOFT} .5s`,
      }}
    >
      <EditableBackground
        id="bg-glass-dock"
        className="flex items-end justify-center gap-1 px-3 pt-3 pb-2 rounded-[34px]"
        style={{ ...glass, background: "rgba(255,255,255,.32)" }}
      >
        {(contactHref || editable) && dockBtn("تواصل", <PhoneIcon />, undefined, contactHref || undefined)}
        {dockBtn(playing ? "الصوت" : "صامت", playing ? <MusicIcon /> : <MuteIcon />, toggleMusic)}
        {dockBtn("تأكيد الحضور", <HeartIcon />, () => setSheet(true), undefined, true)}
        {showMapBtn && dockBtn("الموقع", <PinIcon />, undefined, normalizeUrl(inv.mapUrl, "https://maps.google.com"))}
      </EditableBackground>
    </div>
  )

  const inputCls =
    "w-full rounded-2xl px-4 py-3 text-[15px] outline-none bg-white/55 border border-white/70 text-[#3d2f27] placeholder:text-[#3d2f27]/40 focus:bg-white/80 transition"

  const sheetUi = (
    <div
      className="fixed inset-0 z-50"
      style={{ pointerEvents: sheet ? "auto" : "none" }}
    >
      <div
        className="absolute inset-0"
        onClick={() => setSheet(false)}
        style={{
          background: "rgba(30,15,10,.35)",
          backdropFilter: sheet ? "blur(6px)" : "blur(0px)",
          WebkitBackdropFilter: sheet ? "blur(6px)" : "blur(0px)",
          opacity: sheet ? 1 : 0,
          transition: `opacity .6s ${SOFT}, backdrop-filter .6s ${SOFT}`,
        }}
      />
      <div
        className="absolute left-0 right-0 bottom-0 mx-auto max-w-[460px] rounded-t-[34px] px-6 pt-5 pb-8 max-h-[88dvh] overflow-y-auto"
        dir="rtl"
        style={{
          ...glass,
          background: "rgba(255,250,244,.78)",
          backdropFilter: "blur(28px) saturate(1.3)",
          WebkitBackdropFilter: "blur(28px) saturate(1.3)",
          transform: sheet ? "translateY(0)" : "translateY(105%)",
          transition: `transform .9s ${SOFT}`,
          color: "#3d2f27",
        }}
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-black/15" />
        {submitted ? (
          <div className="text-center py-4">
            <EditableText id="glass-rsvp-thanks" as="h3" className="text-2xl font-bold mb-2" style={{ color: GOLD }}>
              شكراً لتأكيدكم
            </EditableText>
            <EditableText id="glass-rsvp-thanks-sub" as="p" className="text-sm opacity-75 mb-4">
              تم استلام ردّكم، يسعدنا حضوركم
            </EditableText>
            {qrId && <RsvpQrCard inv={inv} qrId={qrId} name={guestName} />}
            <button type="button" onClick={() => setSheet(false)} className="mt-5 px-8 py-2.5 rounded-full text-sm font-bold" style={{ background: "rgba(0,0,0,.07)" }}>
              إغلاق
            </button>
          </div>
        ) : (
          <form onSubmit={handleRSVP} className="flex flex-col gap-4">
            <EditableText id="glass-rsvp-title" as="h3" className="text-2xl font-bold text-center" style={{ color: GOLD }}>
              تأكيد الحضور
            </EditableText>
            {qrFull && (
              <p className="text-center text-sm font-bold text-red-600 bg-red-50 rounded-xl py-3 px-4">
                <EditableText id="rsvp-qr-full-message">عذراً، اكتمل عدد الباركودات المتاحة لهذه الدعوة.</EditableText>
              </p>
            )}
            {qrDup && (
              <p className="text-center text-sm font-bold text-red-600 bg-red-50 rounded-xl py-3 px-4">
                <EditableText id="rsvp-qr-dup-message">سبق وسجّلت حضورك من هذا الجهاز، ولا يمكن إنشاء باركود ثاني.</EditableText>
              </p>
            )}
            <input
              className={inputCls}
              required
              placeholder="الاسم الكريم"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-3">
              {["نعم", "لا"].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAttendance(v)}
                  className="rounded-2xl py-3 text-[15px] font-bold transition"
                  style={{
                    background: attendance === v ? "linear-gradient(135deg,#e7a7a7,#c9776f)" : "rgba(255,255,255,.55)",
                    color: attendance === v ? "#fff" : "#3d2f27",
                    border: "1px solid rgba(255,255,255,.7)",
                  }}
                >
                  {v === "نعم" ? "سأحضر" : "اعتذر"}
                </button>
              ))}
            </div>
            {!noCompanions && attendance === "نعم" && (
              <div className="flex items-center justify-between rounded-2xl px-4 py-2.5 bg-white/55 border border-white/70">
                <span className="text-[15px]">عدد المرافقين</span>
                <div className="flex items-center gap-4">
                  <button type="button" className="h-9 w-9 rounded-full bg-white/80 text-xl" onClick={() => setCompanions(Math.max(0, companions - 1))}>−</button>
                  <span className="w-5 text-center font-bold">{compValue}</span>
                  <button type="button" className="h-9 w-9 rounded-full bg-white/80 text-xl" onClick={() => setCompanions(Math.min(maxComp, companions + 1))}>+</button>
                </div>
              </div>
            )}
            <textarea
              className={inputCls}
              rows={2}
              placeholder="رسالة (اختياري)"
              value={guestNote}
              onChange={(e) => setGuestNote(e.target.value)}
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-2xl py-3.5 text-base font-bold text-white disabled:opacity-60 transition active:scale-[.98]"
              style={{ background: "linear-gradient(135deg,#d9a24a,#b9801a)", boxShadow: "0 8px 22px rgba(185,128,26,.4)" }}
            >
              {busy ? "جارٍ الإرسال..." : "إرسال التأكيد"}
            </button>
          </form>
        )}
      </div>
    </div>
  )

  return (
    <EditModeProvider
      editable={editable}
      initialStyles={inv.textStyles || {}}
      onStylesChange={onStylesChange}
      onUploadImage={uploadDesignImage}
      customFonts={customFonts}
    >
      <DeselectSurface>
        <div dir="rtl" className="relative h-full w-full overflow-hidden text-[#3d2f27]" style={{ background: "#efe2d3", fontFamily: "Tajawal, sans-serif" }}>
          <style>{`
            @import url('https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@400;700&family=Tajawal:wght@300;400;500;700&display=swap');
            @keyframes glassIn { 0% { opacity:0; transform: translate3d(0,26px,0) scale(.98); filter: blur(8px) } 100% { opacity:1; transform:none; filter: blur(0) } }
            @keyframes glassFloat { 0%,100% { transform: translate3d(0,0,0) } 50% { transform: translate3d(0,-8px,0) } }
            @keyframes glassPulse { 0%,100% { box-shadow: 0 10px 40px rgba(60,30,20,.15), 0 0 0 0 rgba(255,255,255,.5) } 50% { box-shadow: 0 10px 40px rgba(60,30,20,.15), 0 0 0 18px rgba(255,255,255,0) } }
            .glass-scroll { scroll-behavior: smooth; -webkit-overflow-scrolling: touch; overscroll-behavior-y: contain; }
            .glass-scroll::-webkit-scrollbar { display: none }
            .ruqaa { font-family: 'Aref Ruqaa', serif }
          `}</style>

          <audio ref={audioRef} src={inv.musicUrl || "/music/background.mp3"} loop preload="auto" />

          <div className="absolute inset-0 overflow-y-auto overflow-x-hidden glass-scroll z-10" style={{ scrollSnapType: "none" }}>
            {scrollBg ? (
              /* القالب 5: خلفية وحدة طويلة تتحرك مع السكرول */
              <EditableBackground
                id="bg-glass-page"
                className="w-full"
                style={{ minHeight: "300dvh", ...sectionStyle(bg), backgroundPosition: "top center" }}
              >
            <div className={sectionCls} >
              {card("bg-glass-card-hero",
                <>
                  <EditableText id="glass-hero-title" as="h1" className="ruqaa text-6xl leading-tight mb-5" style={{ color: GOLD }}>
                    تتشرف
                  </EditableText>
                  <EditableText id="glass-hero-families" as="p" className="text-lg mb-5">
                    {inv.groomFamily && inv.brideFamily ? `${inv.groomFamily} & ${inv.brideFamily}` : inv.subtitle || "أسرة العريس & أسرة العروس"}
                  </EditableText>
                  <EditableText id="glass-hero-invite" as="p" className="text-[15px] leading-8 opacity-85 mb-4">
                    بدعوتكم لحضور حفل زفاف أبنائهما
                  </EditableText>
                  {!fieldOff(inv, "verse") && inv.verse && (
                    <EditableText id="glass-hero-verse" as="p" className="text-sm leading-8 opacity-75 mb-4 whitespace-pre-line">
                      {inv.verse}
                    </EditableText>
                  )}
                  <EditableText id="glass-hero-names" as="p" className="text-xl font-bold mt-2">
                    {`${inv.groom || "العريس"} & ${inv.bride || "العروس"}`}
                  </EditableText>
                  {(inv.date || inv.time) && (
                    <EditableText id="glass-hero-date" as="p" className="text-sm opacity-70 mt-3">
                      {[inv.date, inv.time].filter(Boolean).join(" — ")}
                    </EditableText>
                  )}
                </>,
              )}
            </div>

            {/* العداد */}
            {!fieldOff(inv, "eventDateTime") && (
              <div className={sectionCls + " flex-col gap-6"} >
                {calBlock}
                {card("bg-glass-card-count",
                  <>
                    <EditableText id="glass-count-title" as="h2" className="ruqaa text-4xl mb-7" style={{ color: GOLD }}>
                      باقي على فرحنا
                    </EditableText>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        [left.d, "يوم"],
                        [left.h, "ساعة"],
                        [left.m, "دقيقة"],
                        [left.s, "ثانية"],
                      ].map(([n, l]) => (
                        <div key={l as string} className="rounded-2xl py-3" style={{ background: "rgba(255,255,255,.4)" }}>
                          <div className="text-2xl font-bold tabular-nums">{n}</div>
                          <div className="text-[11px] opacity-70">{l}</div>
                        </div>
                      ))}
                    </div>
                  </>,
                )}
              </div>
            )}

            {/* برنامج الحفل والمكان */}
            <div className={sectionCls} >
              {card("bg-glass-card-program",
                <>
                  <EditableText id="glass-program-title" as="h2" className="ruqaa text-4xl mb-7" style={{ color: GOLD }}>
                    برنامج الحفل
                  </EditableText>
                  <div className="flex flex-col gap-4 text-right">
                    {schedule.map((s, i) => (
                      <div key={i} className="flex items-center justify-between gap-3 border-b border-white/50 pb-3 last:border-0">
                        <EditableText id={`schedule-item-${i}-label`} as="span" className="text-[15px] font-medium">{s.label}</EditableText>
                        <EditableText id={`schedule-item-${i}-time`} as="span" className="text-sm opacity-70">{s.time}</EditableText>
                      </div>
                    ))}
                  </div>
                  {!fieldOff(inv, "venue") && (inv.venue || inv.city) && (
                    <div className="mt-7">
                      <EditableText id="glass-venue-name" as="p" className="text-lg font-bold">{inv.venue}</EditableText>
                      <EditableText id="glass-venue-city" as="p" className="text-sm opacity-70 mt-1">{inv.city}</EditableText>
                    </div>
                  )}
                </>,
              )}
            </div>
              </EditableBackground>
            ) : (
              <>
                {/* خلفية واحدة ثابتة بدون أقسام، والبطاقات تمرّ فوقها بنفس الطول */}
                <EditableBackground
                  id="bg-glass-page"
                  position="sticky"
                  className="top-0 w-full z-0"
                  style={{ height: "100dvh", ...sectionStyle(bg) }}
                />
                <div className="relative z-10" style={{ marginTop: "-100dvh", pointerEvents: "none" }}>
            <div className={sectionCls} style={{ pointerEvents: "none" }}>
              {card("bg-glass-card-hero",
                <>
                  <EditableText id="glass-hero-title" as="h1" className="ruqaa text-6xl leading-tight mb-5" style={{ color: GOLD }}>
                    تتشرف
                  </EditableText>
                  <EditableText id="glass-hero-families" as="p" className="text-lg mb-5">
                    {inv.groomFamily && inv.brideFamily ? `${inv.groomFamily} & ${inv.brideFamily}` : inv.subtitle || "أسرة العريس & أسرة العروس"}
                  </EditableText>
                  <EditableText id="glass-hero-invite" as="p" className="text-[15px] leading-8 opacity-85 mb-4">
                    بدعوتكم لحضور حفل زفاف أبنائهما
                  </EditableText>
                  {!fieldOff(inv, "verse") && inv.verse && (
                    <EditableText id="glass-hero-verse" as="p" className="text-sm leading-8 opacity-75 mb-4 whitespace-pre-line">
                      {inv.verse}
                    </EditableText>
                  )}
                  <EditableText id="glass-hero-names" as="p" className="text-xl font-bold mt-2">
                    {`${inv.groom || "العريس"} & ${inv.bride || "العروس"}`}
                  </EditableText>
                  {(inv.date || inv.time) && (
                    <EditableText id="glass-hero-date" as="p" className="text-sm opacity-70 mt-3">
                      {[inv.date, inv.time].filter(Boolean).join(" — ")}
                    </EditableText>
                  )}
                </>,
              )}
            </div>

            {/* العداد */}
            {!fieldOff(inv, "eventDateTime") && (
              <div className={sectionCls + " flex-col gap-6"} style={{ pointerEvents: "none" }}>
                {calBlock}
                {card("bg-glass-card-count",
                  <>
                    <EditableText id="glass-count-title" as="h2" className="ruqaa text-4xl mb-7" style={{ color: GOLD }}>
                      باقي على فرحنا
                    </EditableText>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        [left.d, "يوم"],
                        [left.h, "ساعة"],
                        [left.m, "دقيقة"],
                        [left.s, "ثانية"],
                      ].map(([n, l]) => (
                        <div key={l as string} className="rounded-2xl py-3" style={{ background: "rgba(255,255,255,.4)" }}>
                          <div className="text-2xl font-bold tabular-nums">{n}</div>
                          <div className="text-[11px] opacity-70">{l}</div>
                        </div>
                      ))}
                    </div>
                  </>,
                )}
              </div>
            )}

            {/* برنامج الحفل والمكان */}
            <div className={sectionCls} style={{ pointerEvents: "none" }}>
              {card("bg-glass-card-program",
                <>
                  <EditableText id="glass-program-title" as="h2" className="ruqaa text-4xl mb-7" style={{ color: GOLD }}>
                    برنامج الحفل
                  </EditableText>
                  <div className="flex flex-col gap-4 text-right">
                    {schedule.map((s, i) => (
                      <div key={i} className="flex items-center justify-between gap-3 border-b border-white/50 pb-3 last:border-0">
                        <EditableText id={`schedule-item-${i}-label`} as="span" className="text-[15px] font-medium">{s.label}</EditableText>
                        <EditableText id={`schedule-item-${i}-time`} as="span" className="text-sm opacity-70">{s.time}</EditableText>
                      </div>
                    ))}
                  </div>
                  {!fieldOff(inv, "venue") && (inv.venue || inv.city) && (
                    <div className="mt-7">
                      <EditableText id="glass-venue-name" as="p" className="text-lg font-bold">{inv.venue}</EditableText>
                      <EditableText id="glass-venue-city" as="p" className="text-sm opacity-70 mt-1">{inv.city}</EditableText>
                    </div>
                  )}
                </>,
              )}
            </div>
                </div>
              </>
            )}
          </div>

          {closedUi}
          {dock}
          {sheetUi}

          {editable && <EditPanel />}
          {editable && (
            <BackgroundsMenu
              sections={[
                { id: "bg-glass-logo", label: "🔘 دائرة اللوقو (الشاشة الأولى)" },
                { id: "bg-glass-card-hero", label: "🪟 بطاقة القسم الأول (موضع، حجم، Blur، حد)" },
                { id: "bg-glass-card-date", label: "🪟 بطاقة التقويم (التاريخ)" },
                { id: "bg-glass-card-count", label: "🪟 بطاقة العداد التنازلي" },
                { id: "bg-glass-card-program", label: "🪟 بطاقة برنامج الحفل" },
                { id: "bg-glass-dock", label: "🪟 شريط الأيقونات السفلي" },
                { id: "bg-glass-page", label: scrollBg ? "🖼 خلفية الدعوة (تتحرك مع السكرول)" : "🖼 خلفية الدعوة (ثابتة بدون أقسام)" },
              ]}
            />
          )}
          {editable && (
            <button
              onClick={() => { setSheet(false); setPhase("closed") }}
              style={{
                position: "fixed", bottom: 130, insetInlineStart: 16, zIndex: 530, padding: "9px 16px", borderRadius: 999,
                border: "1px solid rgba(255,255,255,.2)", background: "rgba(0,0,0,.65)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer",
              }}
            >
              🔄 ابدأ من الشاشة الأولى
            </button>
          )}
        </div>
      </DeselectSurface>
    </EditModeProvider>
  )
}
