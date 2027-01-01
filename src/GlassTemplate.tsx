import { AR_MONTHS } from "./AddToCalendar"
import { isMusicOff } from "./openStyle"
import { setOpenPhase } from "./PetalsOverlay"
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react"
import type { Invitation, TextStyle, CustomFont } from "./types"
import { submitRSVP, uploadMedia } from "./backend"
import { isQrEnabled, registerRsvpQr, RsvpQrCard } from "./rsvpQr"
import {
  EditModeProvider,
  DeselectSurface,
  EditableText,
  EditableBackground,
  EditPanel,
  useEditMode,
  BackgroundsMenu,
  parseSectionOrder,
  AddedTexts,
} from "./LiveEditor"

// ─── قالب "زجاج" (wisal4): شاشة أولى بشعار داخل زجاج ناعم → ضغطة تشق الشاشة
// نصفين (يمين/يسار) → القسم الأول → شريط أيقونات زجاجي بالنص (صوت، موقع،
// تأكيد حضور، تواصل). الصور الحالية مؤقتة وتتغير من التصميم المباشر.
// ───────────────────────────────────────────────────────────────────────────

const EASE = "cubic-bezier(.65,.02,.2,1)"
const SOFT = "cubic-bezier(.22,.61,.36,1)"
const GOLD = "#C9971C"
const PLACEHOLDER_BG = "/images/hero-bg.jpg"
// ── رسومات القالب 6 (SVG مرسوم بالكود، تتبدّل بصورك من التصميم المباشر) ──
const svgUri = (svg: string) => "data:image/svg+xml;utf8," + encodeURIComponent(svg)
// غصن بأوراق (للأطراف)
const leafBranch = (flip: boolean) => {
  const leaves = [[34,60,-30],[58,104,25],[28,150,-35],[62,196,28],[30,242,-32],[56,286,26],[34,330,-30],[52,372,24]]
    .map(([x,y,r]) => `<ellipse cx='${x}' cy='${y}' rx='20' ry='7.5' transform='rotate(${r} ${x} ${y})' fill='#b98a4a' opacity='.55'/>`).join("")
  return `<g transform='${flip ? "translate(400,0) scale(-1,1)" : ""}'><path d='M8 0 C 40 90, 14 220, 46 420' stroke='#8a6a3a' stroke-width='2.2' fill='none' opacity='.5'/>${leaves}<circle cx='30' cy='120' r='5' fill='#e8a7a0' opacity='.7'/><circle cx='44' cy='268' r='6' fill='#e8a7a0' opacity='.7'/><circle cx='20' cy='350' r='4.5' fill='#f3d6c8' opacity='.8'/></g>`
}
const BRANCHES_SIDES = svgUri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 800' preserveAspectRatio='none'><g transform='translate(0,380)'>${leafBranch(false)}</g><g transform='translate(0,380)'>${leafBranch(true)}</g></svg>`)
// مشهد غروب للغلاف: شمس، تلال، طيور، أغصان
const SUNSET_SCENE = svgUri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 800' preserveAspectRatio='xMidYMid slice'><defs><linearGradient id='sky' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#3b2418'/><stop offset='.35' stop-color='#a5642f'/><stop offset='.62' stop-color='#f0b46a'/><stop offset='1' stop-color='#f8dcae'/></linearGradient><radialGradient id='sun' cx='.5' cy='.5' r='.5'><stop offset='0' stop-color='#fff4cf'/><stop offset='.4' stop-color='#ffd98a' stop-opacity='.85'/><stop offset='1' stop-color='#ffd98a' stop-opacity='0'/></radialGradient></defs><rect width='400' height='800' fill='url(#sky)'/><circle cx='200' cy='470' r='190' fill='url(#sun)'/><circle cx='200' cy='470' r='34' fill='#fff1c4'/><g fill='none' stroke='#3b2418' stroke-width='2.2' stroke-linecap='round' opacity='.75'><path d='M70 250q9-9 18 0q9-9 18 0'/><path d='M130 205q7-7 14 0q7-7 14 0'/><path d='M262 232q8-8 16 0q8-8 16 0'/><path d='M310 280q6-6 12 0q6-6 12 0'/><path d='M180 300q5-5 10 0q5-5 10 0'/></g><path d='M0 520 C 80 480, 150 500, 230 470 S 340 440, 400 470 V800 H0Z' fill='#c58a4e' opacity='.85'/><path d='M0 580 C 90 540, 160 570, 250 540 S 360 520, 400 545 V800 H0Z' fill='#a8683a'/><path d='M0 650 C 100 610, 190 650, 280 620 S 370 610, 400 625 V800 H0Z' fill='#7d4a29'/><g transform='translate(0,0)'>${leafBranch(false).replace(/opacity='\.55'/g,"opacity='.9'").replace(/#b98a4a/g,'#5a3a1c')}</g><g>${leafBranch(true).replace(/opacity='\.55'/g,"opacity='.9'").replace(/#b98a4a/g,'#5a3a1c')}</g></svg>`)
// نقش زهور بارز للظرف
const ENV_EMBOSS = svgUri(`<svg xmlns='http://www.w3.org/2000/svg' width='72' height='72' viewBox='0 0 72 72'><g fill='none' stroke='#fff' stroke-opacity='.55' stroke-width='1.1'><circle cx='36' cy='36' r='3'/><ellipse cx='36' cy='24' rx='3.4' ry='7.5'/><ellipse cx='36' cy='48' rx='3.4' ry='7.5'/><ellipse cx='24' cy='36' rx='7.5' ry='3.4'/><ellipse cx='48' cy='36' rx='7.5' ry='3.4'/><path d='M0 0q12 8 0 18M72 72q-12-8 0-18M72 0q-8 12-18 0M0 72q8-12 18 0' stroke-opacity='.4'/></g></svg>`)

// خلفية بيج دافئة افتراضية للقالب 6 (SVG مدمج، تتبدّل من التصميم المباشر)
const WARM_BG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 800' preserveAspectRatio='none'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#f3e3cf'/><stop offset='.5' stop-color='#f6d9b8'/><stop offset='1' stop-color='#e9c79c'/></linearGradient><radialGradient id='r' cx='.5' cy='.18' r='.6'><stop offset='0' stop-color='#fff3d6' stop-opacity='.9'/><stop offset='1' stop-color='#fff3d6' stop-opacity='0'/></radialGradient></defs><rect width='400' height='800' fill='url(#g)'/><rect width='400' height='800' fill='url(#r)'/></svg>`,
  )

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

// ── خط زمني: دائرة بيضاء تنزل مع السكرول، والنقاط تتحول للأسود بعد ما تعدّيها ──
function Timeline({ items, seal }: { items: { label: string; time: string }[]; seal?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const dotRef = useRef<HTMLDivElement>(null)
  const [reached, setReached] = useState(0)
  const ROW = seal ? 92 : 58
  const H = items.length * ROW
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const scroller = el.closest(".glass-scroll") as HTMLElement | null
    if (!scroller) return
    let raf = 0
    let cur = 0
    let target = 0
    const calc = () => {
      const sr = scroller.getBoundingClientRect()
      const r = el.getBoundingClientRect()
      const p = (sr.top + sr.height * 0.6 - r.top) / r.height
      target = Math.max(0, Math.min(1, p))
    }
    const tick = () => {
      cur += (target - cur) * 0.12
      if (Math.abs(target - cur) < 0.0005) cur = target
      if (dotRef.current) dotRef.current.style.transform = `translate3d(-50%, ${cur * (H - ROW) + ROW / 2 - 12}px, 0)`
      const y = cur * (H - ROW) + ROW / 2
      let n = 0
      for (let i = 0; i < items.length; i++) if (y >= i * ROW + ROW / 2 - 1) n = i + 1
      setReached((o) => (o === n ? o : n))
      raf = requestAnimationFrame(tick)
    }
    calc()
    scroller.addEventListener("scroll", calc, { passive: true })
    window.addEventListener("resize", calc)
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      scroller.removeEventListener("scroll", calc)
      window.removeEventListener("resize", calc)
    }
  }, [items.length])
  return (
    <div ref={ref} className="relative" style={{ height: H }} dir="rtl">
      {/* الخط */}
      <div className="absolute left-1/2 -translate-x-1/2" style={{ top: ROW / 2, bottom: ROW / 2, width: 2, background: "rgba(60,48,40,.28)" }} />
      {items.map((it, i) => {
        const on = i < reached
        return (
          <div key={i} className="grid items-center" style={{ height: ROW, gridTemplateColumns: "1fr 28px 1fr" }}>
            {seal ? (
              <>
                <div style={{ gridColumn: i % 2 === 0 ? 1 : 3, gridRow: 1, opacity: on ? 1 : 0.55, transform: on ? "none" : `translateX(${i % 2 === 0 ? 14 : -14}px)`, transition: "all .7s cubic-bezier(.22,.61,.36,1)" }}>
                  <div style={{ background: "rgba(255,250,242,.62)", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", border: "1px solid rgba(255,255,255,.7)", borderRadius: 18, padding: "9px 12px", boxShadow: "0 8px 24px rgba(90,50,20,.10)", textAlign: i % 2 === 0 ? "right" : "left" }}>
                    <EditableText id={`schedule-item-${i}-time`} as="div" style={{ direction: "ltr", fontSize: 12, letterSpacing: 1.5, color: "#a5281f", fontWeight: 700, textAlign: i % 2 === 0 ? "right" : "left" }}>{it.time}</EditableText>
                    <EditableText id={`schedule-item-${i}-label`} as="div" style={{ fontFamily: "Amiri, serif", fontSize: 16, lineHeight: 1.45, marginTop: 2 }}>{it.label}</EditableText>
                  </div>
                </div>
            <div className="flex justify-center" style={{ gridColumn: 2, gridRow: 1 }}>
              <span
                style={{
                  width: on ? 16 : 10,
                  height: on ? 16 : 10,
                  borderRadius: 99,
                  background: seal
                    ? on ? "radial-gradient(circle at 35% 30%, #d9574a 0%, #a5281f 70%)" : "rgba(165,40,31,.28)"
                    : on ? "#2b2623" : "rgba(60,48,40,.35)",
                  boxShadow: on ? (seal ? "0 0 0 5px rgba(165,40,31,.16), inset 0 -2px 3px rgba(60,0,0,.35)" : "0 0 0 6px rgba(43,38,35,.14)") : "none",
                  transition: "all .6s cubic-bezier(.22,.61,.36,1)",
                }}
              />
            </div>
              </>
            ) : (
              <>
            <EditableText id={`schedule-item-${i}-label`} as="span" className="text-[15px] font-medium text-right pr-1">{it.label}</EditableText>
            <div className="flex justify-center">
              <span
                style={{
                  width: on ? 16 : 10,
                  height: on ? 16 : 10,
                  borderRadius: 99,
                  background: seal
                    ? on ? "radial-gradient(circle at 35% 30%, #d9574a 0%, #a5281f 70%)" : "rgba(165,40,31,.28)"
                    : on ? "#2b2623" : "rgba(60,48,40,.35)",
                  boxShadow: on ? (seal ? "0 0 0 5px rgba(165,40,31,.16), inset 0 -2px 3px rgba(60,0,0,.35)" : "0 0 0 6px rgba(43,38,35,.14)") : "none",
                  transition: "all .6s cubic-bezier(.22,.61,.36,1)",
                }}
              />
            </div>
            <EditableText id={`schedule-item-${i}-time`} as="span" className="text-sm text-left pl-1" style={{ direction: "ltr", opacity: 0.8 }}>{it.time}</EditableText>
              </>
            )}
          </div>
        )
      })}
      {/* الدائرة البيضاء */}
      <div
        ref={dotRef}
        className="absolute left-1/2"
        style={{
          top: 0,
          width: 24,
          height: 24,
          borderRadius: 99,
          background: "#fff",
          border: "1px solid rgba(60,48,40,.25)",
          boxShadow: "0 3px 10px rgba(40,30,20,.25)",
          transform: `translate3d(-50%, ${ROW / 2 - 12}px, 0)`,
          willChange: "transform",
        }}
      />
    </div>
  )
}

// كرت «قصتنا»: سلايدات نصية بنقاط (القالب 6)
function StorySlides() {
  const [i, setI] = useState(0)
  const startX = useRef<number | null>(null)
  const slides = [
    "بدأت حكايتنا بلقاء بسيط، وصارت أجمل فصول العمر. قررنا نكمل الطريق سوا، ونبي أحبتنا يشاركوننا فرحتنا.",
    "بين ضحكة ودعاء وأحلام مشتركة، كبرت القصة لين وصلنا ليوم نقول فيه: قبلنا. وجودكم يكمّل فرحتنا.",
    "يسعدنا أن نشارككم هذا اليوم الجميل، ونسأل الله أن يجمعنا دومًا على الخير والمحبة.",
  ]
  return (
    <div
      onPointerDown={(e) => { startX.current = e.clientX }}
      onPointerUp={(e) => {
        if (startX.current === null) return
        const dx = e.clientX - startX.current
        startX.current = null
        if (Math.abs(dx) > 30) setI((n) => (dx < 0 ? (n + 1) % slides.length : (n - 1 + slides.length) % slides.length))
      }}
      style={{ pointerEvents: "auto", touchAction: "pan-y" }}
    >
      <EditableText id="glass-story-title" as="h2" className="text-3xl mb-4" style={{ fontFamily: "Amiri, serif", color: "#3d3530" }}>قصتنا</EditableText>
      <div style={{ minHeight: 140, display: "flex", alignItems: "center" }}>
        {slides.map((t, k) =>
          k === i ? (
            <EditableText key={k} id={`glass-story-${k + 1}`} as="p" className="text-[15px] leading-9" style={{ animation: "glassIn .7s both" }}>{t}</EditableText>
          ) : null,
        )}
      </div>
      <div className="flex items-center justify-center gap-2 mt-4">
        {slides.map((_, k) => (
          <button key={k} type="button" aria-label={`شريحة ${k + 1}`} onClick={() => setI(k)} style={{ width: k === i ? 22 : 8, height: 8, borderRadius: 99, background: k === i ? "#b8862f" : "rgba(60,48,40,.28)", border: 0, transition: "all .4s", cursor: "pointer" }} />
        ))}
      </div>
    </div>
  )
}

// يرجّع [ref, inView] — يتكرر كل ما دخل/طلع العنصر من الشاشة
function useInView<T extends HTMLElement>(threshold = 0.35) {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return [ref, inView] as const
}

// صف تفصيلة: يختفي بالدعوة الحقيقية لو انحذف نصه من التصميم المباشر
function DetailRow({ id, icon, index, children }: { id: string; icon: ReactNode; index: number; children: ReactNode }) {
  const { styles, editable } = useEditMode()
  const [ref, inView] = useInView<HTMLDivElement>(0.5)
  if (styles[id]?.hidden && !editable) return null
  const show = editable || inView
  return (
    <div
      ref={ref}
      className="flex items-center gap-3"
      dir="ltr"
      style={{
        opacity: show ? 1 : 0,
        transform: show ? "translate3d(0,0,0)" : "translate3d(70px,0,0)",
        filter: show ? "blur(0)" : "blur(6px)",
        transition: "opacity 1s cubic-bezier(.22,.61,.36,1), transform 1.1s cubic-bezier(.22,.61,.36,1), filter 1s cubic-bezier(.22,.61,.36,1)",
        transitionDelay: show ? `${index * 0.12}s` : "0s",
        willChange: "opacity, transform",
        pointerEvents: "auto",
      }}
    >
      <span style={{ width: 16, height: 16, borderRadius: 99, background: "#2b2623", boxShadow: "0 0 0 6px rgba(43,38,35,.14)", flexShrink: 0, zIndex: 1 }} />
      <div
        className="flex-1 flex items-center gap-3 rounded-2xl px-4 py-3.5"
        dir="rtl"
        style={{
          background: "rgba(255,250,244,.42)",
          border: "1px solid rgba(255,255,255,.7)",
          boxShadow: "0 4px 16px rgba(60,30,20,.06)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
        }}
      >
        <span className="flex items-center justify-center" style={{ width: 26, height: 26, borderRadius: 99, background: "rgba(255,255,255,.6)", fontSize: 13, flexShrink: 0 }}>{icon}</span>
        <EditableText id={id} as="span" className="text-[15px] flex-1 text-right">{children}</EditableText>
      </div>
    </div>
  )
}

function DetailsBlock() {
  const [ref, inView] = useInView<HTMLDivElement>(0.4)
  const { editable } = useEditMode()
  const show = editable || inView
  return (
    <div className="w-full max-w-[360px]" style={{ pointerEvents: "none" }}>
      <div ref={ref}>
        <EditableText
          id="glass-details-title"
          as="h2"
          className="text-3xl mb-7 text-right"
          style={{
            fontFamily: "Amiri, serif",
            color: "#3d3530",
            opacity: show ? 1 : 0,
            transform: show ? "none" : "translate3d(0,24px,0)",
            transition: "opacity 1s cubic-bezier(.22,.61,.36,1), transform 1s cubic-bezier(.22,.61,.36,1)",
            textShadow: "0 1px 12px rgba(255,255,255,.45)",
            pointerEvents: "auto",
          }}
        >
          تفاصيل الحفل
        </EditableText>
      </div>
      <div className="relative flex flex-col gap-4">
        <div
          className="absolute"
          style={{
            left: 7,
            top: 14,
            bottom: 14,
            width: 2,
            background: "rgba(43,38,35,.6)",
            opacity: show ? 1 : 0,
            transform: show ? "scaleY(1)" : "scaleY(.2)",
            transformOrigin: "top",
            transition: "opacity 1.1s cubic-bezier(.22,.61,.36,1), transform 1.3s cubic-bezier(.22,.61,.36,1)",
            transitionDelay: show ? ".1s" : "0s",
            WebkitMaskImage: "linear-gradient(to bottom, transparent, #000 18%, #000 82%, transparent)",
            maskImage: "linear-gradient(to bottom, transparent, #000 18%, #000 82%, transparent)",
          }}
        />
        <DetailRow id="glass-detail-1" icon="ⓘ" index={0}>الدخول عبر رمز QR فقط</DetailRow>
        <DetailRow id="glass-detail-2" icon="ⓘ" index={1}>فعالية للكبار فقط</DetailRow>
        <DetailRow id="glass-detail-3" icon="🔒" index={2}>فعالية خاصة</DetailRow>
      </div>
    </div>
  )
}

// ── تهاني جاهزة: ضغطة ترسل التهنئة لرقم التواصل (واتساب) أو تنسخها ──
function Wishes({ phone }: { phone: string }) {
  const [more, setMore] = useState(false)
  const [toast, setToast] = useState("")
  const main = ["🙌 Congratulations", "الف مبروك 🤍💗🎊", "so happy for you both", "wow congratsss", "الف الف مبروك !"]
  const extra = ["مبروك للعروسين 💐", "ألف مبروك وبالرفاء والبنين", "Best wishes 🤍"]
  const send = async (txt: string) => {
    if (phone) {
      window.open(`https://wa.me/${phone.replace(/^\+/, "").replace(/^00/, "")}?text=${encodeURIComponent(txt)}`, "_blank")
      return
    }
    try {
      await navigator.clipboard.writeText(txt)
      setToast("تم نسخ التهنئة ✓")
    } catch {
      setToast(txt)
    }
    setTimeout(() => setToast(""), 2200)
  }
  const Pill = ({ id, t }: { id: string; t: string }) => {
    const { styles, editable } = useEditMode()
    if (styles[id]?.hidden && !editable) return null
    const txt = styles[id]?.text || t
    return (
      <button
        type="button"
        onClick={() => !editable && send(txt)}
        className="w-full rounded-2xl py-3.5 px-4 text-[15px] active:scale-[.98] transition"
        style={{ background: "rgba(255,250,244,.5)", border: "1px solid rgba(255,255,255,.6)", boxShadow: "0 6px 20px rgba(60,30,20,.08)", color: "#3d3530", pointerEvents: "auto" }}
      >
        <EditableText id={id} as="span">{t}</EditableText>
      </button>
    )
  }
  return (
    <div className="w-full max-w-[360px] flex flex-col gap-3 text-center" style={{ pointerEvents: "none" }}>
      <EditableText id="glass-wishes-title" as="h2" className="text-3xl mb-2" style={{ fontFamily: "Amiri, serif", color: "#3d3530", pointerEvents: "auto" }}>
        أرسل تهنئة
      </EditableText>
      {main.map((t, i) => <Pill key={i} id={`glass-wish-${i + 1}`} t={t} />)}
      <div
        style={{
          display: "grid",
          gridTemplateRows: more ? "1fr" : "0fr",
          transition: "grid-template-rows .7s cubic-bezier(.22,.61,.36,1)",
        }}
      >
        <div className="overflow-hidden flex flex-col gap-3" style={{ opacity: more ? 1 : 0, transition: "opacity .6s" }}>
          {extra.map((t, i) => <Pill key={i} id={`glass-wish-${i + 6}`} t={t} />)}
        </div>
      </div>
      <button
        type="button"
        aria-label="المزيد"
        onClick={() => setMore((m) => !m)}
        className="mx-auto mt-1 flex h-9 w-9 items-center justify-center"
        style={{ pointerEvents: "auto", color: "#6b5d52", transform: more ? "rotate(180deg)" : "none", transition: "transform .5s" }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <div
        className="fixed left-1/2 -translate-x-1/2 rounded-full px-5 py-2 text-sm"
        style={{ bottom: 120, background: "rgba(40,30,25,.85)", color: "#fff", opacity: toast ? 1 : 0, transition: "opacity .4s", pointerEvents: "none", zIndex: 60 }}
      >
        {toast}
      </div>
    </div>
  )
}

// خلفية الشاشة الأولى (اللي تنشق نصين): صورة وتمويه من التصميم المباشر (bg-glass-splash)
function SplashBg({ side, fallback }: { side: "left" | "right"; fallback: string }) {
  const { styles } = useEditMode()
  const st = styles["bg-glass-splash"] || {}
  const img = st.imageUrl || fallback
  const blur = st.blur ?? 7
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        width: "200%",
        [side]: 0,
        backgroundImage: `url("${img}")`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        filter: blur > 0 ? `blur(${blur}px) saturate(1.05)` : "none",
        transform: blur > 0 ? "scale(1.04)" : "none",
      }}
    />
  )
}

// ── نهاية الدعوة: مسافة قابلة للتعديل + مقبض سحب (بالتصميم المباشر) يطوّل/يقصّر الدعوة ──
function LengthControl() {
  const { styles, editable, updateStyle } = useEditMode()
  const extra = styles["bg-glass-length"]?.size ?? 0
  const BASE = 190
  const HANDLE = 30
  const raw = BASE + extra
  // فوق الحد الأدنى للمسافة (بس المقبض) نبدأ "نقصّ" الدعوة: المقبض يطلع فوق
  // آخر المحتوى بهامش سالب والمحتوى اللي ينزل عن الحافة ينقص (overflow hidden)
  const cropped = raw < HANDLE
  const h = Math.max(HANDLE, raw)
  const wrapRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const p = wrapRef.current?.parentElement
    if (!p) return
    p.style.overflow = cropped ? "hidden" : ""
    return () => { p.style.overflow = "" }
  }, [cropped])
  const startDrag = (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const y0 = e.clientY
    const e0 = extra
    let last = e0
    const move = (ev: PointerEvent) => {
      let v = Math.round(Math.max(-20000, Math.min(20000, e0 + (ev.clientY - y0))))
      // ما نخلّي الدعوة تنقص لأقل من ~700px
      const parentH = wrapRef.current?.parentElement?.offsetHeight ?? 99999
      if (v < last && parentH < 700) v = last
      last = v
      updateStyle("bg-glass-length", { size: v })
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }
  return (
    <div ref={wrapRef} style={{ height: h, marginTop: cropped ? raw - HANDLE : 0, width: "100%", position: "relative", pointerEvents: "none" }}>
      {editable && (
        <div
          onPointerDown={startDrag}
          onClick={(e) => e.stopPropagation()}
          title="اسحبي لتطويل أو تقصير الدعوة"
          style={{
            position: "absolute",
            left: -24,
            right: -24,
            bottom: 0,
            height: HANDLE,
            background: "#12141c",
            borderTop: "2px solid #8b5cf6",
            cursor: "ns-resize",
            pointerEvents: "auto",
            touchAction: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 20,
          }}
        >
          <span style={{ width: 22, height: 7, borderRadius: 4, background: "#fff" }} />
          <span style={{ position: "absolute", insetInlineStart: 14, fontSize: 10, color: "#a9a2c9", fontFamily: "system-ui" }}>
            نهاية الدعوة · {extra > 0 ? "+" : ""}{extra}px
          </span>
        </div>
      )}
    </div>
  )
}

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

// شارة رقم القسم وقياسه (بوضع التعديل فقط): رقم صغير دايماً، ولما تحددين القسم تظهر تفاصيل القياس
function SecBadge({ id, n }: { id: string; n: number }) {
  const { selectedId } = useEditMode()
  const ref = useRef<HTMLSpanElement>(null)
  const [sz, setSz] = useState<[number, number]>([0, 0])
  useEffect(() => {
    const el = ref.current?.parentElement
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      setSz([Math.round(r.width), Math.round(r.height)])
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const on = selectedId === id
  const grown = sz[0] > 0 && Math.abs(sz[1] - (sz[0] * 16) / 9) > 3
  return (
    <span
      ref={ref}
      data-sec-badge
      style={{
        position: "absolute", top: 8, insetInlineStart: 8, zIndex: 40, pointerEvents: "none",
        background: on ? "rgba(184,134,47,.95)" : "rgba(0,0,0,.55)", color: "#fff", fontSize: on ? 12 : 11, fontWeight: 700,
        fontFamily: "system-ui, sans-serif", padding: on ? "5px 12px" : "2px 8px", lineHeight: 1.5,
        boxShadow: "0 2px 8px rgba(0,0,0,.3)", direction: "rtl", maxWidth: "75%", borderRadius: on ? 14 : 999,
      }}
    >
      <span>قسم <bdi dir="ltr">{n}</bdi></span>
      {on && (
        <>
          <span> · <bdi dir="ltr">{sz[0]}×{sz[1]} px</bdi></span>
          <span style={{ display: "block", fontSize: 11, fontWeight: 500, opacity: 0.95 }}>
            {grown ? "⚠ أطول من 9:16 (المحتوى كبّره)" : <>نسبة 9:16 = صورة <bdi dir="ltr">1080×1920</bdi></>}
          </span>
        </>
      )}
    </span>
  )
}

// ظهور تدريجي للقسم لما يدخل الشاشة (القالب 6)
function Reveal({ children, on }: { children: ReactNode; on: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(!on)
  useEffect(() => {
    if (!on || seen) return
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") { setSeen(true); return }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect() } }, { threshold: 0.12 })
    io.observe(el)
    return () => io.disconnect()
  }, [on, seen])
  return (
    <div ref={ref} className="w-full flex flex-col items-center" style={on ? { opacity: seen ? 1 : 0, transform: seen ? "none" : "translateY(46px) scale(.97)", transition: "opacity .9s ease, transform 1s cubic-bezier(.2,.7,.2,1)" } : undefined}>
      {children}
    </div>
  )
}

// بتلات وشرر ذهبي ينزل + طيور تمر (القالب 6)
function V6Fx() {
  const petals = Array.from({ length: 14 }, (_, i) => ({ l: (i * 37 + 8) % 100, d: 9 + (i * 5) % 8, dl: -((i * 3.1) % 12), s: 8 + (i * 7) % 10, c: i % 3 }))
  const cols = ["#f3c4c0", "#e9a7a6", "#ffe3a8"]
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      <style>{`
        @keyframes v6fall{0%{transform:translate3d(0,-8vh,0) rotate(0deg);opacity:0}10%{opacity:.9}90%{opacity:.8}100%{transform:translate3d(var(--dx),108vh,0) rotate(540deg);opacity:0}}
        @keyframes v6fly{0%{transform:translateX(-30vw) translateY(0)}50%{transform:translateX(50vw) translateY(-18px)}100%{transform:translateX(130vw) translateY(6px)}}
        @keyframes v6sun{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:.95;transform:scale(1.12)}}
        @keyframes v6tw{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:1;transform:scale(1)}}
        @media (prefers-reduced-motion:reduce){.v6fx *{animation:none!important}}
      `}</style>
      <div className="v6fx" style={{ position: "absolute", inset: 0 }}>
        <div style={{ position: "absolute", left: "50%", top: "58%", width: 300, height: 300, marginLeft: -150, marginTop: -150, borderRadius: "50%", background: "radial-gradient(circle,rgba(255,226,150,.65),transparent 65%)", animation: "v6sun 5s ease-in-out infinite" }} />
        {petals.map((p, i) => (
          <span key={i} style={{ position: "absolute", top: 0, left: `${p.l}%`, width: p.s, height: p.s * 1.5, background: cols[p.c], borderRadius: "70% 0 70% 0", opacity: 0, ["--dx" as any]: `${(i % 2 ? 1 : -1) * (30 + (i * 11) % 60)}px`, animation: `v6fall ${p.d}s linear ${p.dl}s infinite` }} />
        ))}
        {Array.from({ length: 12 }, (_, i) => (
          <span key={"s" + i} style={{ position: "absolute", left: `${(i * 53 + 11) % 96}%`, top: `${(i * 29 + 7) % 70}%`, width: 5, height: 5, borderRadius: "50%", background: "#ffe9a8", boxShadow: "0 0 10px 3px rgba(255,226,140,.9)", opacity: 0, animation: `v6tw ${2.4 + (i % 4) * 0.7}s ease-in-out ${(i % 6) * 0.5}s infinite` }} />
        ))}
        {[0, 1].map((i) => (
          <svg key={i} width="34" height="14" viewBox="0 0 34 14" style={{ position: "absolute", top: `${20 + i * 9}%`, left: 0, animation: `v6fly ${22 + i * 9}s linear ${i * -8}s infinite` }}>
            <path d="M1 9q8-10 16 0q8-10 16 0" fill="none" stroke="#3b2418" strokeWidth="2" strokeLinecap="round" opacity=".7" />
          </svg>
        ))}
      </div>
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
  variant,
}: {
  inv: Invitation
  editable?: boolean
  onStylesChange?: (styles: Record<string, TextStyle>) => void
  customFonts?: CustomFont[]
  skipIntro?: boolean
  scrollBg?: boolean
  // "v6" = القالب 6: ظرف بختم شمعي + أقسام الهدايا والتواصل + خلفية بيج دافئة
  variant?: "v6"
}) {
  const isV6 = variant === "v6"
  const startRemoved = !!inv.textStyles?.["start-screen-removed"]?.hidden && !editable
  const startsOpen = skipIntro || startRemoved
  // closed → splitting (النصفين ينفتحون) → open
  const [phase, setPhase] = useState<"closed" | "splitting" | "open">(startsOpen ? "open" : "closed")
  useEffect(() => {
    setOpenPhase("body", phase === "closed" ? "start" : phase === "splitting" ? "video" : "open")
  }, [phase])
  const [playing, setPlaying] = useState(false)
  const [sheet, setSheet] = useState(false)
  const audioRef = useRef<HTMLAudioElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const bg = inv.heroBg || (isV6 ? WARM_BG : PLACEHOLDER_BG)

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
  const noAttend = !!inv.textStyles?.["rsvp-attend"]?.hidden
  const noNote = !!inv.textStyles?.["rsvp-note"]?.hidden
  const maxComp = Math.max(0, Math.min(20, inv.textStyles?.["rsvp-companions"]?.max ?? 20))
  const compValue = noCompanions || noAttend ? 0 : Math.min(companions, maxComp)

  const handleRSVP = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      setQrFull(false)
      setQrDup(false)
      if (!editable && !noAttend && isQrEnabled(inv) && attendance === "نعم" && guestName.trim()) {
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
          attendance: noAttend ? "رسالة فقط" : attendance,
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
    background: isV6 ? "rgba(255,248,238,.58)" : "rgba(255,255,255,.22)",
    backdropFilter: isV6 ? "blur(26px) saturate(1.3)" : "blur(18px) saturate(1.25)",
    WebkitBackdropFilter: isV6 ? "blur(26px) saturate(1.3)" : "blur(18px) saturate(1.25)",
    border: "1px solid rgba(255,255,255,.45)",
    boxShadow: "0 10px 40px rgba(60,30,20,.12), inset 0 1px 0 rgba(255,255,255,.5)",
  }
  const sectionStyle = (img: string): React.CSSProperties => ({
    backgroundImage: `url("${img}")`,
    backgroundSize: "cover",
    backgroundPosition: "center",
  })
  const sectionCls = "relative w-full min-h-[200dvh] flex items-center justify-center px-6 py-24"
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
  const monthGridUi = (() => {
    if (!evDate || !validDate) return null
    const y = evDate.getFullYear()
    const m = evDate.getMonth()
    const first = new Date(y, m, 1).getDay() // 0 = الأحد
    const days = new Date(y, m + 1, 0).getDate()
    const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, k) => k + 1)]
    const heads = ["ح", "ن", "ث", "ر", "خ", "ج", "س"]
    return (
      <InViewCard id="bg-glass-card-date" active={phase === "open"} always={editable} style={{ ...glass, background: "rgba(255,250,244,.55)", padding: 0, overflow: "hidden", maxWidth: 320 }} flush>
        <div style={{ background: "linear-gradient(180deg,#e9a7a3,#d98984)", color: "#fff", padding: "12px 0", position: "relative" }}>
          <span style={{ position: "absolute", top: -6, left: "24%", width: 10, height: 22, borderRadius: 6, background: "#7a5a45" }} />
          <span style={{ position: "absolute", top: -6, right: "24%", width: 10, height: 22, borderRadius: 6, background: "#7a5a45" }} />
          <EditableText linked id="glass-cal-month" as="div" className="text-lg font-bold" style={{ letterSpacing: 1 }}>{`${AR_MONTHS[evDate.getMonth()]} ${y}`}</EditableText>
        </div>
        <div className="grid grid-cols-7 gap-y-1 px-4 pt-3 pb-2 text-[12px]" dir="rtl" style={{ color: "#8a7561" }}>
          {heads.map((h) => <span key={h}>{h}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-y-1 px-4 pb-4 text-[14px]" dir="rtl" style={{ color: "#4a4038" }}>
          {cells.map((d, k) => (
            <span key={k} className="flex items-center justify-center" style={{ height: 30 }}>
              {d === evDate.getDate() ? (
                <span className="flex items-center justify-center font-bold" style={{ width: 30, height: 30, borderRadius: 99, background: "#b13a31", color: "#fff", boxShadow: "0 0 0 3px rgba(177,58,49,.2)" }}>{d}</span>
              ) : d}
            </span>
          ))}
        </div>
        <div className="pb-4 text-sm" style={{ color: "#4a4038" }}>
          <EditableText id="glass-cal-time" as="span">{`${evDate.getHours() >= 12 ? "م" : "ص"} ${evDate.getHours() % 12 || 12}:${pad(evDate.getMinutes())}`}</EditableText>
        </div>
      </InViewCard>
    )
  })()
  const calBlock =
    validDate && evDate ? (
      <>
        {isV6 ? monthGridUi : (<InViewCard id="bg-glass-card-date" active={phase === "open"} always={editable} style={{ ...glass, background: "rgba(255,250,244,.5)", padding: 0, overflow: "hidden", maxWidth: 300 }} flush>
          <div style={{ background: "#474745", color: "#fff", borderRadius: "32px 32px 0 0", padding: "10px 0", fontWeight: 700, fontSize: 18, letterSpacing: 1, position: "relative" }}>
            <span style={{ position: "absolute", top: 8, left: 14, width: 9, height: 9, borderRadius: 99, background: "rgba(255,255,255,.65)" }} />
            <span style={{ position: "absolute", top: 8, right: 14, width: 9, height: 9, borderRadius: 99, background: "rgba(255,255,255,.65)" }} />
            <EditableText linked id="glass-cal-month" as="span">{evDate.toLocaleString("en-US", { month: "long" })}</EditableText>
          </div>
          <div className="py-5 px-4" style={{ color: "#474745" }}>
            <EditableText id="glass-cal-day" as="div" className="font-bold leading-none" style={{ fontSize: 84 }}>{pad(evDate.getDate())}</EditableText>
            <EditableText id="glass-cal-weekday" as="div" className="text-[13px] mt-2">{`${evDate.toLocaleString("en-US", { weekday: "long" })} · ${evDate.getFullYear()}`}</EditableText>
            <div className="mx-auto my-3 h-px w-20 bg-black/15" />
            <EditableText id="glass-cal-time" as="div" className="text-xl font-medium">{`${evDate.getHours() >= 12 ? "PM" : "AM"} ${evDate.getHours() % 12 || 12}:${pad(evDate.getMinutes())}`}</EditableText>
          </div>
        </InViewCard>)}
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

  // ── العد التنازلي (تصميم هادئ: وحدات بفواصل رفيعة) — تشغيل/إطفاء كل وحدة من تعديل البيانات ──
  const unitOff = (u: string) => !!inv.textStyles?.[`glass-count-off-${u}`]?.hidden
  const countUnits = ([
    ["d", left.d, "أيام"],
    ["h", left.h, "ساعات"],
    ["m", left.m, "دقائق"],
    ["s", left.s, "ثواني"],
  ] as const).filter(([k]) => !unitOff(k))
  const untilText = evDate && !isNaN(evDate.getTime())
    ? `UNTIL ${pad(evDate.getDate())} ${evDate.toLocaleString("en-US", { month: "long" }).toUpperCase()} ${evDate.getFullYear()}`
    : ""
  const countdownUi = (
    <div style={{ color: "#4a4038" }}>
      <EditableText id="glass-count-title" as="h2" className="text-4xl mb-2" style={{ fontFamily: "Amiri, serif", color: "#3d3530" }}>
        العد التنازلي
      </EditableText>
      {untilText && (
        <EditableText id="glass-count-until" as="div" className="mb-7" style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 12, letterSpacing: 3 }}>
          {untilText}
        </EditableText>
      )}
      <div className="flex items-stretch justify-center" dir="rtl">
        {countUnits.map(([k, n, label], i) => (
          <div
            key={k}
            className="flex-1 flex flex-col items-center gap-2 py-1"
            style={{ borderInlineStart: i === 0 ? "none" : "1px solid rgba(74,64,56,.25)" }}
          >
            <span className="tabular-nums" style={{ fontFamily: "'Cormorant Garamond', serif", fontStyle: "italic", fontSize: 40, lineHeight: 1.1 }}>
              {n}
            </span>
            <EditableText id={`glass-count-label-${k}`} as="span" style={{ fontSize: 11 }}>{label}</EditableText>
          </div>
        ))}
      </div>
    </div>
  )

  const programInner = (
    <>
              <EditableText id="glass-program-title" as="h2" className="text-3xl mb-6" style={{ fontFamily: "Amiri, serif", color: "#3d3530" }}>
                برنامج المناسبة
              </EditableText>
              <Timeline items={schedule} seal={isV6} />
              {!fieldOff(inv, "venue") && (inv.venue || inv.city) && (
                <div className="mt-5">
                  <EditableText id="glass-venue-name" as="p" className="text-lg font-bold">{inv.venue}</EditableText>
                  <EditableText id="glass-venue-city" as="p" className="text-sm opacity-70 mt-1">{inv.city}</EditableText>
                </div>
              )}
            </>
  )
  const venueInner = (
    <>
      <EditableText id="glass-venue-names" as="p" className="text-xl mb-4" style={{ fontFamily: "Amiri, serif" }}>
        {`${inv.groom || "العريس"} & ${inv.bride || "العروس"}`}
      </EditableText>
      {!fieldOff(inv, "venue") && (
        <>
          <EditableText id="glass-venue-name2" as="p" className="text-lg font-bold">{inv.venue || "اسم القاعة"}</EditableText>
          {inv.city && <EditableText id="glass-venue-city2" as="p" className="text-sm opacity-70 mt-1">{inv.city}</EditableText>}
        </>
      )}
      {showMapBtn && (
        <a
          href={normalizeUrl(inv.mapUrl, "https://maps.google.com")}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 mt-5 rounded-full px-6 py-2.5 text-sm"
          style={{ background: "rgba(255,255,255,.55)", border: "1px solid rgba(255,255,255,.7)", color: "#3d3530" }}
        >
          <PinIcon />
          <EditableText id="glass-venue-map" as="span">افتح الموقع على الخريطة</EditableText>
        </a>
      )}
    </>
  )
  const venueV6Inner = (
    <>
      <EditableText id="glass-venue6-title" as="h2" className="text-3xl mb-4" style={{ fontFamily: "Amiri, serif", color: "#3d3530" }}>موقع الحفل</EditableText>
      <div style={{ borderRadius: 20, overflow: "hidden", height: 150, position: "relative", background: "#efe3d0", border: "1px solid rgba(255,255,255,.8)" }}>
        <svg viewBox="0 0 300 150" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden>
          <rect width="300" height="150" fill="#efe6d6" />
          <path d="M0 40H300M0 95H300M70 0V150M170 0V150M240 0V150" stroke="#fff" strokeWidth="9" />
          <path d="M0 120L300 20" stroke="#fff" strokeWidth="6" />
          <rect x="82" y="50" width="76" height="34" rx="6" fill="#dfeccf" /><rect x="182" y="100" width="48" height="36" rx="6" fill="#e6dccb" />
          <path d="M126 70c0-16 24-16 24 0c0 12-12 22-12 22s-12-10-12-22z" fill="#b13a31" transform="translate(-6,-12)" /><circle cx="132" cy="52" r="4" fill="#fff" />
        </svg>
      </div>
      {!fieldOff(inv, "venue") && (
        <>
          <EditableText id="glass-venue-name2" as="p" className="text-lg font-bold mt-4">{inv.venue || "اسم القاعة"}</EditableText>
          {inv.city && <EditableText id="glass-venue-city2" as="p" className="text-sm opacity-70 mt-1">{inv.city}</EditableText>}
        </>
      )}
      {showMapBtn && (
        <a
          href={normalizeUrl(inv.mapUrl, "https://maps.google.com")}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 mt-5 rounded-full px-7 py-3 text-sm font-bold"
          style={{ background: "linear-gradient(180deg,#e3b94f,#c99a2a)", color: "#3a2a08", boxShadow: "0 6px 16px rgba(160,110,20,.35)", pointerEvents: "auto" }}
        >
          <PinIcon />
          <EditableText id="glass-venue-map" as="span">فتح على خرائط جوجل</EditableText>
        </a>
      )}
    </>
  )
  const closingInner = (
    <>
      <EditableText id="glass-closing-1" as="p" className="text-[17px] leading-9" style={{ fontFamily: "Amiri, serif" }}>
        اللهم بارك لهما وبارك عليهما واجمع بينهما في خير
      </EditableText>
      <EditableText id="glass-closing-2" as="p" className="text-sm leading-8 opacity-80 mt-4">
        يسعدنا حضوركم ومشاركتنا هذه الفرحة بكل حب
      </EditableText>
    </>
  )


  // ── ترتيب الدعوة بالبكسل: 1080 فاضية للتصميم، ثم البطاقات بمسافات مريحة ──
  const gap = (h: number) => <div style={{ height: h, pointerEvents: "none" }} />
  const countdownCardUi = card("bg-glass-card-count", countdownUi)
  const heroCardUi = card("bg-glass-card-hero",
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
              )
  const footerUi = (
      <div className="w-full max-w-[360px] text-center" style={{ pointerEvents: "auto", color: "#4a4038" }}>
        <div className="mx-auto mb-5 h-px w-full bg-black/15" />
        <EditableText id="glass-foot-names" as="p" className="text-xl" style={{ fontFamily: "Amiri, serif" }}>
          {`${inv.groom || "العريس"} & ${inv.bride || "العروس"}`}
        </EditableText>
        {evDate && !isNaN(evDate.getTime()) && (
          <EditableText id="glass-foot-date" as="p" className="text-sm mt-2">
            {`${pad(evDate.getDate())}.${pad(evDate.getMonth() + 1)}.${evDate.getFullYear()}`}
          </EditableText>
        )}
        <div className="mt-3 text-xl">♥</div>
        <EditableText id="glass-foot-credit" as="p" className="text-sm mt-3 opacity-80">
          Made with ♥ by Samainvite
        </EditableText>
      </div>
  )
  const galleryUi = (
      <EditableBackground
        id="bg-glass-gallery"
        className="w-full max-w-[360px] rounded-[32px] overflow-hidden"
        style={{ height: 460, ...sectionStyle(PLACEHOLDER_BG), pointerEvents: "auto", boxShadow: "0 14px 40px rgba(60,30,20,.2)" }}
      />
  )
  // ── القالب 6: الهدايا والحصالة + تواصلوا معنا ──
  const [giftCopied, setGiftCopied] = useState(false)
  const giftDefaultBank = "اسم البنك — اسم صاحب الحساب"
  const giftDefaultIban = "SA00 0000 0000 0000 0000 0000"
  const giftText = () =>
    [
      (inv.textStyles?.["glass-gift-bank"] as any)?.text ?? giftDefaultBank,
      (inv.textStyles?.["glass-gift-iban"] as any)?.text ?? giftDefaultIban,
    ].join("\n")
  const copyGift = async () => {
    try {
      await navigator.clipboard.writeText(giftText())
    } catch {
      window.prompt("انسخي المعلومات:", giftText())
    }
    setGiftCopied(true)
    setTimeout(() => setGiftCopied(false), 2200)
  }
  const giftsInner = (
    <>
      <div style={{ fontSize: 46, lineHeight: 1, marginBottom: 8 }}>🎁</div>
      <EditableText id="glass-gift-title" as="h2" className="text-3xl mb-3" style={{ fontFamily: "Amiri, serif", color: "#3d3530" }}>
        الهدايا والحصالة
      </EditableText>
      <EditableText id="glass-gift-text" as="p" className="text-[14px] leading-8 opacity-80 mb-4">
        وجودكم أجمل هدية، ولمن أحب المشاركة بهدية يمكنه ذلك عبر المعلومات التالية
      </EditableText>
      <EditableText id="glass-gift-bank" as="p" className="text-[15px] font-bold">{giftDefaultBank}</EditableText>
      <EditableText id="glass-gift-iban" as="p" className="text-[15px] mt-2 tracking-wider" style={{ direction: "ltr", fontFamily: "'Cormorant Garamond', serif", fontWeight: 600 }}>
        {giftDefaultIban}
      </EditableText>
      <div style={{ pointerEvents: "auto" }}>
        <button
          type="button"
          onClick={copyGift}
          className="inline-flex items-center gap-2 mt-5 rounded-full px-7 py-2.5 text-sm text-white active:scale-95 transition"
          style={{ background: "#2b2421", cursor: "pointer" }}
        >
          {giftCopied ? "تم النسخ ✓" : <EditableText id="glass-gift-copy" as="span">نسخ المعلومات</EditableText>}
        </button>
      </div>
    </>
  )
  const contactInner = (
    <>
      <EditableText id="glass-contact-title" as="h2" className="text-3xl mb-3" style={{ fontFamily: "Amiri, serif", color: "#3d3530" }}>
        تواصلوا معنا
      </EditableText>
      <EditableText id="glass-contact-text" as="p" className="text-[14px] leading-8 opacity-80 mb-5">
        لأي استفسار أو مساعدة نسعد بتواصلكم
      </EditableText>
      <div className="flex flex-col gap-3 items-stretch" style={{ pointerEvents: "auto" }}>
        {phone ? (
          <>
            <a
              href={contactHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full px-6 py-3 text-sm flex items-center justify-center gap-2"
              style={{ background: "rgba(255,255,255,.6)", border: "1px solid rgba(255,255,255,.8)", color: "#3d3530" }}
            >
              <EditableText id="glass-contact-wa" as="span">واتساب</EditableText>
            </a>
            <a
              href={`tel:${phone}`}
              className="rounded-full px-6 py-3 text-sm flex items-center justify-center gap-2"
              style={{ background: "rgba(255,255,255,.6)", border: "1px solid rgba(255,255,255,.8)", color: "#3d3530" }}
            >
              <EditableText id="glass-contact-call" as="span">اتصال</EditableText>
            </a>
          </>
        ) : (
          editable && <p className="text-xs opacity-60">أضيفي رقم التواصل من إعدادات الدعوة (رقم التواصل) حتى تظهر الأزرار</p>
        )}
      </div>
    </>
  )

  // الأقسام قابلة للترتيب والإضافة من التصميم المباشر (🎨 الخلفيات): الترتيب والمضاف بـ textStyles["glass-sections"]
  const secCfg = parseSectionOrder((inv.textStyles?.["glass-sections"] as any)?.text)
  const secDefs: { id: string; label: string; node: ReactNode; custom?: boolean }[] = [
    { id: "bg-glass-sec-hero", label: "قسم: الأول (بطاقة تتشرف)", node: heroCardUi },
    ...(isV6 ? [{ id: "bg-glass-sec-story", label: "قسم: قصتنا", node: card("bg-glass-card-story", <StorySlides />) }] : []),
    ...(!fieldOff(inv, "eventDateTime")
      ? [{ id: "bg-glass-sec-date", label: "قسم: التقويم والعداد", node: (<><div className="w-full flex flex-col items-center gap-6">{calBlock}</div>{!scrollBg && gap(150)}{countdownCardUi}</>) as ReactNode }]
      : []),
    { id: "bg-glass-sec-program", label: "قسم: البرنامج", node: card("bg-glass-card-program", programInner) },
    { id: "bg-glass-sec-details", label: "قسم: التفاصيل والمكان", node: <DetailsBlock /> },
    ...(isV6 ? [{ id: "bg-glass-sec-venue6", label: "قسم: موقع الحفل (خريطة)", node: card("bg-glass-card-venue", venueV6Inner) }] : []),
    { id: "bg-glass-sec-closing", label: "قسم: الدعاء الختامي", node: card("bg-glass-card-closing", closingInner) },
    { id: "bg-glass-sec-gallery", label: "قسم: المعرض", node: galleryUi },
    ...(isV6
      ? [
          { id: "bg-glass-sec-gifts", label: "قسم: الهدايا والحصالة", node: card("bg-glass-card-gifts", giftsInner) },
          { id: "bg-glass-sec-contact", label: "قسم: تواصلوا معنا", node: card("bg-glass-card-contact", contactInner) },
        ]
      : []),
    { id: "bg-glass-sec-wishes", label: "قسم: التهاني والختام", node: (<><Wishes phone={phone} />{footerUi}</>) as ReactNode },
    ...secCfg.added.map((id, i) => ({ id, label: `قسم صورة ${i + 1} (مضاف)`, node: null as ReactNode, custom: true })),
  ]
  const secOrdered = [
    ...secCfg.order.map((id) => secDefs.find((d) => d.id === id)).filter(Boolean),
    ...secDefs.filter((d) => !secCfg.order.includes(d.id)),
  ] as typeof secDefs
  const coverUi = (
    <div style={{ position: "relative", height: "100dvh", width: "calc(100% + 48px)", margin: "0 -24px", marginBottom: -40, pointerEvents: "none", overflow: "hidden" }}>
      <EditableBackground
        id="bg-glass-cover"
        position="absolute"
        className="absolute inset-0"
        style={{ top: 0, left: 0, width: "100%", height: "100%", backgroundImage: `url("${SUNSET_SCENE}")`, backgroundSize: "cover", backgroundPosition: "center", WebkitMaskImage: "linear-gradient(to bottom,#000 78%,transparent)", maskImage: "linear-gradient(to bottom,#000 78%,transparent)" }}
      />
      <V6Fx />
      <div className="absolute inset-x-0 text-center" style={{ top: "13%", color: "#fff4dc", textShadow: "0 3px 22px rgba(40,20,5,.55)" }}>
        <EditableText id="glass-cover-title" as="div" className="ruqaa" style={{ fontSize: 64, lineHeight: 1.15, color: "#ffe7ad" }}>دعوة زفاف</EditableText>
        <EditableText id="glass-cover-names" as="div" className="mt-3" style={{ fontFamily: "Amiri, serif", fontSize: 30 }}>{`${inv.groom || "العريس"} & ${inv.bride || "العروس"}`}</EditableText>
        {(inv.date || evDate) && (
          <EditableText id="glass-cover-date" as="div" className="mt-4 text-sm" style={{ letterSpacing: 2, opacity: 0.92, direction: "ltr" }}>
            {evDate && !isNaN(evDate.getTime()) ? `${pad(evDate.getDate())} . ${pad(evDate.getMonth() + 1)} . ${evDate.getFullYear()}` : inv.date}
          </EditableText>
        )}
      </div>
      <div className="absolute inset-x-0 text-center text-xs" style={{ bottom: 34, color: "#6d5444", opacity: 0.8 }}>اسحب للأسفل ⌄</div>
    </div>
  )
  const flowUi = (
    <div className="w-full flex flex-col items-center px-6">
      {isV6 ? coverUi : gap(1080)}
      {secOrdered
        .filter((d) => editable || !(inv.textStyles?.[d.id] as any)?.hidden)
        .map((d, i) => {
          const off = !!(inv.textStyles?.[d.id] as any)?.hidden
          return (
            <Fragment key={d.id}>
              {i > 0 && gap(200)}
              <div className="w-full flex flex-col items-center" data-ghost={off ? "1" : undefined} style={{ opacity: off ? 0.35 : 1 }}><Reveal on={isV6 && !editable}>{d.node}</Reveal></div>
            </Fragment>
          )
        })}
      <LengthControl />
    </div>
  )

  // ── القالب 5: أقسام، كل قسم بنسبة صورة طولية 1080×1920 (9:16) ──
  // الصورة تنحط cover على قسم نسبته نفس نسبة الصورة فتنعرض كاملة بدون تمطيط أو قص.
  // لو المحتوى أطول من القسم يكبر القسم تلقائياً (والصورة تبقى بدون تشويه).
  const pageImg = (inv.textStyles?.["bg-glass-page"] as any)?.imageUrl as string | undefined
  const sec = (id: string, children: ReactNode, n = 0) => (
    <EditableBackground
      id={id}
      className="w-full flex flex-col items-center justify-center gap-8 px-6 py-10"
      style={{ aspectRatio: "1080 / 1920", maxWidth: 520, margin: "0 auto", ...sectionStyle(pageImg || bg), pointerEvents: "auto" }}
    >
      {editable && n > 0 && <SecBadge id={id} n={n} />}
      {children}
    </EditableBackground>
  )
  const sectionsUi = (
    <div className="w-full">
      {secOrdered.map((d, n) => <Fragment key={d.id}>{sec(d.id, d.node, n + 1)}</Fragment>)}
      <LengthControl />
    </div>
  )

  // ── القالب 6: ظرف بختم شمعي، الأربع شرايح تنفتح للخارج وتكشف الدعوة ──
  const env = phase === "splitting"
  const initials = `${(inv.groom || "ع").trim().charAt(0)}${(inv.bride || "ع").trim().charAt(0)}`
  const flapBase: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    transition: `transform 1.5s ${EASE} .45s`,
    willChange: "transform",
  }
  const flapBg = "linear-gradient(160deg,#f1dccb 0%,#e8cdb8 55%,#dcbca4 100%)"
  const envelopeUi = phase !== "open" && (
    <div className="absolute inset-0 z-40 overflow-hidden" style={{ direction: "ltr", pointerEvents: phase === "closed" ? "auto" : "none", cursor: "pointer" }} onClick={openDoor}>
      {/* وهج ذهبي يظهر من الوسط وقت الفتح */}
      <div className="absolute inset-0" style={{ background: "radial-gradient(circle at 50% 50%, #fff6d8 0%, #f3d9a0 30%, rgba(243,217,160,0) 62%)", opacity: env ? 1 : 0, transition: "opacity 1s ease .3s" }} />
      {[
        { clip: "polygon(0 0,100% 0,50% 50%)", out: "translate3d(0,-102%,0)" },
        { clip: "polygon(0 100%,100% 100%,50% 50%)", out: "translate3d(0,102%,0)" },
        { clip: "polygon(0 0,50% 50%,0 100%)", out: "translate3d(-102%,0,0)" },
        { clip: "polygon(100% 0,100% 100%,50% 50%)", out: "translate3d(102%,0,0)" },
      ].map((f, i) => (
        <EditableBackground
          key={i}
          id="bg-glass-envelope"
          className=""
          style={{
            ...flapBase,
            clipPath: f.clip,
            background: flapBg,
            transform: env ? f.out : "translate3d(0,0,0)",
            pointerEvents: "none",
          }}
        >
          <div style={{ position: "absolute", inset: 0, backgroundImage: `url("${ENV_EMBOSS}")`, backgroundSize: "72px 72px", opacity: 0.75, mixBlendMode: "soft-light" }} />
        </EditableBackground>
      ))}
      {/* خطوط الطيّ */}
      <svg className="absolute inset-0 w-full h-full" preserveAspectRatio="none" viewBox="0 0 100 100" style={{ opacity: env ? 0 : 1, transition: "opacity .5s", pointerEvents: "none" }}>
        <path d="M0 0L50 50L100 0M0 100L50 50L100 100" stroke="rgba(120,86,60,.28)" strokeWidth=".25" fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* الختم الشمعي */}
      <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ direction: "rtl", pointerEvents: "none" }}>
        <div
          style={{
            width: 118,
            height: 118,
            borderRadius: "50%",
            background: "radial-gradient(circle at 35% 30%, #f1cf7a 0%, #d9a63c 45%, #a8741b 100%)",
            boxShadow: "0 10px 26px rgba(80,50,10,.45), inset 0 2px 4px rgba(255,255,255,.5), inset 0 -4px 8px rgba(90,55,5,.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transform: env ? "scale(1.5)" : "scale(1)",
            opacity: env ? 0 : 1,
            transition: "transform .9s ease, opacity .8s ease",
            animation: phase === "closed" ? "glassFloat 3.2s ease-in-out infinite" : undefined,
          }}
        >
          <div style={{ width: 88, height: 88, borderRadius: "50%", border: "2px solid rgba(110,70,10,.45)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <EditableText id="glass-seal-text" as="span" style={{ fontFamily: "'Cormorant Garamond', serif", fontWeight: 700, fontSize: 30, color: "rgba(100,62,8,.8)", letterSpacing: 2 }}>
              {initials}
            </EditableText>
          </div>
        </div>
        <EditableText id="glass-envelope-hint" as="div" className="mt-6 text-sm" style={{ color: "#6d5444", opacity: env ? 0 : 0.85, transition: "opacity .5s" }}>
          اضغط لفتح الدعوة
        </EditableText>
      </div>
    </div>
  )

  // ===== افتتاحية الستارة (القالب 6، خيار من الأدمن): ستارة مخمل + فيونكة + حمامتين =====
  const curtainOn = !!(inv.textStyles as any)?.["open-curtain"]?.hidden
  const curtainNames = [inv.groom, inv.bride].filter(Boolean).join("  &  ")
  const ts6: any = inv.textStyles || {}
  const doveImg: string | undefined = ts6["bg-glass-dove"]?.imageUrl
  const bowImg: string | undefined = ts6["bg-glass-bow"]?.imageUrl
  const curtainImg: string | undefined = ts6["bg-glass-curtain"]?.imageUrl
  const velvet =
    "repeating-linear-gradient(90deg, rgba(0,0,0,.30) 0 2px, rgba(255,255,255,0) 15px, rgba(255,230,200,.10) 27px, rgba(0,0,0,.28) 40px), linear-gradient(180deg,#7d2436 0%,#5c1628 55%,#3e0e1c 100%)"
  const Dove = ({ flip }: { flip?: boolean }) => doveImg ? (
    <img src={doveImg} alt="" draggable={false} style={{ width: 120, height: 84, objectFit: "contain", transform: flip ? "scaleX(-1)" : undefined, filter: "drop-shadow(0 8px 10px rgba(0,0,0,.35))", animation: "v6tilt .6s ease-in-out infinite alternate" }} />
  ) : (
    <svg width="104" height="70" viewBox="0 0 120 80" style={{ transform: flip ? "scaleX(-1)" : undefined, overflow: "visible", filter: "drop-shadow(0 6px 8px rgba(0,0,0,.35))" }}>
      <path d="M34 50 L6 60 L11 49 L3 42 L34 44 Z" fill="#f3eee3" stroke="#d8cfbd" strokeWidth="1" />
      <ellipse cx="60" cy="49" rx="31" ry="14" fill="#fffdf8" stroke="#ded6c6" strokeWidth="1" transform="rotate(-6 60 49)" />
      <circle cx="93" cy="38" r="10" fill="#fffdf8" stroke="#ded6c6" strokeWidth="1" />
      <path d="M102 36 L113 40 L102 43 Z" fill="#e3a43a" />
      <circle cx="96" cy="36" r="1.8" fill="#3a2a22" />
      <g className="v6dw" style={{ transformOrigin: "62px 46px" }}>
        <path d="M50 45 C44 16, 64 2, 90 0 C82 14, 76 30, 74 46 Z" fill="#ffffff" stroke="#d8cfbd" strokeWidth="1" />
        <path d="M60 40 C58 26, 66 14, 80 8" fill="none" stroke="#e7dfce" strokeWidth="1.2" />
      </g>
    </svg>
  )
  const curtainUi = phase !== "open" && (
    <div className="absolute inset-0 z-40 overflow-hidden" style={{ direction: "ltr", pointerEvents: phase === "closed" ? "auto" : "none", cursor: "pointer" }} onClick={openDoor}>
      <style>{`
        @keyframes v6dl{from{transform:translate(-220px,-280px) scale(.55);opacity:0}to{transform:none;opacity:1}}
        @keyframes v6dr{from{transform:translate(220px,-280px) scale(.55);opacity:0}to{transform:none;opacity:1}}
        @keyframes v6bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
        @keyframes v6flap{0%,100%{transform:rotate(8deg)}50%{transform:rotate(-34deg)}}
        @keyframes v6tilt{from{transform:translateY(2px) rotate(-3deg)}to{transform:translateY(-4px) rotate(3deg)}}
        @keyframes v6sway{0%,100%{transform:skewX(0)}50%{transform:skewX(.8deg)}}
        .v6dw{animation:v6flap .55s ease-in-out infinite}
        @media (prefers-reduced-motion:reduce){.v6dw{animation:none!important}}
      `}</style>
      {curtainImg && [0, 1].map((side) => (
        <div
          key={"img" + side}
          style={{
            position: "absolute",
            top: 0,
            height: "100%",
            [side ? "right" : "left"]: 0,
            width: "50.5%",
            backgroundImage: `url(${curtainImg})`,
            backgroundSize: "200% 100%",
            backgroundPosition: side ? "right center" : "left center",
            transform: env ? `translate3d(${side ? "101%" : "-101%"},0,0)` : "translate3d(0,0,0)",
            transition: `transform 1.7s ${EASE} .55s`,
            willChange: "transform",
            boxShadow: side ? "inset 6px 0 14px rgba(0,0,0,.3)" : "inset -6px 0 14px rgba(0,0,0,.3)",
            pointerEvents: "none",
          }}
        />
      ))}
      {!curtainImg && [0, 1].map((side) => (
        <EditableBackground
          key={side}
          id="bg-glass-curtain"
          className=""
          position="absolute"
          style={{
            position: "absolute",
            top: 0,
            height: "100%",
            [side ? "right" : "left"]: 0,
            width: "50.5%",
            background: velvet,
            transform: env ? `translate3d(${side ? "101%" : "-101%"},0,0)` : "translate3d(0,0,0)",
            transition: `transform 1.7s ${EASE} .55s`,
            willChange: "transform",
            boxShadow: side ? "inset 6px 0 14px rgba(0,0,0,.35)" : "inset -6px 0 14px rgba(0,0,0,.35)",
            borderInlineEnd: "none",
            pointerEvents: "none",
          }}
        >
          {/* إطار ذهبي عند حافة المنتصف + مزيّن علوي */}
          <div style={{ position: "absolute", top: 0, bottom: 0, [side ? "left" : "right"]: 0, width: 3, background: "linear-gradient(180deg,#f3d58a,#b88a36,#f3d58a)" }} />
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 34, background: "radial-gradient(circle at 50% 0, #8a2a3e 62%, transparent 63%) 0 0/46px 34px repeat-x", filter: "drop-shadow(0 4px 3px rgba(0,0,0,.35))" }} />
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 5, background: "linear-gradient(90deg,#b88a36,#f3d58a,#b88a36)" }} />
        </EditableBackground>
      ))}
      {/* الأسماء على الستارة */}
      <div className="absolute inset-x-0 flex flex-col items-center" style={{ top: "58%", direction: "rtl", pointerEvents: "none", opacity: env ? 0 : 1, transition: "opacity .6s ease" }}>
        {curtainNames && (
          <EditableText id="glass-curtain-names" as="div" style={{ fontFamily: '"Aref Ruqaa", Amiri, serif', fontSize: 34, color: "#f6deA0", textShadow: "0 2px 10px rgba(0,0,0,.5)" }}>
            {curtainNames}
          </EditableText>
        )}
        <EditableText id="glass-curtain-hint" as="div" className="mt-3 text-sm" style={{ color: "#f0d9b0", opacity: 0.9 }}>
          اضغط لفتح الدعوة
        </EditableText>
      </div>
      {/* الفيونكة والحمامتين */}
      <div className="absolute" style={{ top: "20%", left: "50%", width: 320, height: 160, marginLeft: -160, pointerEvents: "none" }}>
        {/* حمامة يسار */}
        <div style={{ position: "absolute", left: -18, top: 48, transform: env ? "translate(-260px,-90px)" : "none", opacity: env ? 0 : 1, transition: "transform 1.3s ease-in .1s, opacity .9s ease .5s" }}>
          <div style={{ animation: "v6dl 1.7s cubic-bezier(.2,.7,.2,1) both, v6bob 3s ease-in-out 1.7s infinite" }}><Dove flip /></div>
        </div>
        {/* حمامة يمين */}
        <div style={{ position: "absolute", left: 234, top: 48, transform: env ? "translate(260px,-90px)" : "none", opacity: env ? 0 : 1, transition: "transform 1.3s ease-in .1s, opacity .9s ease .5s" }}>
          <div style={{ animation: "v6dr 1.7s cubic-bezier(.2,.7,.2,1) both, v6bob 3s ease-in-out 1.85s infinite" }}><Dove /></div>
        </div>
        <svg width="320" height="160" viewBox="0 0 320 160" style={{ position: "absolute", inset: 0, overflow: "visible", filter: "drop-shadow(0 5px 6px rgba(0,0,0,.35))" }}>
          <defs>
            <linearGradient id="v6rb" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f7e2b0" />
              <stop offset="1" stopColor="#cf9f4e" />
            </linearGradient>
          </defs>
          {/* ذيول الشريط إلى الحمامتين */}
          <g style={{ transformOrigin: "160px 70px", transform: env ? "scaleX(1.55)" : "none", opacity: env ? 0 : 1, transition: "transform 1.1s ease-in .1s, opacity .7s ease .55s" }}>
            <path d="M160 72 C130 92, 90 104, 44 102" fill="none" stroke="url(#v6rb)" strokeWidth="9" strokeLinecap="round" />
            <path d="M160 72 C190 92, 230 104, 276 102" fill="none" stroke="url(#v6rb)" strokeWidth="9" strokeLinecap="round" />
          </g>
          {/* عقدة الفيونكة (صورتك إذا مرفوعة) */}
          {bowImg && (
            <image href={bowImg} x="70" y="6" width="180" height="128" preserveAspectRatio="xMidYMid meet" style={{ transformOrigin: "160px 70px", transform: env ? "scale(.15) rotate(20deg)" : "none", opacity: env ? 0 : 1, transition: "transform .8s ease-in, opacity .5s ease .25s" }} />
          )}
          {!bowImg && <g style={{ transformOrigin: "160px 70px", transform: env ? "scale(.15) rotate(20deg)" : "none", opacity: env ? 0 : 1, transition: "transform .8s ease-in, opacity .5s ease .25s" }}>
            <path d="M160 70 C118 16, 64 28, 80 68 C94 100, 140 94, 160 70Z" fill="url(#v6rb)" stroke="#b98a3f" strokeWidth="1.5" />
            <path d="M160 70 C202 16, 256 28, 240 68 C226 100, 180 94, 160 70Z" fill="url(#v6rb)" stroke="#b98a3f" strokeWidth="1.5" />
            <path d="M150 66 C122 40, 100 44, 98 62" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="2" strokeLinecap="round" />
            <path d="M170 66 C198 40, 220 44, 222 62" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="2" strokeLinecap="round" />
            <rect x="147" y="56" width="26" height="28" rx="9" fill="url(#v6rb)" stroke="#b98a3f" strokeWidth="1.5" />
          </g>}
        </svg>
      </div>
    </div>
  )

  const closedUi = isV6 ? (curtainOn ? curtainUi : envelopeUi) : phase !== "open" && (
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
        <SplashBg side="left" fallback={bg} />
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
        <SplashBg side="right" fallback={bg} />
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
        {!isMusicOff(inv) && dockBtn(playing ? "الصوت" : "صامت", playing ? <MusicIcon /> : <MuteIcon />, toggleMusic)}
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
            {(qrId || (editable && isQrEnabled(inv))) && <RsvpQrCard inv={inv} qrId={qrId || "preview"} name={qrId ? guestName : "اسم الضيف"} />}
            <button type="button" onClick={() => setSheet(false)} className="mt-5 px-8 py-2.5 rounded-full text-sm font-bold" style={{ background: "rgba(0,0,0,.07)" }}>
              إغلاق
            </button>
          </div>
        ) : (
          <form onSubmit={handleRSVP} className="flex flex-col gap-4">
            <EditableText id="glass-rsvp-title" as="h3" className="text-2xl font-bold text-center" style={{ color: GOLD }}>
              {noAttend ? "رسالة للعروسين" : "تأكيد الحضور"}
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
            {!noAttend && <div className="grid grid-cols-2 gap-3">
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
            </div>}
            {!noAttend && !noCompanions && attendance === "نعم" && (
              <div className="flex items-center justify-between rounded-2xl px-4 py-2.5 bg-white/55 border border-white/70">
                <span className="text-[15px]">عدد المرافقين</span>
                <div className="flex items-center gap-4">
                  <button type="button" className="h-9 w-9 rounded-full bg-white/80 text-xl" onClick={() => setCompanions(Math.max(0, companions - 1))}>−</button>
                  <span className="w-5 text-center font-bold">{compValue}</span>
                  <button type="button" className="h-9 w-9 rounded-full bg-white/80 text-xl" onClick={() => setCompanions(Math.min(maxComp, companions + 1))}>+</button>
                </div>
              </div>
            )}
            {!noNote && <textarea
              className={inputCls}
              rows={2}
              required={noAttend}
              placeholder={(inv.textStyles as any)?.["rsvp-note-ph"]?.text || (noAttend ? "اكتب رسالتك للعروسين" : "رسالة (اختياري)")}
              value={guestNote}
              onChange={(e) => setGuestNote(e.target.value)}
            />}
            <button
              type="submit"
              disabled={busy}
              className="rounded-2xl py-3.5 text-base font-bold text-white disabled:opacity-60 transition active:scale-[.98]"
              style={{ background: "linear-gradient(135deg,#d9a24a,#b9801a)", boxShadow: "0 8px 22px rgba(185,128,26,.4)" }}
            >
              {busy ? "جارٍ الإرسال..." : noAttend ? "إرسال الرسالة" : "إرسال التأكيد"}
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
            @import url('https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@400;700&family=Amiri:wght@400;700&family=Cormorant+Garamond:ital,wght@0,400;0,600;1,400;1,600&family=Tajawal:wght@300;400;500;700&display=swap');
            @keyframes glassIn { 0% { opacity:0; transform: translate3d(0,26px,0) scale(.98); filter: blur(8px) } 100% { opacity:1; transform:none; filter: blur(0) } }
            @keyframes glassFloat { 0%,100% { transform: translate3d(0,0,0) } 50% { transform: translate3d(0,-8px,0) } }
            @keyframes glassPulse { 0%,100% { box-shadow: 0 10px 40px rgba(60,30,20,.15), 0 0 0 0 rgba(255,255,255,.5) } 50% { box-shadow: 0 10px 40px rgba(60,30,20,.15), 0 0 0 18px rgba(255,255,255,0) } }
            .glass-scroll { scroll-behavior: smooth; -webkit-overflow-scrolling: touch; overscroll-behavior-y: contain; }
            .glass-scroll::-webkit-scrollbar { display: none }
            .ruqaa { font-family: 'Aref Ruqaa', serif }
          `}</style>

          <audio ref={audioRef} src={isMusicOff(inv) ? undefined : inv.musicUrl || "/music/background.mp3"} loop preload="auto" />

          <div className="absolute inset-0 overflow-y-auto overflow-x-hidden glass-scroll z-10" style={{ scrollSnapType: "none" }}>
            {scrollBg ? (
              /* القالب 5: خلفية وحدة طويلة تتحرك مع السكرول */
              <EditableBackground
                id="bg-glass-page"
                className="w-full"
                style={{ background: "#efe2d3" }}
              >
            <AddedTexts />
            {sectionsUi}
              </EditableBackground>
            ) : (
              <>
                {/* خلفية واحدة ثابتة بدون أقسام، والبطاقات تمرّ فوقها بنفس الطول */}
                <EditableBackground
                  id="bg-glass-page"
                  position="sticky"
                  className="top-0 w-full z-0"
                  style={{
                    height: "100dvh",
                    ...(isV6
                      ? { backgroundImage: `url("${BRANCHES_SIDES}"), url("${bg}")`, backgroundSize: "100% 100%, cover", backgroundPosition: "center, center", backgroundRepeat: "no-repeat, no-repeat" }
                      : sectionStyle(bg)),
                  }}
                />
                <div className="relative z-10" style={{ marginTop: "-100dvh", pointerEvents: "none" }}>
                  <AddedTexts />
            {flowUi}
                </div>
              </>
            )}
          </div>

          {closedUi}
          {dock}
          {sheetUi}

        </div>
      </DeselectSurface>
        {editable && <EditPanel />}
        {editable && (
          <BackgroundsMenu
            sections={[
              { id: "bg-glass-splash", label: "🖼 صورة الشاشة الأولى (اللي تنشق نصين)" },
              { id: "bg-glass-logo", label: "🔘 دائرة اللوقو (الشاشة الأولى)" },
              { id: "bg-glass-card-hero", label: "🪟 بطاقة القسم الأول (موضع، حجم، Blur، حد)" },
              { id: "bg-glass-card-date", label: "🪟 بطاقة التقويم (التاريخ)" },
              { id: "bg-glass-card-count", label: "🪟 بطاقة العداد التنازلي" },
              { id: "bg-glass-card-program", label: "🪟 بطاقة برنامج المناسبة" },
              { id: "bg-glass-card-venue", label: "🪟 بطاقة المكان" },
              { id: "bg-glass-card-closing", label: "🪟 بطاقة الدعاء الختامي" },
              ...(isV6
                ? [
                    { id: "bg-glass-card-story", label: "🪟 بطاقة قصتنا" },
                    { id: "bg-glass-card-gifts", label: "🪟 بطاقة الهدايا والحصالة" },
                    { id: "bg-glass-card-contact", label: "🪟 بطاقة تواصلوا معنا" },
                    { id: "bg-glass-envelope", label: "✉️ ظرف الفتح (اللون/الصورة)" },
                    { id: "bg-glass-curtain", label: "🎭 ستارة الافتتاح (صورة ستارة واحدة عريضة)" },
                    { id: "bg-glass-dove", label: "🕊️ صورة الحمامة (PNG شفاف، تواجه اليمين)" },
                    { id: "bg-glass-bow", label: "🎀 صورة الفيونكة (PNG شفاف)" },
                  ]
                : []),
              { id: "bg-glass-gallery", label: "🖼 صورة المعرض" },
              { id: "bg-glass-dock", label: "🪟 شريط الأيقونات السفلي" },
              ...secOrdered.map((d, n) => ({
                id: d.id,
                label: scrollBg ? `🖼 ${n + 1}. ${d.label} (صورة 1080×1920)` : `📑 ${n + 1}. ${d.label}`,
                orderKey: "glass-sections",
                movable: true,
                removable: !!d.custom,
                addable: scrollBg,
              })),
              ...(scrollBg
                ? [{ id: "bg-glass-page", label: "🖼 صورة افتراضية لكل الأقسام (اللي ما لها صورة)" }]
                : [{ id: "bg-glass-page", label: "🖼 خلفية الدعوة (ثابتة بدون أقسام)" }]),
            ]}
          />
        )}
        {editable && (
          <button
            onClick={() => { setSheet(false); setPhase("closed") }}
            style={{
              position: "fixed", top: 10, left: 10, zIndex: 530, padding: "9px 16px", borderRadius: 999,
              border: "1px solid rgba(255,255,255,.2)", background: "rgba(0,0,0,.65)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer",
            }}
          >
            🔄 ابدأ من الشاشة الأولى
          </button>
        )}
    </EditModeProvider>
  )
}


// ---------------------------------------------------------------------------
// الفتح الزجاجي كطبقة مستقلة: يتركّب فوق أي قالب (اختيار "طريقة الفتح" من
// بيانات الدعوة). اللوقو + انشقاق الشاشة نصين يكشف الدعوة تحته. ما فيه تعديل
// مباشر هنا: الصورة من heroBg أو من "bg-glass-splash" (إن انحفظت بقالب زجاجي).
// ---------------------------------------------------------------------------
export function GlassOpeningOverlay({ inv }: { inv: Invitation }) {
  const [phase, setPhase] = useState<"closed" | "splitting" | "done">("closed")
  useEffect(() => {
    setOpenPhase("overlay", phase === "closed" ? "start" : phase === "splitting" ? "video" : null)
    return () => setOpenPhase("overlay", null)
  }, [phase])
  const st = (inv.textStyles?.["bg-glass-splash"] || {}) as TextStyle
  const img = st.imageUrl || inv.heroBg || PLACEHOLDER_BG
  const blur = st.blur ?? 7
  useEffect(() => {
    if (phase !== "splitting") return
    const t = setTimeout(() => setPhase("done"), 1900)
    return () => clearTimeout(t)
  }, [phase])
  if (phase === "done") return null
  const half = (side: "left" | "right") => (
    <div
      className={`absolute top-0 bottom-0 ${side}-0 overflow-hidden`}
      style={{
        width: "50%",
        transform: phase === "splitting" ? `translate3d(${side === "left" ? "-101%" : "101%"},0,0)` : "translate3d(0,0,0)",
        transition: `transform 1.5s ${EASE} .35s`,
        willChange: "transform",
        boxShadow: phase === "splitting" ? (side === "left" ? "8px 0 40px rgba(0,0,0,.25)" : "-8px 0 40px rgba(0,0,0,.25)") : "none",
      }}
    >
      <div
        style={{
          position: "absolute", top: 0, bottom: 0, width: "200%", [side]: 0,
          backgroundImage: `url("${img}")`, backgroundSize: "cover", backgroundPosition: "center",
          filter: blur > 0 ? `blur(${blur}px) saturate(1.05)` : "none",
          transform: blur > 0 ? "scale(1.04)" : "none",
        }}
      />
      <div className="absolute inset-0" style={{ background: "rgba(255,248,238,.18)" }} />
    </div>
  )
  return (
    <div
      className="absolute inset-0 z-[60] overflow-hidden"
      style={{ direction: "ltr", pointerEvents: phase === "closed" ? "auto" : "none", fontFamily: "Tajawal, sans-serif" }}
      onClick={() => phase === "closed" && setPhase("splitting")}
    >
      {half("left")}
      {half("right")}
      <div
        className="absolute inset-0 flex items-center justify-center"
        style={{
          opacity: phase === "splitting" ? 0 : 1,
          transform: phase === "splitting" ? "scale(.86)" : "scale(1)",
          transition: `opacity .7s ${SOFT}, transform .9s ${SOFT}`,
          direction: "rtl",
        }}
      >
        <div
          className="rounded-full flex flex-col items-center justify-center text-center"
          style={{
            width: 168, height: 168, background: "rgba(250,232,210,.78)", backdropFilter: "blur(14px)",
            WebkitBackdropFilter: "blur(14px)", color: "#4a3a30", lineHeight: 1.5,
            boxShadow: "0 16px 36px rgba(40,20,10,.32), 0 4px 10px rgba(40,20,10,.14)",
          }}
        >
          <div className="text-xl font-bold">{inv.groom || "العريس"}</div>
          <div className="text-sm opacity-70">&amp;</div>
          <div className="text-xl font-bold">{inv.bride || "العروس"}</div>
          <div className="text-[11px] mt-1 tracking-widest opacity-60">Open</div>
        </div>
      </div>
    </div>
  )
}
