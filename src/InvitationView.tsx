import AutoScrollButton from "./AutoScrollButton"
import { useState, useEffect, useRef, useContext, type RefObject, type ReactNode } from "react"
import { Invitation, TextStyle, CustomFont } from "./types"
import { submitRSVP, uploadMedia } from "./backend"
import Reveal from "./Reveal"
import { TextRevealGateContext } from "./LiveEditor"
import { RoseIcon } from "./icons"
import GlassTemplateView, { GlassOpeningOverlay } from "./GlassTemplate"
import { SaveTheDateSection, isAddCalendarOn } from "./AddToCalendar"
import { ScrollArrow } from "./ScrollArrow"
import { WishesSection, postWish, isWishesOn } from "./WishesSection"
import { nativeOpenStyle, effectiveOpenStyle, isMusicOff } from "./openStyle"
import { PetalsOverlay, petalsConfig, setOpenPhase, useOpenPhase } from "./PetalsOverlay"
import { isQrEnabled, registerRsvpQr, RsvpQrCard } from "./rsvpQr"
import {
  EditModeProvider,
  DeselectSurface,
  EditableText,
  EditableBackground,
  EditableButton,
  EditableLinkBackground,
  EditPanel,
  DuplicableSection,
  IdPrefixContext,
  VideoGateContext,
  BackgroundsMenu,
  AddedTexts,
  withSectionOrder,
  TransitionsMenu,
  useEditMode,
} from "./LiveEditor"

// حقول انشال منها الصح بـ "تعديل البيانات": ما تدخل الدعوة نهائياً (مع مساحتها)
// صوت فيديو الفتح: لو مفعّل يشتغل الفيديو بصوته للنهاية، وبعدها تبدأ الموسيقى الأصلية
const isIntroSoundOn = (inv: any) => !!inv?.textStyles?.["intro-sound"]?.hidden
// مدة تشغيل فيديو الفتح بالملّي ثانية: null = حتى نهاية المقطع. الافتراضي: صامت 5 ثواني، وبالصوت كامل المقطع.
const introLimitMs = (inv: any, sound: boolean): number | null => {
  const t = String(inv?.textStyles?.["intro-duration"]?.text ?? "").trim()
  if (t === "full") return null
  const n = Number(t)
  if (t && isFinite(n) && n > 0) return Math.round(n * 1000)
  return sound ? null : 5000
}
const fieldOff = (inv: any, k: string) => !!inv?.textStyles?.[`field-off-${k}`]?.hidden

// فيديو خلفية القسم الأول: يبدأ لما ينتهي فيديو الفتح من مهمته (تنفتح
// الدعوة) بدل ما يشتغل خلف الباب من البداية.
function GatedBgVideo({
  play,
  ...props
}: { play: boolean } & React.VideoHTMLAttributes<HTMLVideoElement>) {
  const ref = useRef<HTMLVideoElement | null>(null)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    if (!play) return v.pause()
    // بعض الجوالات (وضع توفير الطاقة بالآيفون ومتصفحات التطبيقات) تمنع التشغيل
    // التلقائي وتعرض زر ▶ — نشغّل الفيديو بأول لمسة بأي مكان بدل ما ينتظر ضغطة على الزر.
    let cleanup = () => {}
    const arm = () => {
      const kick = () => {
        v.play().catch(() => {})
        cleanup()
      }
      window.addEventListener("pointerdown", kick, { once: true })
      window.addEventListener("touchend", kick, { once: true })
      cleanup = () => {
        window.removeEventListener("pointerdown", kick)
        window.removeEventListener("touchend", kick)
      }
    }
    v.play().catch(arm)
    const t = setTimeout(() => {
      if (v.paused && !v.ended) arm()
    }, 900)
    return () => {
      clearTimeout(t)
      cleanup()
    }
  }, [play])
  return <video ref={ref} preload="auto" autoPlay={play} {...props} />
}

// تدرّج اللمعة: لو ما فيه لون مخصص يرجع للذهبي الأصلي، وإلا يبنيه من اللون المختار.
function flashBackground(color?: string) {
  if (!color || !/^#[0-9a-fA-F]{6}$/.test(color)) {
    return "radial-gradient(circle at center, rgba(255,241,196,0.6) 0%, rgba(212,175,55,0.3) 35%, transparent 70%)"
  }
  const r = parseInt(color.slice(1, 3), 16)
  const g = parseInt(color.slice(3, 5), 16)
  const bl = parseInt(color.slice(5, 7), 16)
  return `radial-gradient(circle at center, rgba(${r},${g},${bl},0.6) 0%, rgba(${r},${g},${bl},0.3) 35%, transparent 70%)`
}

// لمعة لحظة فتح الدعوة — تُتحكم من التصميم المباشر (bg-open-flash: إخفاء=إيقاف،
// bgColor=لون) وترجع لإعدادات الدعوة (flashEnabled/flashColor) لو ما انضبط شي.
function OpenFlash({ inv }: { inv: Invitation }) {
  const { styles } = useEditMode()
  const st = styles["bg-open-flash"]
  if (inv.flashEnabled === false || st?.hidden) return null
  return (
    <div
      className="fixed inset-0 z-[60] pointer-events-none"
      style={{
        background: flashBackground(st?.bgColor || inv.flashColor),
        animation: "goldFlash 1300ms ease-in-out forwards",
      }}
    />
  )
}

// دائرة الدق (الومضة اللي تطلع بمكان الضغطة على شاشة الباب قبل دخول الدعوة) —
// لونها وإيقافها من التصميم المباشر عبر bg-knock-ripple.
function KnockRipple({ x, y }: { x: number; y: number }) {
  const { styles } = useEditMode()
  const st = styles["bg-knock-ripple"]
  if (st?.hidden) return null
  const color = st?.bgColor || "#F1D989"
  return (
    <span
      className="pointer-events-none absolute rounded-full border-2"
      style={{
        left: x,
        top: y,
        width: 70,
        height: 70,
        borderColor: color,
        animation: "knockRipple 600ms ease-out forwards",
      }}
    />
  )
}

// رفع صورة من التصميم المباشر (خلفية قسم، أو أي صورة عنصر) — يستخدم
// نفس آلية رفع الوسائط الموجودة أصلاً بالمشروع (Supabase Storage)،
// ويرجّع رابط الصورة النهائي مباشرة كنص كما يتوقعه EditModeProvider
// (onUploadImage). لو فشل الرفع (مثلاً الـ bucket مو مفعّل) نرمي خطأ
// واضح بدل ما نرجّع رابط فاضي.
async function uploadDesignImage(file: File): Promise<string> {
  const res = await uploadMedia(file, "design-uploads")
  if (!res.success || !res.url) {
    throw new Error(
      res.bucketMissing
        ? "تخزين الوسائط غير مفعّل بعد بحساب Supabase — راجع تعليمات الإعداد."
        : res.error || "تعذر رفع الصورة، حاول مرة أخرى",
    )
  }
  return res.url
}

// خيار "حذف الفتح" من لوحة الإدارة. نخزّنه كعنصر مخفي باسم intro-removed
// داخل textStyles (عمود موجود أصلاً بالقاعدة)، حتى ما نحتاج نضيف عمود
// جديد. لما يكون مفعّل: الدعوة تبدأ بشاشة "اضغط لفتح الدعوة"، ولما الضيف
// يضغط نتخطى المقطع/حركة الفتح ونوصل للقسم الأول مباشرة، بدون لمعة ولا
// تلاشي (فما يظهر أي تأثير وبعدين يختفي).
function isIntroRemoved(inv: Invitation): boolean {
  return !!inv.textStyles?.["intro-removed"]?.hidden
}

// خيار "حذف شاشة البداية" من لوحة الإدارة (مستقل عن "حذف الفتح"). نخزّنه
// كعنصر مخفي باسم start-screen-removed داخل textStyles (بدون عمود جديد).
// لما يكون مفعّل: ما تظهر شاشة "اضغط لفتح الدعوة" (ولا الدقّات الثلاث
// بالقالبين 2 و3) — فيديو الفتح يشتغل تلقائياً أول ما تنفتح الدعوة. ولو
// "حذف الفتح" مفعّل معه، تبدأ الدعوة مباشرة على القسم الأول.
function isStartScreenRemoved(inv: Invitation): boolean {
  return !!inv.textStyles?.["start-screen-removed"]?.hidden
}

// بدون ضغطة على شاشة البداية ما يبقى تفاعل من الزائر يشغّل الموسيقى،
// والمتصفحات تمنع التشغيل التلقائي للصوت — فنشغّلها مع أول لمسة/ضغطة
// بأي مكان بالصفحة.
function useStartMusicOnFirstTouch(
  audioRef: RefObject<HTMLAudioElement | null>,
  enabled: boolean,
) {
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    if (!enabled) return
    const events = ["pointerdown", "touchend", "click", "keydown"] as const
    const cleanup = () => events.forEach((e) => window.removeEventListener(e, start))
    function start() {
      audioRef.current
        ?.play()
        .then(() => {
          setBlocked(false)
          cleanup()
        })
        .catch(() => setBlocked(true))
    }
    // محاولة تشغيل تلقائي فوراً (تنجح بالمتصفحات/الحالات اللي تسمح بها)،
    // وإذا انمنعت يبقى التشغيل مع أول لمسة، ونظهر للزائر زر "اضغط لتشغيل
    // الصوت" (المتصفح يمنع الصوت قبل أي تفاعل، وما فيه طريقة لتجاوزه).
    start()
    events.forEach((e) => window.addEventListener(e, start, { passive: true }))
    return cleanup
  }, [enabled, audioRef])

  if (!enabled || !blocked) return null
  return (
    <button
      type="button"
      onClick={() => {
        audioRef.current
          ?.play()
          .then(() => setBlocked(false))
          .catch(() => {})
      }}
      style={{
        position: "fixed",
        bottom: 16,
        insetInlineEnd: 16,
        zIndex: 60,
        padding: "8px 14px",
        borderRadius: 999,
        border: "1px solid rgba(255,255,255,.35)",
        background: "rgba(0,0,0,.55)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        color: "#fff",
        fontSize: 12,
        fontWeight: 700,
        cursor: "pointer",
        boxShadow: "0 4px 14px rgba(0,0,0,.35)",
      }}
    >
      🔊 اضغط لتشغيل الصوت
    </button>
  )
}

// خلفية شاشة "اضغط لفتح الدعوة" (صورة أو مقطع) من لوحة الإدارة — محفوظة
// بعنصر door-screen-bg داخل textStyles. تظهر فوق صورة/فيديو الفتح
// الافتراضيين، وتختفي لما يبدأ فيديو الفتح يشتغل فعلاً (بدل ما تختفي لحظة
// الضغط، حتى ما تطلع صورة ثانية بالنص).
function DoorStartBackground({ inv, hidden }: { inv: Invitation; hidden: boolean }) {
  const bg = inv.textStyles?.["door-screen-bg"]
  if (hidden || (!bg?.videoUrl && !bg?.imageUrl)) return null
  return bg.videoUrl ? (
    <video
      key={bg.videoUrl}
      src={bg.videoUrl}
      autoPlay
      loop
      muted
      playsInline
      className="absolute inset-0 w-full h-full object-cover pointer-events-none"
    />
  ) : (
    <img
      src={bg.imageUrl}
      alt=""
      className="absolute inset-0 w-full h-full object-cover pointer-events-none"
    />
  )
}

interface GoldenParticle {
  id: number
  type: "heart" | "star"
  left: number
  size: number
  duration: number
  delay: number
}

// معرّف عنصر "ثيم الورد المتطاير" بنظام التصميم المباشر — عنصر واحد يتحكم
// بشكل كل الجزيئات المتطايرة دفعة وحدة (مو كل وردة لحالها). التعديل يتم من
// نفس لوحة الخصائص العادية: النص (الحقل "النص") يغيّر الرمز (✿، ❤، ★...)،
// ولون النص يغيّر لون كل الورود مرة وحدة.
const PARTICLES_THEME_ID = "particles-theme"

// معرّف عنصر "انتقال تلاشي نصوص القسم الأول" — يتحكم بمدة/سرعة ظهور
// النصوص والعناصر (بعد اختفاء الباب/الفيديو بالكامل) من لوحة التعديل
// عبر TransitionsMenu، بدل ما تكون مثبّتة بالكود (1000ms).
const DOOR_TEXT_TRANSITION_ID = "transition-door-text"

// معرّف عنصر "اللون الذهبي العام" — لون واحد يتحكم بكل الخطوط والحدود
// والتفاصيل الذهبية المنتشرة بكامل الدعوة (خط أعلى قسم برنامج الحفل،
// حدود بطاقات العداد التنازلي وتأكيد الحضور، بطاقة الآية، تلميح فتح
// الباب...) بدل ما تكون كل وحدة منها مثبّتة على #D4AF37 لحالها.
const GOLD_ACCENT_ID = "bg-invitation-gold"

// غلاف شفاف (display:contents — ما يأثر على التخطيط إطلاقاً) يقرأ اللون
// الذهبي العام من التصميم المباشر (معرّفه GOLD_ACCENT_ID) ويحقنه كمتغيّر
// CSS (--gold) على كل ما تحته. أي عنصر تحته يقدر يستخدم var(--gold) بدل
// اللون الثابت #D4AF37 حتى يتغيّر معه تلقائياً فور تعديله من اللوحة.
function GoldAccentScope({ children }: { children: ReactNode }) {
  const { styles } = useEditMode()
  const gold = styles[GOLD_ACCENT_ID]?.bgColor || "#D4AF37"
  return (
    <div className="contents" style={{ ["--gold" as string]: gold } as any}>
      {children}
    </div>
  )
}

// دائرتا الضوء الذهبي الكبيرتان (blur) خلف القسم الأول — شفافيتهم (نسبة
// الانتشار) قابلة للتحكم من التصميم المباشر عبر bg-hero-glow (0-100،
// الافتراضي 20%) بدل ما تكون مثبّتة على opacity-20 دايمًا.
function HeroGlow({ hasImage = false }: { hasImage?: boolean }) {
  const { styles } = useEditMode()
  const st = styles["bg-hero-glow"]
  if (st?.hidden) return null
  // لو القسم الأول فيه صورة مخصصة نخلي ألوانها زي ما هي: بدون وهج ذهبي فوقها
  // (إلا لو انضبط الوهج صراحة من التصميم المباشر)
  if (hasImage && st?.size === undefined) return null
  const opacity = (st?.size ?? 20) / 100
  const bg = st?.bgColor ? { backgroundColor: st.bgColor } : undefined
  return (
    <div className="absolute inset-0 pointer-events-none" style={{ opacity }}>
      <div className="absolute w-[500px] h-[500px] rounded-full bg-[var(--gold)] blur-[180px] top-[-150px] right-[-120px]" style={bg} />
      <div className="absolute w-[400px] h-[400px] rounded-full bg-[var(--gold)] blur-[180px] bottom-[-180px] left-[-120px]" style={bg} />
    </div>
  )
}

// الوردتان (❁) المجاورتان لعنوان "برنامج الحفل" — لونهم مستقل تمامًا عن
// اللون الذهبي العام (بطلب مستخدم)، وله عنصر تحكم خاص فيه لحاله بقائمة
// الخلفيات (bg-schedule-title-flowers).
function ScheduleTitleFlower() {
  return null
}

// الورود/الجزيئات المتطايرة بالخلفية محذوفة بطلب المستخدم — نخلي العنصر
// فاضي (ما يرسم شي) حتى ما نكسر الاستدعاءات بالقوالب الثلاثة.
function FloatingParticles(_props: { particles: GoldenParticle[] }) {
  return null
}

// ارتفاع حاوية التمرير الفعلي (بالبكسل) — القسم الأول يتمدد ليملأ الشاشة
// بالضبط بغض النظر عن وحدات vh/dvh اللي تختلف بين المتصفحات والأجهزة
// (خصوصاً الشاشات العمودية والتابلت).
function useContainerHeight(ref: RefObject<HTMLElement | null>) {
  const [h, setH] = useState<number | undefined>(undefined)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setH(el.clientHeight || undefined)
    update()
    window.addEventListener("resize", update)
    window.addEventListener("orientationchange", update)
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null
    ro?.observe(el)
    return () => {
      window.removeEventListener("resize", update)
      window.removeEventListener("orientationchange", update)
      ro?.disconnect()
    }
  }, [ref])
  return h
}

// حاوية نصوص وعناصر القسم الأول (اسم العريس/العروسة، التاريخ، رسالة
// الترحيب...) — تتلاشى للظهور بعد ما يختفي الباب/الفيديو بالكامل
// (doorRemoved)، مو بنفس لحظته. مدة وسرعة هذا التلاشي قابلة للتحكم من
// لوحة "⏱️ الانتقالات" بوضع التصميم المباشر (شوف TransitionsMenu)
// بدل ما تكون مثبّتة بالكود.
const DOOR_DESIGN_WIDTH = 430
const DOOR_DESIGN_HEIGHT = 920

// يغلّف نصوص الواجهة الأولى ببوابة: حركة ظهور النصوص (نمط الظهور من التصميم
// المباشر) ما تبدأ إلا بعد ما يختفي الباب.
function DoorTextReveal(props: {
  doorRemoved: boolean
  minHeight?: number
  children: ReactNode
}) {
  return (
    <TextRevealGateContext.Provider value={props.doorRemoved}>
      <DoorTextRevealInner {...props} />
    </TextRevealGateContext.Provider>
  )
}

function DoorTextRevealInner({
  doorRemoved,
  minHeight: minHeightProp,
  children,
}: {
  doorRemoved: boolean
  minHeight?: number
  children: ReactNode
}) {
  const { styles } = useEditMode()
  // لو غيّرتي ارتفاع القسم الأول من التصميم المباشر (bg-hero-section) نستخدمه
  const heroVh = styles["bg-hero-section"]?.sectionHeight
  const minHeight =
    heroVh && typeof window !== "undefined"
      ? Math.round((window.innerHeight * heroVh) / 100)
      : minHeightProp
  const st = styles[DOOR_TEXT_TRANSITION_ID] || {}
  const duration = st.duration ?? 1000
  const easing = st.easing || "ease"

  // معاينة اللابتوب/الشاشة العمودية (embed=1): ارتفاع الشاشة هنا أقصر من
  // ارتفاع الجوال اللي انصمم عليه القسم الأول، فتتداخل العناصر (التاريخ
  // و"مرر للأسفل"...). نرتّب المحتوى على ارتفاع جوال كامل ثم نصغّره بنسبة
  // بسيطة (zoom) ليتسع بالضبط بارتفاع الشاشة، والخلفية تبقى بعرض كامل.
  const embedded =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("embed") === "1"
  const debug =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("debug") === "1"
  const zoom =
    embedded && minHeight && minHeight < DOOR_DESIGN_HEIGHT
      ? minHeight / DOOR_DESIGN_HEIGHT
      : 1

  // حماية من التداخل بالمعاينة المكبّرة: لو أي عنصر بالكتلة الوسطى (التاريخ
  // مثلاً، بعد إزاحته من التصميم المباشر) لمس "مرر للأسفل" نرفع الكتلة
  // للأعلى بالقدر اللازم بس. ما يمسّ شي لو ما فيه تداخل.
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!embedded) return
    const root = rootRef.current
    if (!root) return
    const run = () => {
      const n = root.children.length
      const blk = root.children[n - 2] as HTMLElement | undefined
      const hint = root.children[n - 1] as HTMLElement | undefined
      if (!blk || !hint) return
      blk.style.transform = ""
      let hintTop = hint.getBoundingClientRect().top
      hint.querySelectorAll("*").forEach((n) => {
        const r = n.getBoundingClientRect()
        if (r.width > 0 && r.height > 0) hintTop = Math.min(hintTop, r.top)
      })
      let maxBottom = -Infinity
      blk.querySelectorAll("*").forEach((n) => {
        const r = n.getBoundingClientRect()
        if (r.width > 0 && r.height > 0) maxBottom = Math.max(maxBottom, r.bottom)
      })
      const over = maxBottom - (hintTop - 10)
      if (over > 0) blk.style.transform = `translateY(${-over / zoom}px)`
    }
    run()
    const timers = [200, 700, 1500, 3000].map((t) => window.setTimeout(run, t))
    window.addEventListener("resize", run)
    return () => {
      timers.forEach(clearTimeout)
      window.removeEventListener("resize", run)
    }
  }, [embedded, zoom, minHeight, doorRemoved, children])

  return (
    <div
      ref={rootRef}
      className="relative z-20 w-full max-w-3xl mx-auto px-5 py-6 flex flex-col justify-between h-full min-h-dvh"
      style={{
        minHeight,
        ...(zoom < 1
          ? {
              zoom,
              width: DOOR_DESIGN_WIDTH,
              maxWidth: "none",
              height: DOOR_DESIGN_HEIGHT,
              minHeight: DOOR_DESIGN_HEIGHT,
            }
          : null),
        opacity: doorRemoved ? 1 : 0,
        // الإخفاء فوري (بدون transition) — التلاشي المقصود اتجاه واحد بس:
        // الظهور بعد اختفاء الباب.
        transition: doorRemoved ? `opacity ${duration}ms ${easing}` : "none",
      }}
    >
      {debug && (
        <div
          style={{
            position: "fixed",
            top: 4,
            left: 4,
            zIndex: 9999,
            background: "rgba(0,0,0,.75)",
            color: "#0f0",
            font: "12px monospace",
            padding: "2px 6px",
            direction: "ltr",
          }}
        >
          embed={String(embedded)} fullH={String(minHeight)} zoom={zoom.toFixed(2)} vw={window.innerWidth} vh={window.innerHeight}
        </div>
      )}
      {children}
    </div>
  )
}

// رابط الموقع اللي يحطه المشرف بلوحة التحكم أحياناً يكون ناقص البروتوكول
// (مثلاً "maps.google.com/..." أو "goo.gl/maps/xyz" بدون "https://" بالأول)
// — بهالحالة يعامله المتصفح كرابط داخلي نسبي لموقعنا نفسه فيصير الزر ما
// يسوي شي فعلياً (أو يوديك لصفحة غير موجودة بنفس الدومين) بدل ما يفتح
// خرائط جوجل. هذي الدالة تتأكد إن الرابط دايماً يبدأ ببروتوكول صحيح قبل
// ما نستخدمه بـ href، وترجع الرابط الافتراضي لو الحقل فاضي.
function normalizeExternalUrl(url: string | undefined, fallback: string): string {
  const trimmed = (url ?? "").trim()
  if (!trimmed) return fallback
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

// برنامج الحفل الافتراضي — يُستخدم لو الدعوة ما عندها جدول مخصص محفوظ
// (schedule فاضي أو غير موجود، مثلاً دعوات قديمة قبل إضافة هالحقل).
export const DEFAULT_SCHEDULE = [
  { label: "استقبال الضيوف", time: "٧:٠٠ مساءً" },
  { label: "عقد القران", time: "٧:٣٠ مساءً" },
  { label: "العشاء", time: "٩:٠٠ مساءً" },
]

// مسار برنامج الحفل: خط ذهبي رفيع يربط النقاط الذهبية، ووردة زخرفية
// تبدأ من أول نقطة ذهبية (استقبال الضيوف) وتنزل تدريجياً مع تمرير
// الصفحة لتصل آخر نقطة (العشاء). نعتمد على موضع أول وآخر نقطة فعلياً
// (بدل نسب ثابتة) حتى تبقى الوردة مثبتة على الخط بالضبط مهما تغيّر ارتفاع
// الأسطر. نربطها بحاوية السكرول الفعلية عبر containerRef (مو window، لأن
// صفحة الدعوة تستخدم div داخلي قابل للتمرير بدل الصفحة نفسها).
function ScheduleTrack({
  items,
  containerRef,
}: {
  items: { label: string; time: string }[]
  containerRef: RefObject<HTMLDivElement | null>
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const firstDotRef = useRef<HTMLSpanElement>(null)
  const lastDotRef = useRef<HTMLSpanElement>(null)
  const [line, setLine] = useState({ top: 0, bottom: 0 })
  const [flowerTop, setFlowerTop] = useState(0)
  // نقطة ◆ بين البنود بدون خلفية (كانت بخلفية بلون القسم وتبان مربعات سودا فوق صورة الخلفية).
  const { styles } = useEditMode()
  const idPre = useContext(IdPrefixContext)
  // لون الوردة المتحركة — نقرأه هنا (مو بس جوّا EditableText) حتى نقدر
  // نستخدمه بتوهج الظل (drop-shadow) لحظة تحريكها بنفس اللون المختار.
  const flowerColor = styles[idPre + "schedule-flower-icon"]?.color || "#D4AF37"
  // لون الخط الرفيع الواصل بين النقاط — قابل للتغيير من قائمة "الخلفيات"
  // بالتصميم المباشر (معرّفه bg-schedule-line)، بنفس آلية لون خلفية القسم.
  const lineColor = styles[idPre + "bg-schedule-line"]?.bgColor || "#D4AF37"

  useEffect(() => {
    const container = containerRef.current
    const track = trackRef.current
    const firstDot = firstDotRef.current
    const lastDot = lastDotRef.current
    if (!container || !track || !firstDot || !lastDot) return

    let ticking = false
    const update = () => {
      ticking = false
      const containerRect = container.getBoundingClientRect()
      const trackRect = track.getBoundingClientRect()
      const firstRect = firstDot.getBoundingClientRect()
      const lastRect = lastDot.getBoundingClientRect()

      // موضع أول وآخر نقطة نسبةً لأعلى المسار (ثابت، ما يتغير إلا بتغيير الحجم)
      const trackTop = firstRect.top + firstRect.height / 2 - trackRect.top
      const trackBottom = lastRect.top + lastRect.height / 2 - trackRect.top
      setLine({ top: trackTop, bottom: trackBottom })

      // تقدّم التمرير: 0 لما توصل أول نقطة منتصف الشاشة المرئية للحاوية،
      // و1 لما توصل آخر نقطة نفس المنتصف — فتتحرك الوردة تدريجياً بينهما.
      const containerCenter = containerRect.top + containerRect.height / 2
      const start = trackRect.top + trackTop
      const end = trackRect.top + trackBottom
      let progress = end === start ? 0 : (containerCenter - start) / (end - start)
      progress = Math.max(0, Math.min(1, progress))

      setFlowerTop(trackTop + (trackBottom - trackTop) * progress)
    }
    const handleScroll = () => {
      if (!ticking) {
        ticking = true
        requestAnimationFrame(update)
      }
    }

    update()
    container.addEventListener("scroll", handleScroll, { passive: true })
    window.addEventListener("resize", handleScroll)
    return () => {
      container.removeEventListener("scroll", handleScroll)
      window.removeEventListener("resize", handleScroll)
    }
  }, [containerRef])

  return (
    <div ref={trackRef} className="relative">
      {/* الخط الذهبي الرفيع الواصل بين النقاط — لونه قابل للتغيير من قائمة
          "الخلفيات" بالتصميم المباشر (معرّفه bg-schedule-line) */}
      <EditableBackground
        id="bg-schedule-line"
        className="absolute left-1/2 -translate-x-1/2 w-px opacity-25"
        style={{ top: line.top, height: Math.max(0, line.bottom - line.top), backgroundColor: lineColor }}
        position="absolute"
      />
      {/* الوردة المتحركة فوق الخط — نحركها بـ transform (مو top) حتى تكون
          الحركة أنعم (GPU-accelerated)، ومدة أطول مع تسارع طبيعي بدل القفز
          الخطي. z-20 حتى تطلع دايماً فوق النقاط الذهبية. */}
      <div
        className="absolute left-1/2 top-0 z-20 flex items-center justify-center pointer-events-none will-change-transform"
        style={{
          transform: `translate(-50%, calc(${flowerTop}px - 50%))`,
          transition: "transform 450ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <span
          className="text-2xl"
          style={{
            color: flowerColor,
            filter: "drop-shadow(0 0 10px rgba(212,175,55,0.45))",
          }}
        >
          <EditableText id="schedule-flower-icon">
            <RoseIcon />
          </EditableText>
        </span>
      </div>

      {items.map((item, i) => (
        <div
          key={`${i}-${item.label}`}
          className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 py-6"
        >
          <span className="text-right custom-font-tajawal">
            <EditableText id={`schedule-item-${i}-label`}>
              {item.label}
            </EditableText>
          </span>
          <span
            ref={
              i === 0
                ? firstDotRef
                : i === items.length - 1
                  ? lastDotRef
                  : undefined
            }
            className="relative z-10 px-1 text-[var(--gold)] text-xs"
          >
            <EditableText id="schedule-bullet-icon">◆</EditableText>
          </span>
          <span className="text-left font-bold text-[#F1D989] custom-font-amiri">
            <EditableText id={`schedule-item-${i}-time`}>
              {item.time}
            </EditableText>
          </span>
        </div>
      ))}
    </div>
  )
}

function WisalTemplateView({
  inv,
  editable = false,
  onStylesChange,
  customFonts = [],
  skipIntro = false,
  silent = false,
  onDoorOpened,
}: {
  inv: Invitation
  editable?: boolean
  onStylesChange?: (styles: Record<string, TextStyle>) => void
  customFonts?: CustomFont[]
  skipIntro?: boolean
  // لما الباب يشتغل كطبقة فتح فوق قالب ثاني: صامت + يبلّغ لما ينفتح
  silent?: boolean
  onDoorOpened?: () => void
}) {
  const introRemoved = isIntroRemoved(inv)
  const startRemoved = isStartScreenRemoved(inv)
  // بوضع "التصميم المباشر" نعرض شاشة البداية دايماً (المصمم يحتاج يشوفها
  // ويعدّلها)، والتخطي يطبّق بس عند الزوّار.
  const hideStartUi = startRemoved && !editable
  const startsOpened = skipIntro || (startRemoved && introRemoved && !editable)
  const [isOpen, setIsOpen] = useState(startsOpened)
  useEffect(() => { if (isOpen) onDoorOpened?.() }, [isOpen])
  const [isPlaying, setIsPlaying] = useState(false)
  useEffect(() => {
    setOpenPhase(silent ? "overlay" : "body", isOpen ? "open" : isPlaying ? "video" : "start")
    return () => { if (silent) setOpenPhase("overlay", null) }
  }, [isOpen, isPlaying])
  const [introVideoPlaying, setIntroVideoPlaying] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const timeoutRef = useRef<NodeJS.Timeout | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const fullH = useContainerHeight(scrollContainerRef)
  const [particles, setParticles] = useState<GoldenParticle[]>([])

  // نحسب الوقت المتبقي فعلياً بالاعتماد على موعد المناسبة (eventDateTime).
  // لو الدعوة ما عندها موعد محدد (دعوات قديمة قبل إضافة هالحقل)، نرجع
  // لنفس القيم الافتراضية اللي كانت موجودة سابقاً حتى ما ينكسر العرض.
  const calcTimeLeft = () => {
    if (!inv.eventDateTime) {
      return { days: 108, hours: 14, minutes: 51, seconds: 12 }
    }
    const diff = new Date(inv.eventDateTime).getTime() - Date.now()
    if (isNaN(diff) || diff <= 0) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0 }
    }
    return {
      days: Math.floor(diff / (1000 * 60 * 60 * 24)),
      hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((diff / (1000 * 60)) % 60),
      seconds: Math.floor((diff / 1000) % 60),
    }
  }

  const [timeLeft, setTimeLeft] = useState(calcTimeLeft)
  const [attendance, setAttendance] = useState("نعم")
  const [companions, setCompanions] = useState(0)
  // خيارات المرافقين (من لوحة التحكم): إخفاء الخانة أو تحديد أقصى عدد

  const noCompanions = !!inv.textStyles?.["rsvp-companions"]?.hidden
  const noAttend = !!inv.textStyles?.["rsvp-attend"]?.hidden // وضع «رسالة للعروسين» بدل تأكيد الحضور
  const noNote = !!inv.textStyles?.["rsvp-note"]?.hidden

  const maxCompanions = Math.max(0, Math.min(20, inv.textStyles?.["rsvp-companions"]?.max ?? 20))

  const companionsValue = noCompanions || noAttend ? 0 : Math.min(companions, maxCompanions)
  const [guestName, setGuestName] = useState("")
  const [guestNote, setGuestNote] = useState("")
  const [submitted, setSubmitted] = useState(false)
  // معاينة شاشة "بعد تأكيد الحضور" بوضع التصميم المباشر فقط (تتيح تعديلها)
  const [previewSuccess, setPreviewSuccess] = useState(false)
  const [qrId, setQrId] = useState<string | null>(null)
  const [qrFull, setQrFull] = useState(false)
  const [qrDup, setQrDup] = useState(false)
  const [showFlash, setShowFlash] = useState(false)
  // يصير true من لحظة ما الضيف يضغط "إرسال التأكيد" لحد ما الطلب يخلص —
  // نعطّل الزر ونعرض مؤشر تحميل عليه عشان الضيف يتأكد إن ضغطته سجّلت.
  const [isSubmitting, setIsSubmitting] = useState(false)
  // بعض متصفحات الجوال (خصوصاً Safari بالآيفون) عندها خلل معروف: طبقة
  // كانت شغالة فوق الشاشة (position:absolute) لو انخفت بس بـ opacity+
  // pointer-events-none (بدون ما تنشال فعلياً من الصفحة)، أحياناً توقف
  // التمرير باللمس حتى لو صارت شفافة تماماً — كإنها تفضل "عالقة" بمنطقة
  // اكتشاف اللمس. الحل الأضمن: نشيل طبقة "اضغط لفتح الدعوة" كلياً من
  // الشجرة (unmount) بعد ما تخلص حركة التلاشي (نفس مدة duration-[1400ms])،
  // بدل الاعتماد على opacity/pointer-events فقط.
  const [doorRemoved, setDoorRemoved] = useState(startsOpened)
  const [doorBgVideoFailed, setDoorBgVideoFailed] = useState(false)
  // بوضع "التصميم المباشر" ما نتخطى شاشة الباب أبداً — تظهر وتتصرف
  // بالضبط زي ما يشوفها الضيف (تُضغط لتنتقل لحركة الفتح ثم لمحتوى
  // الدعوة)، حتى يقدر المصمم يشرف على الخطوات الثلاث كلها لا بس الأخيرة.
  const doorCardVisible = !doorRemoved

  const generateGoldenParticles = () => {
    const items: GoldenParticle[] = []
    for (let i = 0; i < 25; i++) {
      items.push({
        id: i,
        type: i % 2 === 0 ? "heart" : "star",
        left: Math.random() * 92 + 4,
        size: Math.random() * 8 + 8,
        duration: Math.random() * 8 + 10,
        delay: Math.random() * 5,
      })
    }
    setParticles(items)
  }

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calcTimeLeft())
    }, 1000)
    return () => clearInterval(timer)
  }, [inv.eventDateTime])

  // بوضع "التصميم المباشر" ما نتخطى خطوات فتح الدعوة — يشوف المصمم
  // شاشة الباب المغلق أول شي (زي أي زائر بالظبط)، ويضغط عليها بنفسه
  // لينتقل لحركة الفتح ثم لمحتوى الدعوة، حتى يقدر يعدّل ويشرف على
  // الخطوات الثلاث كلها (الباب، حركة الفتح/الدق، ثم المحتوى) لا بس
  // الخطوة الأخيرة. زر "🔄 ابدأ من شاشة الباب" تحت يرجّعه لأول خطوة
  // بأي وقت أثناء التصميم.

  // معاينة بدون فيديو الفتح (skipIntro) — بما إن isOpen/doorRemoved
  // بدؤوا true من الأساس، نولّد الورد المتطاير مرة وحدة فقط أول ما
  // تفتح الصفحة، حتى يطلع نفس تأثير لحظة اكتمال الفتح العادية.
  useEffect(() => {
    if (startsOpened) generateGoldenParticles()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // "حذف شاشة البداية": نشغّل فيديو الفتح تلقائياً أول ما تنفتح الدعوة بدل
  // ما نستنى ضغطة الزائر. لو المتصفح منع التشغيل التلقائي، التشغيل يفشل
  // وننتقل للمحتوى مباشرة (catch) فما يعلق الزائر.
  const autoStartedRef = useRef(false)
  useEffect(() => {
    if (!hideStartUi || introRemoved || skipIntro || autoStartedRef.current) return
    autoStartedRef.current = true
    handleDoorTap()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const musicHint = useStartMusicOnFirstTouch(audioRef, !isMusicOff(inv) && (hideStartUi || (startsOpened && !editable)))

  // إعادة تشغيل تلاشي نصوص القسم الأول عند الطلب (زر "▶ جرّب الآن" بلوحة
  // الانتقالات) — نخفي النصوص فوراً (بدون أي انتقال مرئي لهالخطوة نفسها)
  // ثم نرجعها تظهر بالإطار التالي، حتى تشتغل حركة CSS transition من جديد
  // بنفس المدة/السرعة المختارة حالياً، وتشوف المصمم النتيجة النهائية فوراً.
  const replayDoorTextTransition = () => {
    setDoorRemoved(false)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setDoorRemoved(true))
    })
  }

  const completeOpening = () => {
    audioRef.current?.play().catch(() => {})
    setIsOpen((prev) => {
      if (!prev) {
        generateGoldenParticles()
        if (introRemoved) {
          // خيار "حذف الفتح": بدون لمعة وبدون تلاشي — نشيل شاشة الباب
          // فوراً ونوصل للقسم الأول مباشرة.
          setDoorRemoved(true)
        } else {
          setShowFlash(true)
          setTimeout(() => setShowFlash(false), 1300)
          // نفس مدة "transition-opacity duration-[1400ms]" لطبقة الباب، زائد
          // هامش بسيط، حتى تخلص اللمعة وتلاشي الصورة سوا بدون قفزة بينهم.
          setTimeout(() => setDoorRemoved(true), 1450)
        }
      }
      return true
    })
    setIsPlaying(false)
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
  }

  const handleDoorTap = () => {
    if (isOpen) return
    if (isPlaying) {
      videoRef.current?.pause()
      completeOpening()
      return
    }
    // "تخطي فيديو الفتح": نبقي شاشة "اضغط لفتح الدعوة" (الخطوة الأولى)
    // زي ما هي، بس لما الضيف يضغط نفتح المحتوى فوراً بدون ما نشغّل
    // فيديو/حركة الفتح.
    if (inv.skipIntroVideo || introRemoved) {
      completeOpening()
      return
    }
    setIsPlaying(true)
    if (!isIntroSoundOn(inv)) audioRef.current?.play().catch(() => {})
    if (videoRef.current) {
      const v = videoRef.current
      const introSound = isIntroSoundOn(inv)
      if (introSound) v.muted = false
      v.play().catch(() => {
        if (!introSound) return completeOpening()
        v.muted = true // المتصفح منع الصوت: نشغّله صامت
        v.play().catch(() => completeOpening())
      })
      // الحد الأقصى 5 ثواني يُحسب من لحظة ما يبدأ الفيديو فعلياً يشتغل (مو من
      // طلب التشغيل)، عشان لو الفيديو تأخر بالتحميل ما نقطعه قبل ما يبان.
      // ولو ما بدأ أبداً خلال 12 ثانية نكمل للمحتوى.
      v.addEventListener(
        "playing",
        () => {
          if (timeoutRef.current) clearTimeout(timeoutRef.current)
          const lim = introLimitMs(inv, introSound)
          if (lim !== null) timeoutRef.current = setTimeout(() => {
            v.pause()
            completeOpening()
          }, lim)
        },
        { once: true },
      )
      timeoutRef.current = setTimeout(() => {
        v.pause()
        completeOpening()
      }, 12000)
    } else {
      completeOpening()
    }
  }

  const handleRSVP = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return
    setIsSubmitting(true)

    try {
      // لو الدعوة فيها باركود وانتهى العدد المحدد: ما نقبل تأكيد الحضور أبداً
      setQrFull(false)
      setQrDup(false)
      if (!editable && !noAttend && isQrEnabled(inv) && attendance === "نعم" && guestName.trim()) {
        const r = await registerRsvpQr(inv, guestName, attendance, companionsValue, guestNote)
        if (r.full) {
          setQrFull(true)
          return
        }
        if (r.dup) {
          setQrDup(true)
          return
        }
        if (r.existing && r.id) {
          // سجّل قبل: نعرض له باركوده القديم بدون إعادة تسجيل ولا إرسال للشيت
          if (r.name) setGuestName(r.name)
          setQrId(r.id)
          setSubmitted(true)
          return
        }
        if (r.id) setQrId(r.id)
      }
      // يترسل فعلياً لشيت جوجل بس لو الدعوة عندها sheetId (دعوة خاصة
      // اتنشأت من لوحة تحكم). بدونه تبقى معاينة محلية فقط زي قبل.
      if (inv.sheetId) {
        const result = await submitRSVP({
          sheetId: inv.sheetId,
          name: guestName,
          attendance: noAttend ? "رسالة فقط" : attendance,
          companions: companionsValue,
          message: guestNote,
        })
        if (!result.success) {
          console.error("فشل إرسال تأكيد الحضور للشيت")
        }
      }

      if (!editable && (noAttend || (isWishesOn(inv) && attendance === "نعم")) && guestNote.trim() && guestName.trim()) void postWish(inv, guestName, guestNote)
      setSubmitted(true)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <EditModeProvider
      editable={editable}
      initialStyles={inv.textStyles || {}}
      onStylesChange={onStylesChange}
      onUploadImage={uploadDesignImage}
      customFonts={customFonts}
    >
    <VideoGateContext.Provider value={doorRemoved}>
    <DeselectSurface>
    <GoldAccentScope>
    <div
      className="relative h-full w-full bg-[#FAF7F2] text-[#3D312A] font-sans overflow-hidden"
      dir="rtl"
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@400;700&family=Amiri:wght@400;700&family=Tajawal:wght@400;500;700&display=swap');
        @keyframes goldenParticle {
          0% { transform: translate3d(0, 0, 0) rotate(0deg); opacity: 0; }
          15% { opacity: 0.6; }
          85% { opacity: 0.6; }
          100% { transform: translate3d(15px, -110vh, 0) rotate(360deg); opacity: 0; }
        }
        @keyframes goldLine{
0%{transform:translateX(-120%)}
100%{transform:translateX(350%)}
}
@keyframes fadeInUp{
0%{opacity:0}
100%{opacity:1}
}
        @keyframes bounceDown {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(8px); }
        }
        @keyframes goldFlash {
          0% { opacity: 0; }
          45% { opacity: 0.85; }
          100% { opacity: 0; }
        }
        .royal-scroll::-webkit-scrollbar { display: none; }
        .royal-scroll {
          -webkit-overflow-scrolling: touch;
          overscroll-behavior-y: contain;
          touch-action: pan-x pan-y pinch-zoom;
        }
        .custom-font-ruqaa { font-family: 'Aref Ruqaa', serif; }
        .custom-font-amiri { font-family: 'Amiri', serif; }
        .custom-font-tajawal { font-family: 'Tajawal', sans-serif; }
      `}</style>

      <audio
        ref={audioRef}
        muted={silent}
        src={isMusicOff(inv) ? undefined : inv.musicUrl || "/music/background.mp3"}
        loop
      />
      {musicHint}

      {/* لمعة ذهبية لحظة فتح الدعوة */}
      {showFlash && <OpenFlash inv={inv} />}

      <div
        ref={scrollContainerRef}
        className="absolute inset-0 overflow-y-auto overflow-x-hidden z-10 royal-scroll"
      >
        <div className="relative w-full">
          <AddedTexts />
          {/* القسم الأول مع الخلفية والزهور — إما صورة أو مقطع فيديو
              (لو المستخدم ما اختار وحدة منهم، نرجع للافتراضي: صورة + فيديو
              خفيف فوقها، بنفس الشكل الأصلي) */}
          <EditableBackground
            id="bg-hero-section"
            className="relative min-h-dvh w-full flex flex-col justify-between overflow-hidden text-[#FDFBF7] animate-[fadeInUp_1s] bg-cover bg-center"
            style={{
              minHeight: fullH,
              ...(inv.doorBgVideo && !doorBgVideoFailed
                ? { backgroundColor: "#000" }
                : {
                    backgroundImage: `url("${inv.heroBg || "/images/hero-bg.jpg"}")`,
                  }),
            }}
          >
            <div className="absolute top-0 left-0 w-full h-[3px] overflow-hidden z-50">
              <div className="h-full w-[35%] bg-gradient-to-r from-transparent via-[var(--gold)] to-transparent animate-[goldLine_3s_linear_infinite]" />
            </div>
            <HeroGlow hasImage={!!(inv.heroBg || inv.textStyles?.["bg-hero-section"]?.imageUrl)} />
            {(inv.doorBgVideo || (!inv.heroBg && !inv.textStyles?.["bg-hero-section"]?.imageUrl)) && !doorBgVideoFailed && (
              <GatedBgVideo
                key={inv.doorBgVideo || "default-door-bg"}
                src={inv.doorBgVideo || "/videos/door-bg.mp4"}
                play={isOpen || editable}
                loop={!inv.textStyles?.["door-video-loop"]?.hidden}
                muted
                playsInline
                onError={() => setDoorBgVideoFailed(true)}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none z-0"
              />
            )}
            <div className="absolute inset-0 pointer-events-none z-0" />


            <FloatingParticles particles={particles} />

            <DoorTextReveal doorRemoved={doorRemoved} minHeight={fullH}>
              <div />
              <div className="my-auto flex flex-col items-center text-center">
                <p className="text-base md:text-lg tracking-widest text-[#E8DCC4] mb-2 custom-font-amiri">
                  <EditableText id="intro-title">دعوة زفاف</EditableText>
                </p>
                <span className="text-[var(--gold)] text-xl mb-4">
                  <EditableText id="intro-icon">✿</EditableText>
                </span>
                {!fieldOff(inv, "groom") && (<h1 className="text-5xl min-[380px]:text-6xl min-[440px]:text-7xl md:text-9xl max-w-full break-words text-white mb-1 leading-none custom-font-ruqaa drop-shadow-2xl">
                  <EditableText id="groom">{inv.groom}</EditableText>
                </h1>)}
                {!fieldOff(inv, "groom") && !fieldOff(inv, "bride") && (<span className="text-3xl text-[var(--gold)] my-3 custom-font-ruqaa">
                  <EditableText id="names-separator">و</EditableText>
                </span>)}
                {!fieldOff(inv, "bride") && (<h1 className="text-5xl min-[380px]:text-6xl min-[440px]:text-7xl md:text-9xl max-w-full break-words text-white mt-1 leading-none custom-font-ruqaa drop-shadow-2xl">
                  <EditableText id="bride">{inv.bride}</EditableText>
                </h1>)}
                <div className="mt-8 space-y-2">
                  <p className="text-xl md:text-2xl text-[#FDFBF7] custom-font-amiri">
                    <EditableText id="date">{inv.date}</EditableText>
                  </p>
                  <p className="text-base md:text-lg text-[#E8DCC4] custom-font-tajawal">
                    <EditableText id="welcome-message">
                      فتحنا باب فرحتنا... وطارت البشائر تدعوكم
                    </EditableText>
                  </p>
                </div>
              </div>
              <div className="mb-4 flex flex-col items-center opacity-80">
                <p className="text-sm tracking-widest text-[#E8DCC4] mb-1 custom-font-tajawal">
                  <EditableText id="scroll-hint">مرر للأسفل</EditableText>
                </p>
                <ScrollArrow inv={inv} />
              </div>
            </DoorTextReveal>
          </EditableBackground>

          {/* الأقسام السفلية (مكبرة بنسبة 20%) */}
          <div className="w-full bg-[#FAF7F2] text-[#3D312A] relative z-20 flex flex-col">
            {/* قسم الآية وبطاقة الدعوة والعداد التنازلي — خلفية كريمية
                (قابلة للتلوين أو وضع صورة من التصميم المباشر) */}
<DuplicableSection sectionKey="verse">
            <EditableBackground
              id="bg-verse-section"
              className="py-24 px-6 flex flex-col items-center"
              style={{ backgroundColor: "#FAF7F2" }}
            >
              {!fieldOff(inv, "verse") && (<Reveal write className="text-center max-w-xl mb-20">
                <p
                  className="whitespace-pre-line leading-loose text-[#5A4A3C] custom-font-amiri break-keep"
                  style={{ fontSize: "clamp(1rem, 4.2vw, 1.5rem)" }}
                >
                  <EditableText id="verse">{inv.verse}</EditableText>
                </p>
              </Reveal>)}

              {/* بطاقة الدعوة التقليدية — نص تقليدي مكوّن من 9 أسطر منفصلة
                  (كل سطر EditableText مستقل، قابل للتعديل والتحكم بحجمه
                  ولونه من التصميم المباشر لكل دعوة على حدة) */}
              <Reveal write className="text-center max-w-lg mb-20">
                <p className="text-base text-[#8C7A6B] mb-6 custom-font-amiri">
                  <EditableText id="invite-line-1">
                    اللهم بارك لهما وبارك عليهما واجمع بينهما في خير
                  </EditableText>
                </p>

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-loose custom-font-amiri mb-1">
                  <EditableText id="invite-line-2">في ليلة جميلة</EditableText>
                </p>
                <p className="text-lg md:text-xl text-[#5A4A3C] leading-loose custom-font-amiri mb-6">
                  <EditableText id="invite-line-3">يضوي الفرح بعالي سماها</EditableText>
                </p>

                <h3 className="text-2xl md:text-3xl font-bold text-[#4A3B2C] mb-6 custom-font-amiri">
                  <EditableText id="invite-line-4">تتشرف</EditableText>
                </h3>

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-relaxed custom-font-amiri mb-6">
                  <EditableText id="invite-line-5">
                    {inv.groomFamily || "عائلة العريس"} و {inv.brideFamily || "عائلة العروس"}
                  </EditableText>
                </p>

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-relaxed custom-font-amiri mb-8">
                  <EditableText id="invite-line-6">
                    بدعوتكم لحضور حفل زفاف نجلهم وابنتهم
                  </EditableText>
                </p>

                {(!fieldOff(inv, "groom") || !fieldOff(inv, "bride")) && (<h2 className="text-4xl md:text-5xl font-bold text-[#4A3B2C] mb-8 custom-font-amiri">
                  <EditableText id="invite-line-7">
                    {[!fieldOff(inv, "groom") && inv.groom, !fieldOff(inv, "bride") && inv.bride].filter(Boolean).join(" & ")}
                  </EditableText>
                </h2>)}

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-relaxed custom-font-amiri mb-6">
                  <EditableText id="invite-line-8">
                    وذلك بمشيئة الله تعالى {inv.date}
                  </EditableText>
                </p>

                <p className="text-base text-[#8C7A6B] custom-font-amiri">
                  <EditableText id="invite-line-9">
                    ويسعدنا حضوركم فهو زينة الفرح والسرور
                  </EditableText>
                </p>
              </Reveal>
            </EditableBackground>
</DuplicableSection>

            {/* قسم العداد التنازلي (باقي على فرحنا) — منفصل عن قسم الآية
                وبطاقة الدعوة، خلفية كريمية مستقلة قابلة للتلوين/الإخفاء
                لحالها من التصميم المباشر (معرّفها bg-countdown-section). */}
{!fieldOff(inv, "eventDateTime") && (<DuplicableSection sectionKey="countdown">
            <EditableBackground
              id="bg-countdown-section"
              className="py-16 px-6 flex flex-col items-center"
              style={{ backgroundColor: "#FAF7F2" }}
            >
              <Reveal write className="text-center w-full max-w-lg mb-16">
                <h4 className="text-2xl md:text-3xl font-bold text-[#4A3B2C] mb-10 custom-font-amiri">
                  <EditableText id="countdown-title">باقي على فرحنا</EditableText>
                </h4>
                <div
                  className="flex justify-center items-center gap-2 sm:gap-4"
                  dir="ltr"
                >
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-seconds"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {String(timeLeft.seconds).padStart(2, "0")}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-seconds">ثانية</EditableText>
                    </span>
                  </EditableBackground>
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-minutes"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {String(timeLeft.minutes).padStart(2, "0")}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-minutes">دقيقة</EditableText>
                    </span>
                  </EditableBackground>
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-hours"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {String(timeLeft.hours).padStart(2, "0")}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-hours">ساعة</EditableText>
                    </span>
                  </EditableBackground>
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-days"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {timeLeft.days}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-days">يوم</EditableText>
                    </span>
                  </EditableBackground>
                </div>
              </Reveal>
            </EditableBackground>
</DuplicableSection>)}
{isAddCalendarOn(inv) && (<DuplicableSection sectionKey="savedate"><SaveTheDateSection inv={inv} /></DuplicableSection>)}

            {/* قسم برنامج الحفل — خلفية حمراء (قابلة للتلوين من التصميم المباشر) */}
<DuplicableSection sectionKey="venue">
            <EditableBackground
              id="bg-venue-section"
              className="py-20 px-6 flex flex-col items-center text-[#F5EBE0] border-t-2 border-[var(--gold)]"
              style={{ backgroundColor: "#4E1019" }}
            >
              {inv.schedule && inv.schedule.length > 0 && (
                <Reveal write className="text-center max-w-lg w-full">
                  <div className="flex items-center justify-center gap-3 mb-10">
                    <ScheduleTitleFlower />
                    <h3 className="text-3xl font-bold text-[#F1D989] custom-font-amiri">
                      <EditableText id="schedule-title">برنامج الحفل</EditableText>
                    </h3>
                    <ScheduleTitleFlower />
                  </div>
                  <div className="text-base md:text-lg text-[#F5EBE0]">
                    <ScheduleTrack
                      containerRef={scrollContainerRef}
                      items={inv.schedule}
                    />
                  </div>
                </Reveal>
              )}
            </EditableBackground>
</DuplicableSection>

            {/* قسم مكان الحفل — منفصل عن قسم البرنامج، خلفية حمراء مستقلة
                قابلة للتلوين/الإخفاء لحالها من التصميم المباشر (معرّفها
                bg-location-section). */}
<DuplicableSection sectionKey="location">
            <EditableBackground
              id="bg-location-section"
              className="py-20 px-6 flex flex-col items-center text-[#F5EBE0] border-t-2 border-[var(--gold)]"
              style={{ backgroundColor: "#4E1019" }}
            >
              <Reveal write className="text-center max-w-lg w-full">
                <h3 className="text-3xl font-bold text-[#F1D989] mb-7 custom-font-amiri">
                  <EditableText id="venue-title">مكان الحفل</EditableText>
                </h3>
                {!fieldOff(inv, "venue") && (<h4 className="text-2xl font-bold text-[#F5EBE0] mb-3">
                  <EditableText id="venue">{inv.venue}</EditableText>
                </h4>)}
                <p className="text-base text-[#E8DCC4]/80 mb-7">
                  <EditableText id="city">{inv.city}</EditableText>
                </p>
                {!fieldOff(inv, "mapUrl") && (<EditableLinkBackground
                  id="bg-map-button"
                  href={normalizeExternalUrl(inv.mapUrl, "https://maps.google.com")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full text-base font-bold text-white hover:bg-[#9E7024] shadow-md"
                  style={{ backgroundColor: "var(--gold)" }}
                >
                  <EditableText id="map-button-text">الموقع على الخريطة</EditableText>
                </EditableLinkBackground>)}
              </Reveal>
            </EditableBackground>
</DuplicableSection>

            {/* قسم تأكيد الحضور — يرجع كريمي مع خط ذهبي فاصل (قابلة للتلوين من التصميم المباشر) */}
<DuplicableSection sectionKey="rsvp">
            <EditableBackground
              id="bg-rsvp-section"
              className="py-20 px-6 flex flex-col items-center border-t-2 border-[var(--gold)]"
              style={{ backgroundColor: "#FAF7F2" }}
            >
              <Reveal write className="max-w-md w-full">
              <EditableBackground
                id="bg-rsvp-card"
                className="bg-white border border-[var(--gold)]/30 rounded-3xl p-10 shadow-lg"
              >
                <div className="text-center mb-10">
                  <span className="text-lg">
                    <EditableText id="rsvp-icon">⚙️</EditableText>
                  </span>
                  <h3 className="text-3xl font-bold text-[#4A3B2C] mt-2 custom-font-amiri">
                    <EditableText id="rsvp-title">{noAttend ? "رسالة للعروسين" : "تأكيد الحضور"}</EditableText>
                  </h3>
                  <p className="text-sm text-[#8C7A6B] mt-1">
                    <EditableText id="rsvp-subtitle">{noAttend ? "يسعدنا كلمتكم الطيبة" : "يسعدنا تأكيد حضوركم"}</EditableText>
                  </p>
                </div>

                {editable && (
                  <div className="flex justify-center mb-4">
                    <button
                      type="button"
                      onClick={() => setPreviewSuccess((v) => !v)}
                      className="px-4 py-1.5 rounded-full text-xs font-bold border border-[#B8862F] text-[#8a5f14] bg-white"
                    >
                      {previewSuccess ? "↩ رجوع لنموذج التأكيد" : "👁 عرض وتعديل شاشة ما بعد التأكيد"}
                    </button>
                  </div>
                )}
                {submitted || (editable && previewSuccess) ? (
                  <div className="text-center py-10 text-emerald-600 font-bold text-lg">
                    <EditableText id="rsvp-success-message">{noAttend ? "وصلت رسالتك للعروسين، شكراً لك! 🌸" : "تم إرسال تأكيد حضورك بنجاح، شكراً لك! 🌸"}</EditableText>
{(qrId || (editable && isQrEnabled(inv))) && <RsvpQrCard inv={inv} qrId={qrId || "preview"} name={qrId ? guestName : "اسم الضيف"} />}
                  </div>
                ) : (
                  <form onSubmit={handleRSVP} className="space-y-7">
{qrFull && (
  <p className="text-center text-sm font-bold text-red-600 bg-red-50 rounded-xl py-3 px-4">
    <EditableText id="rsvp-qr-full-message">عذراً، اكتمل العدد المحدد لهذه الدعوة ولا يمكن تأكيد الحضور.</EditableText>
  </p>
)}
{qrDup && (
  <p className="text-center text-sm font-bold text-red-600 bg-red-50 rounded-xl py-3 px-4">
    <EditableText id="rsvp-qr-dup-message">سبق وسجّلت حضورك من هذا الجهاز، ولا يمكن إنشاء باركود ثاني.</EditableText>
  </p>
)}
                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-name-label">الاسم الكريم</EditableText>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={20}
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="اسمك الكريم"
                        className="w-full bg-[#FAF7F2] border border-[var(--gold)]/30 rounded-2xl px-5 py-3.5 text-base focus:outline-none focus:border-[var(--gold)]"
                      />
                    </div>

{!noAttend && (                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-attend-label">هل ستحضر؟</EditableText>
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        {["نعم", "لا"].map((opt) => {
                          const isActive = attendance === opt
                          return (
                            <EditableButton
                              key={opt}
                              id={isActive ? "bg-rsvp-option-selected" : "bg-rsvp-option-unselected"}
                              type="button"
                              onClick={() => setAttendance(opt)}
                              className={`relative py-3 rounded-xl text-base font-bold transition active:scale-95 active:brightness-90 ${
                                isActive
                                  ? "text-white shadow-md"
                                  : "border border-[var(--gold)]/30 text-[#3D312A] font-medium"
                              }`}
                              style={{
                                backgroundColor: isActive ? "var(--gold)" : "#FAF7F2",
                                // بعض الدعوات لوّن خيار "محدد" و"غير محدد" بنفس اللون تقريباً
                                // من التصميم المباشر (حتى أبيض=أبيض بالاثنين) — فالتعبئة
                                // اللونية وحدها ما تكفي تبين التحديد. الحلقة هذي مستقلة عن
                                // bgColor/color اللي يتحكم فيهم التصميم المباشر، فتضل واضحة
                                // دايماً مهما كان لون الخيارين.
                                boxShadow: isActive
                                  ? `0 0 0 2px #fff, 0 0 0 5px ${inv.textStyles?.["bg-rsvp-option-selected"]?.borderColor || "var(--gold)"}`
                                  : undefined,
                              }}
                            >
                              <EditableText id={`rsvp-option-${opt}`}>
                                {opt}
                              </EditableText>
                            </EditableButton>
                          )
                        })}
                      </div>
                    </div> )}

                    {!noAttend && (editable || !noCompanions) && (
                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-companions-label">
                          عدد المرافقين (عدا حضورك - 0 إن كنت وحدك)
                        </EditableText>
                      </label>
                      <EditableBackground
                        id="bg-rsvp-companions-box"
                        className="flex items-center justify-center gap-6 border border-[var(--gold)]/30 rounded-2xl py-3"
                        style={{ backgroundColor: "#FAF7F2" }}
                      >
                        <EditableButton
                          id="bg-rsvp-counter-btn"
                          type="button"
                          onClick={() =>
                            setCompanions(Math.max(0, companions - 1))
                          }
                          className="w-10 h-10 rounded-full border border-[var(--gold)]/30 flex items-center justify-center text-xl font-bold shadow-sm"
                          style={{ backgroundColor: "#ffffff" }}
                        >
                          -
                        </EditableButton>
                        <span className="text-xl font-bold text-[#4A3B2C]">
                          {companions}
                        </span>
                        <EditableButton
                          id="bg-rsvp-counter-btn"
                          type="button"
                          onClick={() => setCompanions(Math.min(maxCompanions, companions + 1))}
                          className="w-10 h-10 rounded-full border border-[var(--gold)]/30 flex items-center justify-center text-xl font-bold shadow-sm"
                          style={{ backgroundColor: "#ffffff" }}
                        >
                          +
                        </EditableButton>
                      </EditableBackground>
                    </div>
                    )}

{!noNote && (                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-note-label">
                          كلمة للعروسين 💌
                        </EditableText>
                      </label>
                      <textarea
                        rows={3}
                        maxLength={80}
                        value={guestNote}
                        onChange={(e) => setGuestNote(e.target.value)}
                        placeholder={(inv.textStyles as any)?.["rsvp-note-ph"]?.text || "اكتب تهنئتك للعروسين..."}
                        className="w-full bg-[#FAF7F2] border border-[var(--gold)]/30 rounded-2xl px-5 py-3.5 text-base focus:outline-none focus:border-[var(--gold)] resize-none"
                      />
                    </div> )}

                    <EditableButton
                      id="bg-rsvp-submit"
                      type="submit"
                      disabled={isSubmitting}
                      className={`relative w-full py-4 hover:bg-[#9E7024] text-white font-bold rounded-2xl text-base transition active:scale-95 active:brightness-75 shadow-md flex items-center justify-center gap-2 overflow-hidden ${
                        isSubmitting ? "cursor-wait" : ""
                      }`}
                      style={{ backgroundColor: "var(--gold)" }}
                    >
                      {isSubmitting && (
                        // تعتيم ثابت فوق الزر (مش opacity على الزر كله) حتى يبان واضح
                        // مهما كان لون الزر فاتح أو غامق.
                        <span className="absolute inset-0 bg-black/25 pointer-events-none" />
                      )}
                      {isSubmitting && (
                        // mix-blend-difference يخلي لون الدائرة ينعكس تلقائياً حسب لون
                        // الخلفية تحتها، فتضل واضحة مهما كان لون الزر.
                        <span
                          className="relative inline-block w-5 h-5 border-[3px] border-white/40 border-t-white rounded-full animate-spin"
                          style={{ mixBlendMode: "difference" }}
                        />
                      )}
                      <EditableText id="rsvp-submit-button">{noAttend ? "إرسال الرسالة" : "إرسال التأكيد"}</EditableText>
                    </EditableButton>
                  </form>
                )}
              </EditableBackground>
              </Reveal>
            </EditableBackground>
</DuplicableSection>
{isWishesOn(inv) && (<DuplicableSection sectionKey="wishes"><WishesSection inv={inv} /></DuplicableSection>)}
          </div>
        </div>
      </div>

      {/* طبقة الضغط لفتح الدعوة — بدون بطاقة أو زر ظاهر.
          ملاحظة: ما نشيلها فوراً لمن isOpen تصير true، لأن هذا يقطع
          حركة التلاشي البصرية. بدل هيك نخليها opacity-0 لحد ما تخلص
          الحركة (١٠٠٠ملي ثانية) ثم doorRemoved يشيلها كلياً. */}
      {doorCardVisible && inv.doorStyle === "card" && (
        <div
          onClick={handleDoorTap}
          className={`fixed inset-0 z-50 bg-white flex items-end justify-center pb-14 sm:pb-20 transition-opacity duration-[1400ms] ${
            editable ? "cursor-default opacity-100" : `cursor-pointer ${isOpen ? "opacity-0 pointer-events-none" : "opacity-100"}`
          }`}
          style={{ height: "100dvh" }}
        >
          <video
            key={inv.introVideo || "default-intro-video"}
            ref={videoRef}
            src={inv.introVideo || "/videos/intro.mp4"}
            muted
            playsInline
            preload="none"
            onPlaying={() => setIntroVideoPlaying(true)}
            onEnded={completeOpening}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
          <DoorStartBackground inv={inv} hidden={introVideoPlaying || hideStartUi} />

          {/* المربع الصغير أسفل الشاشة — خلفية Blur بدل السواد، وحد مزدوج (خارجي وداخلي رفيع) */}
          {!hideStartUi && (
<EditableText id="door-card-box" as="div"
            className="relative z-10 flex flex-col items-center text-center px-6 py-6 w-[240px] sm:w-[280px] rounded-2xl border border-[var(--gold)]/40 shadow-2xl"
            style={{ display: "flex", justifyContent: "center", borderRadius: 16, backgroundColor: "rgba(255, 255, 255, 0.06)", backdropFilter: "blur(18px)", WebkitBackdropFilter: "blur(18px)" }}
          >
            {/* الحد الداخلي الرفيع */}
            <div className="pointer-events-none absolute inset-[6px] border border-[var(--gold)]/30" style={{ borderRadius: "max(calc(var(--box-r, 18px) - 6px), 0px)" }} />

            <p className="text-[11px] tracking-[0.3em] text-[#E8DCC4] mb-3 custom-font-amiri">
              <EditableText id="door-card-title">دعوة زفاف</EditableText>
            </p>
            <p className="text-2xl font-bold text-[#F1D989] custom-font-ruqaa drop-shadow-lg" style={{ marginBottom: 0 }}>
              <EditableText id="door-card-tap-hint">اضغط لفتح الباب</EditableText>
            </p>
          </EditableText>
)}
        </div>
      )}

      {!doorRemoved && inv.doorStyle !== "card" && (
        <div
          onClick={handleDoorTap}
          className={`fixed inset-0 z-50 flex items-center justify-center cursor-pointer transition-opacity duration-[1400ms] bg-white ${
            isOpen ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
          style={{ height: "100dvh" }}
        >
          <video
            key={inv.introVideo || "default-intro-video"}
            ref={videoRef}
            src={inv.introVideo || "/videos/intro.mp4"}
            muted
            playsInline
            preload="none"
            onPlaying={() => setIntroVideoPlaying(true)}
            onEnded={completeOpening}
            className="absolute inset-0 w-full h-full object-cover opacity-100 pointer-events-none"
          />
          <DoorStartBackground inv={inv} hidden={introVideoPlaying || hideStartUi} />
          {!hideStartUi && (
<p className="absolute bottom-10 left-1/2 -translate-x-1/2 z-10 text-[var(--gold)] text-sm md:text-base tracking-widest custom-font-amiri animate-pulse">
            <EditableText id="door-tap-hint">اضغط لفتح الدعوة</EditableText>
          </p>
)}
        </div>
      )}
    </div>
    </GoldAccentScope>
    </DeselectSurface>
</VideoGateContext.Provider>
    {editable && <EditPanel />}
    {editable && (
      <BackgroundsMenu
        sections={withSectionOrder(inv.textStyles, [
          { id: "bg-glass-splash", label: "🖼 صورة الشاشة الأولى (للفتح الزجاجي — اللي تنشق نصين)" },
          { id: "bg-invitation-gold", label: "🟡 اللون الذهبي العام (كل الدعوة)" },
          { id: "bg-hero-glow", label: "نسبة توهج الضوء الذهبي بالقسم الأول" },
          { id: "bg-open-flash", label: "✨ لمعة فتح الدعوة (لون / إيقاف)" },
          { id: "bg-schedule-title-flowers", label: "الوردتان بجانب عنوان برنامج الحفل" },
          { id: "bg-hero-section", label: "القسم الأول (الغلاف) — الحجم والخلفية" },
          { id: "bg-verse-section", label: "خلفية قسم الآية وبطاقة الدعوة" },
          { id: "bg-countdown-section", label: "خلفية قسم العداد التنازلي (باقي على فرحنا)" },
          { id: "bg-countdown-box", label: "🟦 مربعات العداد (أيام/ساعات/دقائق/ثواني) — لون الخلفية" },
          ...(isAddCalendarOn(inv) ? [{ id: "bg-savedate-section", label: "خلفية قسم احفظ الموعد" }, { id: "bg-savedate-card", label: "بطاقة احفظ الموعد" }, { id: "bg-savedate-head", label: "ترويسة البطاقة (الشهر)" }, { id: "bg-savedate-ring", label: "🔗 الأذنين فوق البطاقة (اللون)" }, { id: "bg-savedate-flowers", label: "🌸 ورود قسم احفظ الموعد (ألوان وحجم)" }] : []),
          { id: "bg-venue-section", label: "خلفية قسم برنامج الحفل" },
          { id: "bg-location-section", label: "خلفية قسم مكان الحفل" },
          { id: "schedule-bullet-icon", label: "لون نقاط برنامج الحفل" },
          { id: "schedule-flower-icon", label: "أيقونة ولون الوردة المتحركة" },
          { id: "bg-schedule-line", label: "لون الخط الرفيع بين نقاط البرنامج" },
          { id: "bg-map-button", label: "خلفية زر الموقع على الخريطة" },
          { id: "bg-rsvp-section", label: "خلفية قسم تأكيد الحضور (كاملة)" },
          { id: "bg-rsvp-card", label: "خلفية بطاقة تأكيد الحضور" },
          { id: "bg-rsvp-companions-box", label: "خلفية صندوق عدد المرافقين" },
          { id: "bg-rsvp-counter-btn", label: "خلفية زري + / -" },
          { id: "bg-rsvp-option-selected", label: "خلفية وإطار أزرار الحضور (المحددة)" },
          { id: "bg-rsvp-option-unselected", label: "خلفية أزرار الحضور (غير محددة)" },
          { id: "bg-rsvp-submit", label: "خلفية زر إرسال التأكيد" },
          { id: "bg-qr-card", label: "بطاقة الباركود (إطار + نصوص)" },
          { id: "bg-wishes-section", label: "خلفية قسم تهاني وتبريكات" },
          { id: "bg-wish-card", label: "بطاقات التهاني (خلفية + إطار + لون النص)" },
        ], ["bg-verse-section", "bg-countdown-section", "bg-savedate-section", "bg-venue-section", "bg-location-section", "bg-rsvp-section", "bg-wishes-section"])}
      />
    )}
    {editable && (
      // بوضع التصميم المباشر الباب يشتغل عادي زي عند الزوّار (اضغطي عليه
      // بنفسك لتفتحينه)، وهذا الزر يرجّعك لشاشة الباب المغلقة من جديد
      // بأي لحظة، حتى تقدرين تعدّلين نصوصها أو تعيدين تجربة الفتح كم
      // مرة ما تحتاجين بدون ما تسكرين لوحة التصميم وترجعين تفتحينها.
      <button
        onClick={() => {
          setIsPlaying(false)
          if (timeoutRef.current) clearTimeout(timeoutRef.current)
          if (videoRef.current) {
            videoRef.current.pause()
            videoRef.current.currentTime = 0
          }
          setShowFlash(false)
          setIsOpen(false)
          setDoorRemoved(false)
        }}
        style={{
          position: "fixed",
          bottom: 70,
          insetInlineStart: 16,
          zIndex: 530,
          padding: "9px 16px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,.2)",
          background: "rgba(0,0,0,.65)",
          color: "#fff",
          fontSize: 12,
          fontWeight: 700,
          fontFamily: "system-ui, sans-serif",
          cursor: "pointer",
          boxShadow: "0 6px 18px rgba(0,0,0,.35)",
        }}
      >
        🔄 ابدأ من شاشة الباب
      </button>
    )}
    {editable && isPlaying && (
      // زر تخطي فيديو الفتح وقت التصميم بس — يقفل الفيديو فوراً وينهي
      // حركة الفتح زي ما لو خلصت لحالها، حتى ما تنتظرين مدتها كل مرة
      // تجربين تصميم خطوة المحتوى النهائي وأنتِ بنص خطوة الفتح.
      <button
        onClick={() => {
          videoRef.current?.pause()
          completeOpening()
        }}
        style={{
          position: "fixed",
          bottom: 114,
          insetInlineStart: 16,
          zIndex: 530,
          padding: "9px 16px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,.2)",
          background: "rgba(184,134,47,.85)",
          color: "#fff",
          fontSize: 12,
          fontWeight: 700,
          fontFamily: "system-ui, sans-serif",
          cursor: "pointer",
          boxShadow: "0 6px 18px rgba(0,0,0,.35)",
        }}
      >
        ⏭️ تخطي فيديو الفتح
      </button>
    )}
    </EditModeProvider>
  )
}

// ─── نسخة كاملة ثانية من نفس قالب "وصال" (نفس الكود بالضبط) — نسخة
// مستقلة تماماً بملفها عشان تقدرين تعدّلين تصميمها لاحقاً بدون ما يأثر
// على القالب الأصلي فوق. تُختار من لوحة التحكم عبر templateType="wisal2".
// ───────────────────────────────────────────────────────────────────
function WisalTemplateTwoView({
  inv,
  editable = false,
  onStylesChange,
  customFonts = [],
  skipIntro = false,
  silent = false,
  onDoorOpened,
}: {
  inv: Invitation
  editable?: boolean
  onStylesChange?: (styles: Record<string, TextStyle>) => void
  customFonts?: CustomFont[]
  skipIntro?: boolean
  // لما الباب يشتغل كطبقة فتح فوق قالب ثاني: صامت + يبلّغ لما ينفتح
  silent?: boolean
  onDoorOpened?: () => void
}) {
  const introRemoved = isIntroRemoved(inv)
  const startRemoved = isStartScreenRemoved(inv)
  // بوضع "التصميم المباشر" نعرض شاشة البداية دايماً (المصمم يحتاج يشوفها
  // ويعدّلها)، والتخطي يطبّق بس عند الزوّار.
  const hideStartUi = startRemoved && !editable
  const startsOpened = skipIntro || (startRemoved && introRemoved && !editable)
  const [isOpen, setIsOpen] = useState(startsOpened)
  useEffect(() => { if (isOpen) onDoorOpened?.() }, [isOpen])
  const [isPlaying, setIsPlaying] = useState(false)
  useEffect(() => {
    setOpenPhase(silent ? "overlay" : "body", isOpen ? "open" : isPlaying ? "video" : "start")
    return () => { if (silent) setOpenPhase("overlay", null) }
  }, [isOpen, isPlaying])
  const [introVideoPlaying, setIntroVideoPlaying] = useState(false)
  // القالب 2: الباب ما ينفتح إلا بعد ٣ "دقّات" (ضغطات) متتالية بدل ضغطة
  // وحدة — هذا العداد يتابع كم دقة صارت لحد الآن.
  const [knockCount, setKnockCount] = useState(0)
  // المربع (والتعليمة تحته) يختفي أول بمجرد ما تكتمل الدقة الثالثة،
  // وبعدها بلحظة يبدأ فيديو الفتح — حتى ما يضلوا فوق بعض بنفس الوقت.
  const [boxHidden, setBoxHidden] = useState(false)
  // دوائر "الدق" اللي تطلع بمكان الضغطة بالضبط وتختفي بعد لحظات
  const [knockRipples, setKnockRipples] = useState<
    { id: number; x: number; y: number }[]
  >([])
  const knockRippleIdRef = useRef(0)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const knockAudioRef = useRef<HTMLAudioElement | null>(null)

  // صوت دقّة الباب: لو المشرف رفع صوت مخصص (knockSoundUrl) نشغّله هو —
  // وإلا نرجع لصوت مُصنَّع بالمتصفح مباشرة (بدون ملف صوتي خارجي)، نغمتين
  // خشبيتين قصيرتين متتاليتين تحاكي صوت "طق طق" بسيط.
  const playKnockSound = () => {
    if (inv.knockSoundUrl) {
      try {
        if (
          !knockAudioRef.current ||
          knockAudioRef.current.src !== inv.knockSoundUrl
        ) {
          knockAudioRef.current = new Audio(inv.knockSoundUrl)
        }
        const audio = knockAudioRef.current
        audio.currentTime = 0
        audio.play().catch(() => {})
        return
      } catch {
        // نكمل لصوت المتصفح الافتراضي لو الصوت المرفوع ما اشتغل
      }
    }
    try {
      const AudioCtx =
        window.AudioContext || (window as any).webkitAudioContext
      if (!AudioCtx) return
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx()
      const ctx = audioCtxRef.current
      if (ctx.state === "suspended") ctx.resume()

      const now = ctx.currentTime
      ;[0, 0.09].forEach((delay) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = "triangle"
        osc.frequency.setValueAtTime(140, now + delay)
        osc.frequency.exponentialRampToValueAtTime(70, now + delay + 0.08)
        gain.gain.setValueAtTime(0.0001, now + delay)
        gain.gain.exponentialRampToValueAtTime(0.5, now + delay + 0.01)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.12)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now + delay)
        osc.stop(now + delay + 0.14)
      })
    } catch {
      // متصفحات ما تدعم Web Audio API — نتجاهل الصوت بصمت بدون كسر الضغطة
    }
  }
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const timeoutRef = useRef<NodeJS.Timeout | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const fullH = useContainerHeight(scrollContainerRef)
  const [particles, setParticles] = useState<GoldenParticle[]>([])

  // نحسب الوقت المتبقي فعلياً بالاعتماد على موعد المناسبة (eventDateTime).
  // لو الدعوة ما عندها موعد محدد (دعوات قديمة قبل إضافة هالحقل)، نرجع
  // لنفس القيم الافتراضية اللي كانت موجودة سابقاً حتى ما ينكسر العرض.
  const calcTimeLeft = () => {
    if (!inv.eventDateTime) {
      return { days: 108, hours: 14, minutes: 51, seconds: 12 }
    }
    const diff = new Date(inv.eventDateTime).getTime() - Date.now()
    if (isNaN(diff) || diff <= 0) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0 }
    }
    return {
      days: Math.floor(diff / (1000 * 60 * 60 * 24)),
      hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((diff / (1000 * 60)) % 60),
      seconds: Math.floor((diff / 1000) % 60),
    }
  }

  const [timeLeft, setTimeLeft] = useState(calcTimeLeft)
  const [attendance, setAttendance] = useState("نعم")
  const [companions, setCompanions] = useState(0)
  // خيارات المرافقين (من لوحة التحكم): إخفاء الخانة أو تحديد أقصى عدد

  const noCompanions = !!inv.textStyles?.["rsvp-companions"]?.hidden
  const noAttend = !!inv.textStyles?.["rsvp-attend"]?.hidden // وضع «رسالة للعروسين» بدل تأكيد الحضور
  const noNote = !!inv.textStyles?.["rsvp-note"]?.hidden

  const maxCompanions = Math.max(0, Math.min(20, inv.textStyles?.["rsvp-companions"]?.max ?? 20))

  const companionsValue = noCompanions || noAttend ? 0 : Math.min(companions, maxCompanions)
  const [guestName, setGuestName] = useState("")
  const [guestNote, setGuestNote] = useState("")
  const [submitted, setSubmitted] = useState(false)
  // معاينة شاشة "بعد تأكيد الحضور" بوضع التصميم المباشر فقط (تتيح تعديلها)
  const [previewSuccess, setPreviewSuccess] = useState(false)
  const [qrId, setQrId] = useState<string | null>(null)
  const [qrFull, setQrFull] = useState(false)
  const [qrDup, setQrDup] = useState(false)
  const [showFlash, setShowFlash] = useState(false)
  // يصير true من لحظة ما الضيف يضغط "إرسال التأكيد" لحد ما الطلب يخلص —
  // نعطّل الزر ونعرض مؤشر تحميل عليه عشان الضيف يتأكد إن ضغطته سجّلت.
  const [isSubmitting, setIsSubmitting] = useState(false)
  // بعض متصفحات الجوال (خصوصاً Safari بالآيفون) عندها خلل معروف: طبقة
  // كانت شغالة فوق الشاشة (position:absolute) لو انخفت بس بـ opacity+
  // pointer-events-none (بدون ما تنشال فعلياً من الصفحة)، أحياناً توقف
  // التمرير باللمس حتى لو صارت شفافة تماماً — كإنها تفضل "عالقة" بمنطقة
  // اكتشاف اللمس. الحل الأضمن: نشيل طبقة "اضغط لفتح الدعوة" كلياً من
  // الشجرة (unmount) بعد ما تخلص حركة التلاشي (نفس مدة duration-[1400ms])،
  // بدل الاعتماد على opacity/pointer-events فقط.
  const [doorRemoved, setDoorRemoved] = useState(startsOpened)
  const [doorBgVideoFailed, setDoorBgVideoFailed] = useState(false)
  // بوضع "التصميم المباشر" ما نتخطى شاشة الباب أبداً — تظهر وتتصرف
  // بالضبط زي ما يشوفها الضيف (تُضغط لتنتقل لحركة الفتح ثم لمحتوى
  // الدعوة)، حتى يقدر المصمم يشرف على الخطوات الثلاث كلها لا بس الأخيرة.
  const doorCardVisible = !doorRemoved

  const generateGoldenParticles = () => {
    const items: GoldenParticle[] = []
    for (let i = 0; i < 25; i++) {
      items.push({
        id: i,
        type: i % 2 === 0 ? "heart" : "star",
        left: Math.random() * 92 + 4,
        size: Math.random() * 8 + 8,
        duration: Math.random() * 8 + 10,
        delay: Math.random() * 5,
      })
    }
    setParticles(items)
  }

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calcTimeLeft())
    }, 1000)
    return () => clearInterval(timer)
  }, [inv.eventDateTime])

  // بوضع "التصميم المباشر" ما نتخطى خطوات فتح الدعوة — يشوف المصمم
  // شاشة الباب المغلق أول شي (زي أي زائر بالظبط)، ويضغط عليها بنفسه
  // لينتقل لحركة الفتح ثم لمحتوى الدعوة، حتى يقدر يعدّل ويشرف على
  // الخطوات الثلاث كلها (الباب، حركة الفتح/الدق، ثم المحتوى) لا بس
  // الخطوة الأخيرة. زر "🔄 ابدأ من شاشة الباب" تحت يرجّعه لأول خطوة
  // بأي وقت أثناء التصميم.

  // معاينة بدون فيديو الفتح (skipIntro) — بما إن isOpen/doorRemoved
  // بدؤوا true من الأساس، نولّد الورد المتطاير مرة وحدة فقط أول ما
  // تفتح الصفحة، حتى يطلع نفس تأثير لحظة اكتمال الفتح العادية.
  useEffect(() => {
    if (startsOpened) generateGoldenParticles()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // "حذف شاشة البداية": نشغّل فيديو الفتح تلقائياً أول ما تنفتح الدعوة بدل
  // ما نستنى ضغطة الزائر. لو المتصفح منع التشغيل التلقائي، التشغيل يفشل
  // وننتقل للمحتوى مباشرة (catch) فما يعلق الزائر.
  const autoStartedRef = useRef(false)
  useEffect(() => {
    if (!hideStartUi || introRemoved || skipIntro || autoStartedRef.current) return
    autoStartedRef.current = true
    if (inv.skipIntroVideo) completeOpening()
    else startDoorOpenSequence()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const musicHint = useStartMusicOnFirstTouch(audioRef, !isMusicOff(inv) && (hideStartUi || (startsOpened && !editable)))

  // إعادة تشغيل تلاشي نصوص القسم الأول عند الطلب (زر "▶ جرّب الآن" بلوحة
  // الانتقالات) — نخفي النصوص فوراً (بدون أي انتقال مرئي لهالخطوة نفسها)
  // ثم نرجعها تظهر بالإطار التالي، حتى تشتغل حركة CSS transition من جديد
  // بنفس المدة/السرعة المختارة حالياً، وتشوف المصمم النتيجة النهائية فوراً.
  const replayDoorTextTransition = () => {
    setDoorRemoved(false)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setDoorRemoved(true))
    })
  }

  const completeOpening = () => {
    audioRef.current?.play().catch(() => {})
    setIsOpen((prev) => {
      if (!prev) {
        generateGoldenParticles()
        if (introRemoved) {
          // خيار "حذف الفتح": بدون لمعة وبدون تلاشي — نشيل شاشة الباب
          // فوراً ونوصل للقسم الأول مباشرة.
          setDoorRemoved(true)
        } else {
          setShowFlash(true)
          setTimeout(() => setShowFlash(false), 1300)
          // نفس مدة "transition-opacity duration-[1400ms]" لطبقة الباب، زائد
          // هامش بسيط، حتى تخلص اللمعة وتلاشي الصورة سوا بدون قفزة بينهم.
          setTimeout(() => setDoorRemoved(true), 1450)
        }
      }
      return true
    })
    setIsPlaying(false)
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
  }

  // مدة حركة دائرة الدق (لازم تطابق KNOCK_RIPPLE_MS بمدة @keyframes
  // knockRipple بالـ<style> تحت — نستخدمها هنا كمان لتأخير بداية فيديو
  // الفتح بالدقة الثالثة حتى تختفي الدائرة أول.
  const KNOCK_RIPPLE_MS = 600

  const startDoorOpenSequence = () => {
    setIsPlaying(true)
    if (!isIntroSoundOn(inv)) audioRef.current?.play().catch(() => {})
    if (videoRef.current) {
      const v = videoRef.current
      const introSound = isIntroSoundOn(inv)
      if (introSound) v.muted = false
      v.play().catch(() => {
        if (!introSound) return completeOpening()
        v.muted = true // المتصفح منع الصوت: نشغّله صامت
        v.play().catch(() => completeOpening())
      })
      // الحد الأقصى 5 ثواني يُحسب من لحظة ما يبدأ الفيديو فعلياً يشتغل (مو من
      // طلب التشغيل)، عشان لو الفيديو تأخر بالتحميل ما نقطعه قبل ما يبان.
      // ولو ما بدأ أبداً خلال 12 ثانية نكمل للمحتوى.
      v.addEventListener(
        "playing",
        () => {
          if (timeoutRef.current) clearTimeout(timeoutRef.current)
          const lim = introLimitMs(inv, introSound)
          if (lim !== null) timeoutRef.current = setTimeout(() => {
            v.pause()
            completeOpening()
          }, lim)
        },
        { once: true },
      )
      timeoutRef.current = setTimeout(() => {
        v.pause()
        completeOpening()
      }, 12000)
    } else {
      completeOpening()
    }
  }

  const handleDoorTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isOpen) return
    if (isPlaying) {
      videoRef.current?.pause()
      completeOpening()
      return
    }

    // دائرة الدق تطلع بمكان الضغطة بالضبط (إحداثيات نسبية لحاوية الطبقة)
    // وتختفي تلقائياً بعد ما تخلص حركة التكبير/التلاشي.
    const rect = e.currentTarget.getBoundingClientRect()
    const rippleId = ++knockRippleIdRef.current
    setKnockRipples((prev) => [
      ...prev,
      { id: rippleId, x: e.clientX - rect.left, y: e.clientY - rect.top },
    ])
    setTimeout(() => {
      setKnockRipples((prev) => prev.filter((r) => r.id !== rippleId))
    }, KNOCK_RIPPLE_MS)
    playKnockSound()

    // القالب 2: أول دقتين بس نعدّهم ونعرض النقاط تتعبى، وبالدقة الثالثة
    // نبدأ فعلياً حركة فتح الباب — بس نستنى لحد ما دائرة الدق تختفي أول
    // (نفس مدة KNOCK_RIPPLE_MS) قبل ما نشغّل فيديو الفتح.
    const nextKnock = knockCount + 1
    if (nextKnock < 3) {
      setKnockCount(nextKnock)
      return
    }
    setKnockCount(nextKnock)
    setBoxHidden(true)
    // "تخطي فيديو الفتح": نخلي الثلاث دقّات (الخطوة الأولى) زي ما هي،
    // بس بعد آخر دقة نفتح المحتوى فوراً بدون تشغيل فيديو/حركة الفتح.
    if (inv.skipIntroVideo || introRemoved) {
      setTimeout(completeOpening, KNOCK_RIPPLE_MS)
    } else {
      setTimeout(startDoorOpenSequence, KNOCK_RIPPLE_MS)
    }
  }

  const handleRSVP = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return
    setIsSubmitting(true)

    try {
      // لو الدعوة فيها باركود وانتهى العدد المحدد: ما نقبل تأكيد الحضور أبداً
      setQrFull(false)
      setQrDup(false)
      if (!editable && !noAttend && isQrEnabled(inv) && attendance === "نعم" && guestName.trim()) {
        const r = await registerRsvpQr(inv, guestName, attendance, companionsValue, guestNote)
        if (r.full) {
          setQrFull(true)
          return
        }
        if (r.dup) {
          setQrDup(true)
          return
        }
        if (r.existing && r.id) {
          // سجّل قبل: نعرض له باركوده القديم بدون إعادة تسجيل ولا إرسال للشيت
          if (r.name) setGuestName(r.name)
          setQrId(r.id)
          setSubmitted(true)
          return
        }
        if (r.id) setQrId(r.id)
      }
      // يترسل فعلياً لشيت جوجل بس لو الدعوة عندها sheetId (دعوة خاصة
      // اتنشأت من لوحة تحكم). بدونه تبقى معاينة محلية فقط زي قبل.
      if (inv.sheetId) {
        const result = await submitRSVP({
          sheetId: inv.sheetId,
          name: guestName,
          attendance: noAttend ? "رسالة فقط" : attendance,
          companions: companionsValue,
          message: guestNote,
        })
        if (!result.success) {
          console.error("فشل إرسال تأكيد الحضور للشيت")
        }
      }

      if (!editable && (noAttend || (isWishesOn(inv) && attendance === "نعم")) && guestNote.trim() && guestName.trim()) void postWish(inv, guestName, guestNote)
      setSubmitted(true)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <EditModeProvider
      editable={editable}
      initialStyles={inv.textStyles || {}}
      onStylesChange={onStylesChange}
      onUploadImage={uploadDesignImage}
      customFonts={customFonts}
    >
    <VideoGateContext.Provider value={doorRemoved}>
    <DeselectSurface>
    <GoldAccentScope>
    <div
      className="relative h-full w-full bg-[#FAF7F2] text-[#3D312A] font-sans overflow-hidden"
      dir="rtl"
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@400;700&family=Amiri:wght@400;700&family=Tajawal:wght@400;500;700&display=swap');
        @keyframes goldenParticle {
          0% { transform: translate3d(0, 0, 0) rotate(0deg); opacity: 0; }
          15% { opacity: 0.6; }
          85% { opacity: 0.6; }
          100% { transform: translate3d(15px, -110vh, 0) rotate(360deg); opacity: 0; }
        }
        @keyframes goldLine{
0%{transform:translateX(-120%)}
100%{transform:translateX(350%)}
}
@keyframes fadeInUp{
0%{opacity:0}
100%{opacity:1}
}
        @keyframes bounceDown {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(8px); }
        }
        @keyframes goldFlash {
          0% { opacity: 0; }
          45% { opacity: 0.85; }
          100% { opacity: 0; }
        }
        @keyframes knockRipple {
          0% { transform: translate(-50%, -50%) scale(0.2); opacity: 0.65; }
          100% { transform: translate(-50%, -50%) scale(2.4); opacity: 0; }
        }
        .royal-scroll::-webkit-scrollbar { display: none; }
        .royal-scroll {
          -webkit-overflow-scrolling: touch;
          overscroll-behavior-y: contain;
          touch-action: pan-x pan-y pinch-zoom;
        }
        .custom-font-ruqaa { font-family: 'Aref Ruqaa', serif; }
        .custom-font-amiri { font-family: 'Amiri', serif; }
        .custom-font-tajawal { font-family: 'Tajawal', sans-serif; }
      `}</style>

      <audio
        ref={audioRef}
        muted={silent}
        src={isMusicOff(inv) ? undefined : inv.musicUrl || "/music/background.mp3"}
        loop
      />
      {musicHint}

      {/* لمعة ذهبية لحظة فتح الدعوة */}
      {showFlash && <OpenFlash inv={inv} />}

      <div
        ref={scrollContainerRef}
        className="absolute inset-0 overflow-y-auto overflow-x-hidden z-10 royal-scroll"
      >
        <div className="relative w-full">
          <AddedTexts />
          {/* القسم الأول مع الخلفية والزهور — إما صورة أو مقطع فيديو
              (لو المستخدم ما اختار وحدة منهم، نرجع للافتراضي: صورة + فيديو
              خفيف فوقها، بنفس الشكل الأصلي) */}
          <EditableBackground
            id="bg-hero-section"
            className="relative min-h-dvh w-full flex flex-col justify-between overflow-hidden text-[#FDFBF7] animate-[fadeInUp_1s] bg-cover bg-center"
            style={{
              minHeight: fullH,
              ...(inv.doorBgVideo && !doorBgVideoFailed
                ? { backgroundColor: "#000" }
                : {
                    backgroundImage: `url("${inv.heroBg || "/images/hero-bg.jpg"}")`,
                  }),
            }}
          >
            <div className="absolute top-0 left-0 w-full h-[3px] overflow-hidden z-50">
              <div className="h-full w-[35%] bg-gradient-to-r from-transparent via-[var(--gold)] to-transparent animate-[goldLine_3s_linear_infinite]" />
            </div>
            <HeroGlow hasImage={!!(inv.heroBg || inv.textStyles?.["bg-hero-section"]?.imageUrl)} />
            {(inv.doorBgVideo || (!inv.heroBg && !inv.textStyles?.["bg-hero-section"]?.imageUrl)) && !doorBgVideoFailed && (
              <GatedBgVideo
                key={inv.doorBgVideo || "default-door-bg"}
                src={inv.doorBgVideo || "/videos/door-bg.mp4"}
                play={isOpen || editable}
                loop={!inv.textStyles?.["door-video-loop"]?.hidden}
                muted
                playsInline
                onError={() => setDoorBgVideoFailed(true)}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none z-0"
              />
            )}
            <div className="absolute inset-0 pointer-events-none z-0" />


            <FloatingParticles particles={particles} />

            <DoorTextReveal doorRemoved={doorRemoved} minHeight={fullH}>
              <div />
              <div className="my-auto flex flex-col items-center text-center">
                <p className="text-base md:text-lg tracking-widest text-[#E8DCC4] mb-2 custom-font-amiri">
                  <EditableText id="intro-title">دعوة زفاف</EditableText>
                </p>
                <span className="text-[var(--gold)] text-xl mb-4">
                  <EditableText id="intro-icon">✿</EditableText>
                </span>
                {!fieldOff(inv, "groom") && (<h1 className="text-5xl min-[380px]:text-6xl min-[440px]:text-7xl md:text-9xl max-w-full break-words text-white mb-1 leading-none custom-font-ruqaa drop-shadow-2xl">
                  <EditableText id="groom">{inv.groom}</EditableText>
                </h1>)}
                {!fieldOff(inv, "groom") && !fieldOff(inv, "bride") && (<span className="text-3xl text-[var(--gold)] my-3 custom-font-ruqaa">
                  <EditableText id="names-separator">و</EditableText>
                </span>)}
                {!fieldOff(inv, "bride") && (<h1 className="text-5xl min-[380px]:text-6xl min-[440px]:text-7xl md:text-9xl max-w-full break-words text-white mt-1 leading-none custom-font-ruqaa drop-shadow-2xl">
                  <EditableText id="bride">{inv.bride}</EditableText>
                </h1>)}
                <div className="mt-8 space-y-2">
                  <p className="text-xl md:text-2xl text-[#FDFBF7] custom-font-amiri">
                    <EditableText id="date">{inv.date}</EditableText>
                  </p>
                  <p className="text-base md:text-lg text-[#E8DCC4] custom-font-tajawal">
                    <EditableText id="welcome-message">
                      فتحنا باب فرحتنا... وطارت البشائر تدعوكم
                    </EditableText>
                  </p>
                </div>
              </div>
              <div className="mb-4 flex flex-col items-center opacity-80">
                <p className="text-sm tracking-widest text-[#E8DCC4] mb-1 custom-font-tajawal">
                  <EditableText id="scroll-hint">مرر للأسفل</EditableText>
                </p>
                <ScrollArrow inv={inv} />
              </div>
            </DoorTextReveal>
          </EditableBackground>

          {/* الأقسام السفلية (مكبرة بنسبة 20%) */}
          <div className="w-full bg-[#FAF7F2] text-[#3D312A] relative z-20 flex flex-col">
            {/* قسم الآية وبطاقة الدعوة والعداد التنازلي — خلفية كريمية
                (قابلة للتلوين أو وضع صورة من التصميم المباشر) */}
<DuplicableSection sectionKey="verse">
            <EditableBackground
              id="bg-verse-section"
              className="py-24 px-6 flex flex-col items-center"
              style={{ backgroundColor: "#FAF7F2" }}
            >
              {!fieldOff(inv, "verse") && (<Reveal write className="text-center max-w-xl mb-20">
                <p
                  className="whitespace-pre-line leading-loose text-[#5A4A3C] custom-font-amiri break-keep"
                  style={{ fontSize: "clamp(1rem, 4.2vw, 1.5rem)" }}
                >
                  <EditableText id="verse">{inv.verse}</EditableText>
                </p>
              </Reveal>)}

              {/* بطاقة الدعوة التقليدية — نص تقليدي مكوّن من 9 أسطر منفصلة
                  (كل سطر EditableText مستقل، قابل للتعديل والتحكم بحجمه
                  ولونه من التصميم المباشر لكل دعوة على حدة) */}
              <Reveal write className="text-center max-w-lg mb-20">
                <p className="text-base text-[#8C7A6B] mb-6 custom-font-amiri">
                  <EditableText id="invite-line-1">
                    اللهم بارك لهما وبارك عليهما واجمع بينهما في خير
                  </EditableText>
                </p>

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-loose custom-font-amiri mb-1">
                  <EditableText id="invite-line-2">في ليلة جميلة</EditableText>
                </p>
                <p className="text-lg md:text-xl text-[#5A4A3C] leading-loose custom-font-amiri mb-6">
                  <EditableText id="invite-line-3">يضوي الفرح بعالي سماها</EditableText>
                </p>

                <h3 className="text-2xl md:text-3xl font-bold text-[#4A3B2C] mb-6 custom-font-amiri">
                  <EditableText id="invite-line-4">تتشرف</EditableText>
                </h3>

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-relaxed custom-font-amiri mb-6">
                  <EditableText id="invite-line-5">
                    {inv.groomFamily || "عائلة العريس"} و {inv.brideFamily || "عائلة العروس"}
                  </EditableText>
                </p>

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-relaxed custom-font-amiri mb-8">
                  <EditableText id="invite-line-6">
                    بدعوتكم لحضور حفل زفاف نجلهم وابنتهم
                  </EditableText>
                </p>

                {(!fieldOff(inv, "groom") || !fieldOff(inv, "bride")) && (<h2 className="text-4xl md:text-5xl font-bold text-[#4A3B2C] mb-8 custom-font-amiri">
                  <EditableText id="invite-line-7">
                    {[!fieldOff(inv, "groom") && inv.groom, !fieldOff(inv, "bride") && inv.bride].filter(Boolean).join(" & ")}
                  </EditableText>
                </h2>)}

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-relaxed custom-font-amiri mb-6">
                  <EditableText id="invite-line-8">
                    وذلك بمشيئة الله تعالى {inv.date}
                  </EditableText>
                </p>

                <p className="text-base text-[#8C7A6B] custom-font-amiri">
                  <EditableText id="invite-line-9">
                    ويسعدنا حضوركم فهو زينة الفرح والسرور
                  </EditableText>
                </p>
              </Reveal>
            </EditableBackground>
</DuplicableSection>

            {/* قسم العداد التنازلي (باقي على فرحنا) — منفصل عن قسم الآية
                وبطاقة الدعوة، خلفية كريمية مستقلة قابلة للتلوين/الإخفاء
                لحالها من التصميم المباشر (معرّفها bg-countdown-section). */}
{!fieldOff(inv, "eventDateTime") && (<DuplicableSection sectionKey="countdown">
            <EditableBackground
              id="bg-countdown-section"
              className="py-16 px-6 flex flex-col items-center"
              style={{ backgroundColor: "#FAF7F2" }}
            >
              <Reveal write className="text-center w-full max-w-lg mb-16">
                <h4 className="text-2xl md:text-3xl font-bold text-[#4A3B2C] mb-10 custom-font-amiri">
                  <EditableText id="countdown-title">باقي على فرحنا</EditableText>
                </h4>
                <div
                  className="flex justify-center items-center gap-2 sm:gap-4"
                  dir="ltr"
                >
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-seconds"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {String(timeLeft.seconds).padStart(2, "0")}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-seconds">ثانية</EditableText>
                    </span>
                  </EditableBackground>
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-minutes"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {String(timeLeft.minutes).padStart(2, "0")}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-minutes">دقيقة</EditableText>
                    </span>
                  </EditableBackground>
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-hours"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {String(timeLeft.hours).padStart(2, "0")}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-hours">ساعة</EditableText>
                    </span>
                  </EditableBackground>
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-days"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {timeLeft.days}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-days">يوم</EditableText>
                    </span>
                  </EditableBackground>
                </div>
              </Reveal>
            </EditableBackground>
</DuplicableSection>)}
{isAddCalendarOn(inv) && (<DuplicableSection sectionKey="savedate"><SaveTheDateSection inv={inv} /></DuplicableSection>)}

            {/* قسم برنامج الحفل — خلفية حمراء (قابلة للتلوين من التصميم المباشر) */}
<DuplicableSection sectionKey="venue">
            <EditableBackground
              id="bg-venue-section"
              className="py-20 px-6 flex flex-col items-center text-[#F5EBE0] border-t-2 border-[var(--gold)]"
              style={{ backgroundColor: "#4E1019" }}
            >
              {inv.schedule && inv.schedule.length > 0 && (
                <Reveal write className="text-center max-w-lg w-full">
                  <div className="flex items-center justify-center gap-3 mb-10">
                    <ScheduleTitleFlower />
                    <h3 className="text-3xl font-bold text-[#F1D989] custom-font-amiri">
                      <EditableText id="schedule-title">برنامج الحفل</EditableText>
                    </h3>
                    <ScheduleTitleFlower />
                  </div>
                  <div className="text-base md:text-lg text-[#F5EBE0]">
                    <ScheduleTrack
                      containerRef={scrollContainerRef}
                      items={inv.schedule}
                    />
                  </div>
                </Reveal>
              )}
            </EditableBackground>
</DuplicableSection>

            {/* قسم مكان الحفل — منفصل عن قسم البرنامج، خلفية حمراء مستقلة
                قابلة للتلوين/الإخفاء لحالها من التصميم المباشر (معرّفها
                bg-location-section). */}
<DuplicableSection sectionKey="location">
            <EditableBackground
              id="bg-location-section"
              className="py-20 px-6 flex flex-col items-center text-[#F5EBE0] border-t-2 border-[var(--gold)]"
              style={{ backgroundColor: "#4E1019" }}
            >
              <Reveal write className="text-center max-w-lg w-full">
                <h3 className="text-3xl font-bold text-[#F1D989] mb-7 custom-font-amiri">
                  <EditableText id="venue-title">مكان الحفل</EditableText>
                </h3>
                {!fieldOff(inv, "venue") && (<h4 className="text-2xl font-bold text-[#F5EBE0] mb-3">
                  <EditableText id="venue">{inv.venue}</EditableText>
                </h4>)}
                <p className="text-base text-[#E8DCC4]/80 mb-7">
                  <EditableText id="city">{inv.city}</EditableText>
                </p>
                {!fieldOff(inv, "mapUrl") && (<EditableLinkBackground
                  id="bg-map-button"
                  href={normalizeExternalUrl(inv.mapUrl, "https://maps.google.com")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full text-base font-bold text-white hover:bg-[#9E7024] shadow-md"
                  style={{ backgroundColor: "var(--gold)" }}
                >
                  <EditableText id="map-button-text">الموقع على الخريطة</EditableText>
                </EditableLinkBackground>)}
              </Reveal>
            </EditableBackground>
</DuplicableSection>

            {/* قسم تأكيد الحضور — يرجع كريمي مع خط ذهبي فاصل (قابلة للتلوين من التصميم المباشر) */}
<DuplicableSection sectionKey="rsvp">
            <EditableBackground
              id="bg-rsvp-section"
              className="py-20 px-6 flex flex-col items-center border-t-2 border-[var(--gold)]"
              style={{ backgroundColor: "#FAF7F2" }}
            >
              <Reveal write className="max-w-md w-full">
              <EditableBackground
                id="bg-rsvp-card"
                className="bg-white border border-[var(--gold)]/30 rounded-3xl p-10 shadow-lg"
              >
                <div className="text-center mb-10">
                  <span className="text-lg">
                    <EditableText id="rsvp-icon">⚙️</EditableText>
                  </span>
                  <h3 className="text-3xl font-bold text-[#4A3B2C] mt-2 custom-font-amiri">
                    <EditableText id="rsvp-title">{noAttend ? "رسالة للعروسين" : "تأكيد الحضور"}</EditableText>
                  </h3>
                  <p className="text-sm text-[#8C7A6B] mt-1">
                    <EditableText id="rsvp-subtitle">{noAttend ? "يسعدنا كلمتكم الطيبة" : "يسعدنا تأكيد حضوركم"}</EditableText>
                  </p>
                </div>

                {editable && (
                  <div className="flex justify-center mb-4">
                    <button
                      type="button"
                      onClick={() => setPreviewSuccess((v) => !v)}
                      className="px-4 py-1.5 rounded-full text-xs font-bold border border-[#B8862F] text-[#8a5f14] bg-white"
                    >
                      {previewSuccess ? "↩ رجوع لنموذج التأكيد" : "👁 عرض وتعديل شاشة ما بعد التأكيد"}
                    </button>
                  </div>
                )}
                {submitted || (editable && previewSuccess) ? (
                  <div className="text-center py-10 text-emerald-600 font-bold text-lg">
                    <EditableText id="rsvp-success-message">{noAttend ? "وصلت رسالتك للعروسين، شكراً لك! 🌸" : "تم إرسال تأكيد حضورك بنجاح، شكراً لك! 🌸"}</EditableText>
{(qrId || (editable && isQrEnabled(inv))) && <RsvpQrCard inv={inv} qrId={qrId || "preview"} name={qrId ? guestName : "اسم الضيف"} />}
                  </div>
                ) : (
                  <form onSubmit={handleRSVP} className="space-y-7">
{qrFull && (
  <p className="text-center text-sm font-bold text-red-600 bg-red-50 rounded-xl py-3 px-4">
    <EditableText id="rsvp-qr-full-message">عذراً، اكتمل العدد المحدد لهذه الدعوة ولا يمكن تأكيد الحضور.</EditableText>
  </p>
)}
{qrDup && (
  <p className="text-center text-sm font-bold text-red-600 bg-red-50 rounded-xl py-3 px-4">
    <EditableText id="rsvp-qr-dup-message">سبق وسجّلت حضورك من هذا الجهاز، ولا يمكن إنشاء باركود ثاني.</EditableText>
  </p>
)}
                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-name-label">الاسم الكريم</EditableText>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={20}
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="اسمك الكريم"
                        className="w-full bg-[#FAF7F2] border border-[var(--gold)]/30 rounded-2xl px-5 py-3.5 text-base focus:outline-none focus:border-[var(--gold)]"
                      />
                    </div>

{!noAttend && (                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-attend-label">هل ستحضر؟</EditableText>
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        {["نعم", "لا"].map((opt) => {
                          const isActive = attendance === opt
                          return (
                            <EditableButton
                              key={opt}
                              id={isActive ? "bg-rsvp-option-selected" : "bg-rsvp-option-unselected"}
                              type="button"
                              onClick={() => setAttendance(opt)}
                              className={`relative py-3 rounded-xl text-base font-bold transition active:scale-95 active:brightness-90 ${
                                isActive
                                  ? "text-white shadow-md"
                                  : "border border-[var(--gold)]/30 text-[#3D312A] font-medium"
                              }`}
                              style={{
                                backgroundColor: isActive ? "var(--gold)" : "#FAF7F2",
                                // بعض الدعوات لوّن خيار "محدد" و"غير محدد" بنفس اللون تقريباً
                                // من التصميم المباشر (حتى أبيض=أبيض بالاثنين) — فالتعبئة
                                // اللونية وحدها ما تكفي تبين التحديد. الحلقة هذي مستقلة عن
                                // bgColor/color اللي يتحكم فيهم التصميم المباشر، فتضل واضحة
                                // دايماً مهما كان لون الخيارين.
                                boxShadow: isActive
                                  ? `0 0 0 2px #fff, 0 0 0 5px ${inv.textStyles?.["bg-rsvp-option-selected"]?.borderColor || "var(--gold)"}`
                                  : undefined,
                              }}
                            >
                              <EditableText id={`rsvp-option-${opt}`}>
                                {opt}
                              </EditableText>
                            </EditableButton>
                          )
                        })}
                      </div>
                    </div> )}

                    {!noAttend && (editable || !noCompanions) && (
                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-companions-label">
                          عدد المرافقين (عدا حضورك - 0 إن كنت وحدك)
                        </EditableText>
                      </label>
                      <EditableBackground
                        id="bg-rsvp-companions-box"
                        className="flex items-center justify-center gap-6 border border-[var(--gold)]/30 rounded-2xl py-3"
                        style={{ backgroundColor: "#FAF7F2" }}
                      >
                        <EditableButton
                          id="bg-rsvp-counter-btn"
                          type="button"
                          onClick={() =>
                            setCompanions(Math.max(0, companions - 1))
                          }
                          className="w-10 h-10 rounded-full border border-[var(--gold)]/30 flex items-center justify-center text-xl font-bold shadow-sm"
                          style={{ backgroundColor: "#ffffff" }}
                        >
                          -
                        </EditableButton>
                        <span className="text-xl font-bold text-[#4A3B2C]">
                          {companions}
                        </span>
                        <EditableButton
                          id="bg-rsvp-counter-btn"
                          type="button"
                          onClick={() => setCompanions(Math.min(maxCompanions, companions + 1))}
                          className="w-10 h-10 rounded-full border border-[var(--gold)]/30 flex items-center justify-center text-xl font-bold shadow-sm"
                          style={{ backgroundColor: "#ffffff" }}
                        >
                          +
                        </EditableButton>
                      </EditableBackground>
                    </div>
                    )}

{!noNote && (                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-note-label">
                          كلمة للعروسين 💌
                        </EditableText>
                      </label>
                      <textarea
                        rows={3}
                        maxLength={80}
                        value={guestNote}
                        onChange={(e) => setGuestNote(e.target.value)}
                        placeholder={(inv.textStyles as any)?.["rsvp-note-ph"]?.text || "اكتب تهنئتك للعروسين..."}
                        className="w-full bg-[#FAF7F2] border border-[var(--gold)]/30 rounded-2xl px-5 py-3.5 text-base focus:outline-none focus:border-[var(--gold)] resize-none"
                      />
                    </div> )}

                    <EditableButton
                      id="bg-rsvp-submit"
                      type="submit"
                      disabled={isSubmitting}
                      className={`relative w-full py-4 hover:bg-[#9E7024] text-white font-bold rounded-2xl text-base transition active:scale-95 active:brightness-75 shadow-md flex items-center justify-center gap-2 overflow-hidden ${
                        isSubmitting ? "cursor-wait" : ""
                      }`}
                      style={{ backgroundColor: "var(--gold)" }}
                    >
                      {isSubmitting && (
                        // تعتيم ثابت فوق الزر (مش opacity على الزر كله) حتى يبان واضح
                        // مهما كان لون الزر فاتح أو غامق.
                        <span className="absolute inset-0 bg-black/25 pointer-events-none" />
                      )}
                      {isSubmitting && (
                        // mix-blend-difference يخلي لون الدائرة ينعكس تلقائياً حسب لون
                        // الخلفية تحتها، فتضل واضحة مهما كان لون الزر.
                        <span
                          className="relative inline-block w-5 h-5 border-[3px] border-white/40 border-t-white rounded-full animate-spin"
                          style={{ mixBlendMode: "difference" }}
                        />
                      )}
                      <EditableText id="rsvp-submit-button">{noAttend ? "إرسال الرسالة" : "إرسال التأكيد"}</EditableText>
                    </EditableButton>
                  </form>
                )}
              </EditableBackground>
              </Reveal>
            </EditableBackground>
</DuplicableSection>
{isWishesOn(inv) && (<DuplicableSection sectionKey="wishes"><WishesSection inv={inv} /></DuplicableSection>)}
          </div>
        </div>
      </div>

      {/* طبقة الضغط لفتح الدعوة — بدون بطاقة أو زر ظاهر.
          ملاحظة: ما نشيلها فوراً لمن isOpen تصير true، لأن هذا يقطع
          حركة التلاشي البصرية. بدل هيك نخليها opacity-0 لحد ما تخلص
          الحركة (١٠٠٠ملي ثانية) ثم doorRemoved يشيلها كلياً. */}
      {doorCardVisible && inv.doorStyle === "card" && (
        <div
          onClick={handleDoorTap}
          className={`fixed inset-0 z-50 bg-white flex flex-col items-center justify-end pb-14 sm:pb-20 transition-opacity duration-[1400ms] ${
            editable ? "cursor-default opacity-100" : `cursor-pointer ${isOpen ? "opacity-0 pointer-events-none" : "opacity-100"}`
          }`}
          style={{ height: "100dvh" }}
        >
          <video
            key={inv.introVideo || "default-intro-video"}
            ref={videoRef}
            src={inv.introVideo || "/videos/intro.mp4"}
            muted
            playsInline
            preload="none"
            onPlaying={() => setIntroVideoPlaying(true)}
            onEnded={completeOpening}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
          <DoorStartBackground inv={inv} hidden={introVideoPlaying || hideStartUi} />

          {/* دوائر الدق — توّلد بمكان الضغطة بالضبط وتكبر وتختفي */}
          {knockRipples.map((r) => (
            <KnockRipple key={r.id} x={r.x} y={r.y} />
          ))}

          {/* المربع الصغير أسفل الشاشة — خلفية Blur بدل السواد، وحد مزدوج (خارجي وداخلي رفيع).
              يختفي (fade) أول ما تكتمل الدقة الثالثة، قبل ما يبدأ فيديو الفتح. */}
          {!hideStartUi && (
<EditableText id="door-card-box" as="div"
            className={`relative z-10 flex flex-col items-center text-center px-6 py-6 w-[240px] sm:w-[280px] rounded-2xl border border-[var(--gold)]/40 shadow-2xl transition-opacity duration-500 ${
              boxHidden ? "opacity-0" : "opacity-100"
            }`}
            style={{ display: "flex", justifyContent: "center", borderRadius: 16, backgroundColor: "rgba(255, 255, 255, 0.06)", backdropFilter: "blur(18px)", WebkitBackdropFilter: "blur(18px)" }}
          >
            {/* الحد الداخلي الرفيع */}
            <div className="pointer-events-none absolute inset-[6px] border border-[var(--gold)]/30" style={{ borderRadius: "max(calc(var(--box-r, 18px) - 6px), 0px)" }} />

            <p className="text-[11px] tracking-[0.3em] text-[#E8DCC4] mb-3 custom-font-amiri">
              <EditableText id="door-card-title">دعوة زفاف</EditableText>
            </p>
            <p className="text-2xl font-bold text-[#F1D989] custom-font-ruqaa drop-shadow-lg" style={{ marginBottom: 0 }}>
              <EditableText id="door-card-tap-hint">اضغط لفتح الباب</EditableText>
            </p>
          </EditableText>
)}

          {/* تعليمة الدقّات الثلاث + النقاط — عنصر مستقل تحت المربع، بمنتصف الشاشة أفقياً.
              نفس فكرة الاختفاء قبل الفيديو. */}
          {!hideStartUi && (
<EditableText id="door-knock-group" as="div"
            className={`relative z-10 flex flex-col items-center text-center mt-4 transition-opacity duration-500 ${
              boxHidden ? "opacity-0" : "opacity-100"
            }`}
          >
            <p className="text-sm font-bold text-[#F1D989] custom-font-amiri drop-shadow-lg mb-2">
              <EditableText id="door-knock-hint">دُقّوا على الباب ثلاث دقّات ليُفتح</EditableText>
            </p>
            <div className="flex items-center justify-center gap-2.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="rounded-full transition-colors duration-300"
                  style={{
                    width: 9,
                    height: 9,
                    border: "1.5px solid #F1D989",
                    backgroundColor: i < knockCount ? "#F1D989" : "transparent",
                  }}
                />
              ))}
            </div>
          </EditableText>
)}
        </div>
      )}

      {!doorRemoved && inv.doorStyle !== "card" && (
        <div
          onClick={handleDoorTap}
          className={`fixed inset-0 z-50 flex items-center justify-center cursor-pointer transition-opacity duration-[1400ms] bg-white ${
            isOpen ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
          style={{ height: "100dvh" }}
        >
          <video
            key={inv.introVideo || "default-intro-video"}
            ref={videoRef}
            src={inv.introVideo || "/videos/intro.mp4"}
            muted
            playsInline
            preload="none"
            onPlaying={() => setIntroVideoPlaying(true)}
            onEnded={completeOpening}
            className="absolute inset-0 w-full h-full object-cover opacity-100 pointer-events-none"
          />
          <DoorStartBackground inv={inv} hidden={introVideoPlaying || hideStartUi} />
          {!hideStartUi && (
<p className="absolute bottom-10 left-1/2 -translate-x-1/2 z-10 text-[var(--gold)] text-sm md:text-base tracking-widest custom-font-amiri animate-pulse">
            <EditableText id="door-tap-hint">اضغط لفتح الدعوة</EditableText>
          </p>
)}
        </div>
      )}
    </div>
    </GoldAccentScope>
    </DeselectSurface>
</VideoGateContext.Provider>
    {editable && <EditPanel />}
    {editable && (
      <BackgroundsMenu
        sections={withSectionOrder(inv.textStyles, [
          { id: "bg-glass-splash", label: "🖼 صورة الشاشة الأولى (للفتح الزجاجي — اللي تنشق نصين)" },
          { id: "bg-invitation-gold", label: "🟡 اللون الذهبي العام (كل الدعوة)" },
          { id: "bg-hero-glow", label: "نسبة توهج الضوء الذهبي بالقسم الأول" },
          { id: "bg-open-flash", label: "✨ لمعة فتح الدعوة (لون / إيقاف)" },
          { id: "bg-knock-ripple", label: "⭕ دائرة الدق قبل دخول الدعوة (لون / إيقاف)" },
          { id: "bg-schedule-title-flowers", label: "الوردتان بجانب عنوان برنامج الحفل" },
          { id: "bg-hero-section", label: "القسم الأول (الغلاف) — الحجم والخلفية" },
          { id: "bg-verse-section", label: "خلفية قسم الآية وبطاقة الدعوة" },
          { id: "bg-countdown-section", label: "خلفية قسم العداد التنازلي (باقي على فرحنا)" },
          { id: "bg-countdown-box", label: "🟦 مربعات العداد (أيام/ساعات/دقائق/ثواني) — لون الخلفية" },
          ...(isAddCalendarOn(inv) ? [{ id: "bg-savedate-section", label: "خلفية قسم احفظ الموعد" }, { id: "bg-savedate-card", label: "بطاقة احفظ الموعد" }, { id: "bg-savedate-head", label: "ترويسة البطاقة (الشهر)" }, { id: "bg-savedate-ring", label: "🔗 الأذنين فوق البطاقة (اللون)" }, { id: "bg-savedate-flowers", label: "🌸 ورود قسم احفظ الموعد (ألوان وحجم)" }] : []),
          { id: "bg-venue-section", label: "خلفية قسم برنامج الحفل" },
          { id: "bg-location-section", label: "خلفية قسم مكان الحفل" },
          { id: "schedule-bullet-icon", label: "لون نقاط برنامج الحفل" },
          { id: "schedule-flower-icon", label: "أيقونة ولون الوردة المتحركة" },
          { id: "bg-schedule-line", label: "لون الخط الرفيع بين نقاط البرنامج" },
          { id: "bg-map-button", label: "خلفية زر الموقع على الخريطة" },
          { id: "bg-rsvp-section", label: "خلفية قسم تأكيد الحضور (كاملة)" },
          { id: "bg-rsvp-card", label: "خلفية بطاقة تأكيد الحضور" },
          { id: "bg-rsvp-companions-box", label: "خلفية صندوق عدد المرافقين" },
          { id: "bg-rsvp-counter-btn", label: "خلفية زري + / -" },
          { id: "bg-rsvp-option-selected", label: "خلفية وإطار أزرار الحضور (المحددة)" },
          { id: "bg-rsvp-option-unselected", label: "خلفية أزرار الحضور (غير محددة)" },
          { id: "bg-rsvp-submit", label: "خلفية زر إرسال التأكيد" },
          { id: "bg-qr-card", label: "بطاقة الباركود (إطار + نصوص)" },
          { id: "bg-wishes-section", label: "خلفية قسم تهاني وتبريكات" },
          { id: "bg-wish-card", label: "بطاقات التهاني (خلفية + إطار + لون النص)" },
        ], ["bg-verse-section", "bg-countdown-section", "bg-savedate-section", "bg-venue-section", "bg-location-section", "bg-rsvp-section", "bg-wishes-section"])}
      />
    )}
    {editable && (
      // بوضع التصميم المباشر الباب يشتغل عادي زي عند الزوّار (اضغطي عليه
      // ثلاث ضغطات بنفسك لتفتحينه)، وهذا الزر يرجّعك لشاشة الباب المغلقة
      // (بعداد الدقّات صفر) من جديد بأي لحظة، حتى تقدرين تعدّلين نصوصها
      // أو تعيدين تجربة الفتح كم مرة ما تحتاجين بدون تسكير لوحة التصميم.
      <button
        onClick={() => {
          setIsPlaying(false)
          if (timeoutRef.current) clearTimeout(timeoutRef.current)
          if (videoRef.current) {
            videoRef.current.pause()
            videoRef.current.currentTime = 0
          }
          setShowFlash(false)
          setIsOpen(false)
          setDoorRemoved(false)
          setKnockCount(0)
          setBoxHidden(false)
          setKnockRipples([])
        }}
        style={{
          position: "fixed",
          bottom: 70,
          insetInlineStart: 16,
          zIndex: 530,
          padding: "9px 16px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,.2)",
          background: "rgba(0,0,0,.65)",
          color: "#fff",
          fontSize: 12,
          fontWeight: 700,
          fontFamily: "system-ui, sans-serif",
          cursor: "pointer",
          boxShadow: "0 6px 18px rgba(0,0,0,.35)",
        }}
      >
        🔄 ابدأ من شاشة الباب
      </button>
    )}
    {editable && isPlaying && (
      // زر تخطي فيديو الفتح وقت التصميم بس — يقفل الفيديو فوراً وينهي
      // حركة الفتح زي ما لو خلصت لحالها، حتى ما تنتظرين مدتها كل مرة
      // تجربين تصميم خطوة المحتوى النهائي وأنتِ بنص خطوة الفتح.
      <button
        onClick={() => {
          videoRef.current?.pause()
          completeOpening()
        }}
        style={{
          position: "fixed",
          bottom: 114,
          insetInlineStart: 16,
          zIndex: 530,
          padding: "9px 16px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,.2)",
          background: "rgba(184,134,47,.85)",
          color: "#fff",
          fontSize: 12,
          fontWeight: 700,
          fontFamily: "system-ui, sans-serif",
          cursor: "pointer",
          boxShadow: "0 6px 18px rgba(0,0,0,.35)",
        }}
      >
        ⏭️ تخطي فيديو الفتح
      </button>
    )}
    </EditModeProvider>
  )
}

// ─── نسخة كاملة ثالثة من نفس قالب "وصال" (نفس الكود بالضبط) — نسخة
// مستقلة تماماً بملفها عشان تقدرين تعدّلين تصميمها لاحقاً بدون ما يأثر
// على القالبين السابقين فوق. تُختار من لوحة التحكم عبر templateType="wisal3".
// ───────────────────────────────────────────────────────────────────
function WisalTemplateThreeView({
  inv,
  editable = false,
  onStylesChange,
  customFonts = [],
  skipIntro = false,
  silent = false,
  onDoorOpened,
}: {
  inv: Invitation
  editable?: boolean
  onStylesChange?: (styles: Record<string, TextStyle>) => void
  customFonts?: CustomFont[]
  skipIntro?: boolean
  // لما الباب يشتغل كطبقة فتح فوق قالب ثاني: صامت + يبلّغ لما ينفتح
  silent?: boolean
  onDoorOpened?: () => void
}) {
  const introRemoved = isIntroRemoved(inv)
  const startRemoved = isStartScreenRemoved(inv)
  // بوضع "التصميم المباشر" نعرض شاشة البداية دايماً (المصمم يحتاج يشوفها
  // ويعدّلها)، والتخطي يطبّق بس عند الزوّار.
  const hideStartUi = startRemoved && !editable
  const startsOpened = skipIntro || (startRemoved && introRemoved && !editable)
  const [isOpen, setIsOpen] = useState(startsOpened)
  useEffect(() => { if (isOpen) onDoorOpened?.() }, [isOpen])
  const [isPlaying, setIsPlaying] = useState(false)
  useEffect(() => {
    setOpenPhase(silent ? "overlay" : "body", isOpen ? "open" : isPlaying ? "video" : "start")
    return () => { if (silent) setOpenPhase("overlay", null) }
  }, [isOpen, isPlaying])
  const [introVideoPlaying, setIntroVideoPlaying] = useState(false)
  // القالب 2: الباب ما ينفتح إلا بعد ٣ "دقّات" (ضغطات) متتالية بدل ضغطة
  // وحدة — هذا العداد يتابع كم دقة صارت لحد الآن.
  const [knockCount, setKnockCount] = useState(0)
  // المربع (والتعليمة تحته) يختفي أول بمجرد ما تكتمل الدقة الثالثة،
  // وبعدها بلحظة يبدأ فيديو الفتح — حتى ما يضلوا فوق بعض بنفس الوقت.
  const [boxHidden, setBoxHidden] = useState(false)
  // دوائر "الدق" اللي تطلع بمكان الضغطة بالضبط وتختفي بعد لحظات
  const [knockRipples, setKnockRipples] = useState<
    { id: number; x: number; y: number }[]
  >([])
  const knockRippleIdRef = useRef(0)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const knockAudioRef = useRef<HTMLAudioElement | null>(null)

  // صوت دقّة الباب: لو المشرف رفع صوت مخصص (knockSoundUrl) نشغّله هو —
  // وإلا نرجع لصوت مُصنَّع بالمتصفح مباشرة (بدون ملف صوتي خارجي)، نغمتين
  // خشبيتين قصيرتين متتاليتين تحاكي صوت "طق طق" بسيط.
  const playKnockSound = () => {
    if (inv.knockSoundUrl) {
      try {
        if (
          !knockAudioRef.current ||
          knockAudioRef.current.src !== inv.knockSoundUrl
        ) {
          knockAudioRef.current = new Audio(inv.knockSoundUrl)
        }
        const audio = knockAudioRef.current
        audio.currentTime = 0
        audio.play().catch(() => {})
        return
      } catch {
        // نكمل لصوت المتصفح الافتراضي لو الصوت المرفوع ما اشتغل
      }
    }
    try {
      const AudioCtx =
        window.AudioContext || (window as any).webkitAudioContext
      if (!AudioCtx) return
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx()
      const ctx = audioCtxRef.current
      if (ctx.state === "suspended") ctx.resume()

      const now = ctx.currentTime
      ;[0, 0.09].forEach((delay) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = "triangle"
        osc.frequency.setValueAtTime(140, now + delay)
        osc.frequency.exponentialRampToValueAtTime(70, now + delay + 0.08)
        gain.gain.setValueAtTime(0.0001, now + delay)
        gain.gain.exponentialRampToValueAtTime(0.5, now + delay + 0.01)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.12)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now + delay)
        osc.stop(now + delay + 0.14)
      })
    } catch {
      // متصفحات ما تدعم Web Audio API — نتجاهل الصوت بصمت بدون كسر الضغطة
    }
  }
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const timeoutRef = useRef<NodeJS.Timeout | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const fullH = useContainerHeight(scrollContainerRef)
  const [particles, setParticles] = useState<GoldenParticle[]>([])

  // نحسب الوقت المتبقي فعلياً بالاعتماد على موعد المناسبة (eventDateTime).
  // لو الدعوة ما عندها موعد محدد (دعوات قديمة قبل إضافة هالحقل)، نرجع
  // لنفس القيم الافتراضية اللي كانت موجودة سابقاً حتى ما ينكسر العرض.
  const calcTimeLeft = () => {
    if (!inv.eventDateTime) {
      return { days: 108, hours: 14, minutes: 51, seconds: 12 }
    }
    const diff = new Date(inv.eventDateTime).getTime() - Date.now()
    if (isNaN(diff) || diff <= 0) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0 }
    }
    return {
      days: Math.floor(diff / (1000 * 60 * 60 * 24)),
      hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((diff / (1000 * 60)) % 60),
      seconds: Math.floor((diff / 1000) % 60),
    }
  }

  const [timeLeft, setTimeLeft] = useState(calcTimeLeft)
  const [attendance, setAttendance] = useState("نعم")
  const [companions, setCompanions] = useState(0)
  // خيارات المرافقين (من لوحة التحكم): إخفاء الخانة أو تحديد أقصى عدد

  const noCompanions = !!inv.textStyles?.["rsvp-companions"]?.hidden
  const noAttend = !!inv.textStyles?.["rsvp-attend"]?.hidden // وضع «رسالة للعروسين» بدل تأكيد الحضور
  const noNote = !!inv.textStyles?.["rsvp-note"]?.hidden

  const maxCompanions = Math.max(0, Math.min(20, inv.textStyles?.["rsvp-companions"]?.max ?? 20))

  const companionsValue = noCompanions || noAttend ? 0 : Math.min(companions, maxCompanions)
  const [guestName, setGuestName] = useState("")
  const [guestNote, setGuestNote] = useState("")
  const [submitted, setSubmitted] = useState(false)
  // معاينة شاشة "بعد تأكيد الحضور" بوضع التصميم المباشر فقط (تتيح تعديلها)
  const [previewSuccess, setPreviewSuccess] = useState(false)
  const [qrId, setQrId] = useState<string | null>(null)
  const [qrFull, setQrFull] = useState(false)
  const [qrDup, setQrDup] = useState(false)
  const [showFlash, setShowFlash] = useState(false)
  // يصير true من لحظة ما الضيف يضغط "إرسال التأكيد" لحد ما الطلب يخلص —
  // نعطّل الزر ونعرض مؤشر تحميل عليه عشان الضيف يتأكد إن ضغطته سجّلت.
  const [isSubmitting, setIsSubmitting] = useState(false)
  // بعض متصفحات الجوال (خصوصاً Safari بالآيفون) عندها خلل معروف: طبقة
  // كانت شغالة فوق الشاشة (position:absolute) لو انخفت بس بـ opacity+
  // pointer-events-none (بدون ما تنشال فعلياً من الصفحة)، أحياناً توقف
  // التمرير باللمس حتى لو صارت شفافة تماماً — كإنها تفضل "عالقة" بمنطقة
  // اكتشاف اللمس. الحل الأضمن: نشيل طبقة "اضغط لفتح الدعوة" كلياً من
  // الشجرة (unmount) بعد ما تخلص حركة التلاشي (نفس مدة duration-[1400ms])،
  // بدل الاعتماد على opacity/pointer-events فقط.
  const [doorRemoved, setDoorRemoved] = useState(startsOpened)
  const [doorBgVideoFailed, setDoorBgVideoFailed] = useState(false)
  // بوضع "التصميم المباشر" ما نتخطى شاشة الباب أبداً — تظهر وتتصرف
  // بالضبط زي ما يشوفها الضيف (تُضغط لتنتقل لحركة الفتح ثم لمحتوى
  // الدعوة)، حتى يقدر المصمم يشرف على الخطوات الثلاث كلها لا بس الأخيرة.
  const doorCardVisible = !doorRemoved

  const generateGoldenParticles = () => {
    const items: GoldenParticle[] = []
    for (let i = 0; i < 25; i++) {
      items.push({
        id: i,
        type: i % 2 === 0 ? "heart" : "star",
        left: Math.random() * 92 + 4,
        size: Math.random() * 8 + 8,
        duration: Math.random() * 8 + 10,
        delay: Math.random() * 5,
      })
    }
    setParticles(items)
  }

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calcTimeLeft())
    }, 1000)
    return () => clearInterval(timer)
  }, [inv.eventDateTime])

  // بوضع "التصميم المباشر" ما نتخطى خطوات فتح الدعوة — يشوف المصمم
  // شاشة الباب المغلق أول شي (زي أي زائر بالظبط)، ويضغط عليها بنفسه
  // لينتقل لحركة الفتح ثم لمحتوى الدعوة، حتى يقدر يعدّل ويشرف على
  // الخطوات الثلاث كلها (الباب، حركة الفتح/الدق، ثم المحتوى) لا بس
  // الخطوة الأخيرة. زر "🔄 ابدأ من شاشة الباب" تحت يرجّعه لأول خطوة
  // بأي وقت أثناء التصميم.

  // معاينة بدون فيديو الفتح (skipIntro) — بما إن isOpen/doorRemoved
  // بدؤوا true من الأساس، نولّد الورد المتطاير مرة وحدة فقط أول ما
  // تفتح الصفحة، حتى يطلع نفس تأثير لحظة اكتمال الفتح العادية.
  useEffect(() => {
    if (startsOpened) generateGoldenParticles()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // "حذف شاشة البداية": نشغّل فيديو الفتح تلقائياً أول ما تنفتح الدعوة بدل
  // ما نستنى ضغطة الزائر. لو المتصفح منع التشغيل التلقائي، التشغيل يفشل
  // وننتقل للمحتوى مباشرة (catch) فما يعلق الزائر.
  const autoStartedRef = useRef(false)
  useEffect(() => {
    if (!hideStartUi || introRemoved || skipIntro || autoStartedRef.current) return
    autoStartedRef.current = true
    if (inv.skipIntroVideo) completeOpening()
    else startDoorOpenSequence()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const musicHint = useStartMusicOnFirstTouch(audioRef, !isMusicOff(inv) && (hideStartUi || (startsOpened && !editable)))

  // إعادة تشغيل تلاشي نصوص القسم الأول عند الطلب (زر "▶ جرّب الآن" بلوحة
  // الانتقالات) — نخفي النصوص فوراً (بدون أي انتقال مرئي لهالخطوة نفسها)
  // ثم نرجعها تظهر بالإطار التالي، حتى تشتغل حركة CSS transition من جديد
  // بنفس المدة/السرعة المختارة حالياً، وتشوف المصمم النتيجة النهائية فوراً.
  const replayDoorTextTransition = () => {
    setDoorRemoved(false)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setDoorRemoved(true))
    })
  }

  const completeOpening = () => {
    audioRef.current?.play().catch(() => {})
    setIsOpen((prev) => {
      if (!prev) {
        generateGoldenParticles()
        if (introRemoved) {
          // خيار "حذف الفتح": بدون لمعة وبدون تلاشي — نشيل شاشة الباب
          // فوراً ونوصل للقسم الأول مباشرة.
          setDoorRemoved(true)
        } else {
          setShowFlash(true)
          setTimeout(() => setShowFlash(false), 1300)
          // نفس مدة "transition-opacity duration-[1400ms]" لطبقة الباب، زائد
          // هامش بسيط، حتى تخلص اللمعة وتلاشي الصورة سوا بدون قفزة بينهم.
          setTimeout(() => setDoorRemoved(true), 1450)
        }
      }
      return true
    })
    setIsPlaying(false)
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
  }

  // مدة حركة دائرة الدق (لازم تطابق KNOCK_RIPPLE_MS بمدة @keyframes
  // knockRipple بالـ<style> تحت — نستخدمها هنا كمان لتأخير بداية فيديو
  // الفتح بالدقة الثالثة حتى تختفي الدائرة أول.
  const KNOCK_RIPPLE_MS = 600

  const startDoorOpenSequence = () => {
    setIsPlaying(true)
    if (!isIntroSoundOn(inv)) audioRef.current?.play().catch(() => {})
    if (videoRef.current) {
      const v = videoRef.current
      const introSound = isIntroSoundOn(inv)
      if (introSound) v.muted = false
      v.play().catch(() => {
        if (!introSound) return completeOpening()
        v.muted = true // المتصفح منع الصوت: نشغّله صامت
        v.play().catch(() => completeOpening())
      })
      // الحد الأقصى 5 ثواني يُحسب من لحظة ما يبدأ الفيديو فعلياً يشتغل (مو من
      // طلب التشغيل)، عشان لو الفيديو تأخر بالتحميل ما نقطعه قبل ما يبان.
      // ولو ما بدأ أبداً خلال 12 ثانية نكمل للمحتوى.
      v.addEventListener(
        "playing",
        () => {
          if (timeoutRef.current) clearTimeout(timeoutRef.current)
          const lim = introLimitMs(inv, introSound)
          if (lim !== null) timeoutRef.current = setTimeout(() => {
            v.pause()
            completeOpening()
          }, lim)
        },
        { once: true },
      )
      timeoutRef.current = setTimeout(() => {
        v.pause()
        completeOpening()
      }, 12000)
    } else {
      completeOpening()
    }
  }

  const handleDoorTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isOpen) return
    if (isPlaying) {
      videoRef.current?.pause()
      completeOpening()
      return
    }

    // دائرة الدق تطلع بمكان الضغطة بالضبط (إحداثيات نسبية لحاوية الطبقة)
    // وتختفي تلقائياً بعد ما تخلص حركة التكبير/التلاشي.
    const rect = e.currentTarget.getBoundingClientRect()
    const rippleId = ++knockRippleIdRef.current
    setKnockRipples((prev) => [
      ...prev,
      { id: rippleId, x: e.clientX - rect.left, y: e.clientY - rect.top },
    ])
    setTimeout(() => {
      setKnockRipples((prev) => prev.filter((r) => r.id !== rippleId))
    }, KNOCK_RIPPLE_MS)
    playKnockSound()

    // القالب 2: أول دقتين بس نعدّهم ونعرض النقاط تتعبى، وبالدقة الثالثة
    // نبدأ فعلياً حركة فتح الباب — بس نستنى لحد ما دائرة الدق تختفي أول
    // (نفس مدة KNOCK_RIPPLE_MS) قبل ما نشغّل فيديو الفتح.
    const nextKnock = knockCount + 1
    if (nextKnock < 3) {
      setKnockCount(nextKnock)
      return
    }
    setKnockCount(nextKnock)
    setBoxHidden(true)
    // "تخطي فيديو الفتح": نخلي الثلاث دقّات (الخطوة الأولى) زي ما هي،
    // بس بعد آخر دقة نفتح المحتوى فوراً بدون تشغيل فيديو/حركة الفتح.
    if (inv.skipIntroVideo || introRemoved) {
      setTimeout(completeOpening, KNOCK_RIPPLE_MS)
    } else {
      setTimeout(startDoorOpenSequence, KNOCK_RIPPLE_MS)
    }
  }

  const handleRSVP = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return
    setIsSubmitting(true)

    try {
      // لو الدعوة فيها باركود وانتهى العدد المحدد: ما نقبل تأكيد الحضور أبداً
      setQrFull(false)
      setQrDup(false)
      if (!editable && !noAttend && isQrEnabled(inv) && attendance === "نعم" && guestName.trim()) {
        const r = await registerRsvpQr(inv, guestName, attendance, companionsValue, guestNote)
        if (r.full) {
          setQrFull(true)
          return
        }
        if (r.dup) {
          setQrDup(true)
          return
        }
        if (r.existing && r.id) {
          // سجّل قبل: نعرض له باركوده القديم بدون إعادة تسجيل ولا إرسال للشيت
          if (r.name) setGuestName(r.name)
          setQrId(r.id)
          setSubmitted(true)
          return
        }
        if (r.id) setQrId(r.id)
      }
      // يترسل فعلياً لشيت جوجل بس لو الدعوة عندها sheetId (دعوة خاصة
      // اتنشأت من لوحة تحكم). بدونه تبقى معاينة محلية فقط زي قبل.
      if (inv.sheetId) {
        const result = await submitRSVP({
          sheetId: inv.sheetId,
          name: guestName,
          attendance: noAttend ? "رسالة فقط" : attendance,
          companions: companionsValue,
          message: guestNote,
        })
        if (!result.success) {
          console.error("فشل إرسال تأكيد الحضور للشيت")
        }
      }

      if (!editable && (noAttend || (isWishesOn(inv) && attendance === "نعم")) && guestNote.trim() && guestName.trim()) void postWish(inv, guestName, guestNote)
      setSubmitted(true)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <EditModeProvider
      editable={editable}
      initialStyles={inv.textStyles || {}}
      onStylesChange={onStylesChange}
      onUploadImage={uploadDesignImage}
      customFonts={customFonts}
    >
    <VideoGateContext.Provider value={doorRemoved}>
    <DeselectSurface>
    <GoldAccentScope>
    <div
      className="relative h-full w-full bg-[#FAF7F2] text-[#3D312A] font-sans overflow-hidden"
      dir="rtl"
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@400;700&family=Amiri:wght@400;700&family=Tajawal:wght@400;500;700&display=swap');
        @keyframes goldenParticle {
          0% { transform: translate3d(0, 0, 0) rotate(0deg); opacity: 0; }
          15% { opacity: 0.6; }
          85% { opacity: 0.6; }
          100% { transform: translate3d(15px, -110vh, 0) rotate(360deg); opacity: 0; }
        }
        @keyframes goldLine{
0%{transform:translateX(-120%)}
100%{transform:translateX(350%)}
}
@keyframes fadeInUp{
0%{opacity:0}
100%{opacity:1}
}
        @keyframes bounceDown {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(8px); }
        }
        @keyframes goldFlash {
          0% { opacity: 0; }
          45% { opacity: 0.85; }
          100% { opacity: 0; }
        }
        @keyframes knockRipple {
          0% { transform: translate(-50%, -50%) scale(0.2); opacity: 0.65; }
          100% { transform: translate(-50%, -50%) scale(2.4); opacity: 0; }
        }
        .royal-scroll::-webkit-scrollbar { display: none; }
        .royal-scroll {
          -webkit-overflow-scrolling: touch;
          overscroll-behavior-y: contain;
          touch-action: pan-x pan-y pinch-zoom;
        }
        .custom-font-ruqaa { font-family: 'Aref Ruqaa', serif; }
        .custom-font-amiri { font-family: 'Amiri', serif; }
        .custom-font-tajawal { font-family: 'Tajawal', sans-serif; }
      `}</style>

      <audio
        ref={audioRef}
        muted={silent}
        src={isMusicOff(inv) ? undefined : inv.musicUrl || "/music/background.mp3"}
        loop
      />
      {musicHint}

      {/* لمعة ذهبية لحظة فتح الدعوة */}
      {showFlash && <OpenFlash inv={inv} />}

      <div
        ref={scrollContainerRef}
        className="absolute inset-0 overflow-y-auto overflow-x-hidden z-10 royal-scroll"
      >
        <div className="relative w-full">
          <AddedTexts />
          {/* القسم الأول مع الخلفية والزهور — إما صورة أو مقطع فيديو
              (لو المستخدم ما اختار وحدة منهم، نرجع للافتراضي: صورة + فيديو
              خفيف فوقها، بنفس الشكل الأصلي) */}
          <EditableBackground
            id="bg-hero-section"
            className="relative min-h-dvh w-full flex flex-col justify-between overflow-hidden text-[#FDFBF7] animate-[fadeInUp_1s] bg-cover bg-center"
            style={{
              minHeight: fullH,
              ...(inv.doorBgVideo && !doorBgVideoFailed
                ? { backgroundColor: "#000" }
                : {
                    backgroundImage: `url("${inv.heroBg || "/images/hero-bg.jpg"}")`,
                  }),
            }}
          >
            <div className="absolute top-0 left-0 w-full h-[3px] overflow-hidden z-50">
              <div className="h-full w-[35%] bg-gradient-to-r from-transparent via-[var(--gold)] to-transparent animate-[goldLine_3s_linear_infinite]" />
            </div>
            <HeroGlow hasImage={!!(inv.heroBg || inv.textStyles?.["bg-hero-section"]?.imageUrl)} />
            {(inv.doorBgVideo || (!inv.heroBg && !inv.textStyles?.["bg-hero-section"]?.imageUrl)) && !doorBgVideoFailed && (
              <GatedBgVideo
                key={inv.doorBgVideo || "default-door-bg"}
                src={inv.doorBgVideo || "/videos/door-bg.mp4"}
                play={isOpen || editable}
                loop={!inv.textStyles?.["door-video-loop"]?.hidden}
                muted
                playsInline
                onError={() => setDoorBgVideoFailed(true)}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none z-0"
              />
            )}
            <div className="absolute inset-0 pointer-events-none z-0" />


            <FloatingParticles particles={particles} />

            <DoorTextReveal doorRemoved={doorRemoved} minHeight={fullH}>
              <div />
              <div className="my-auto flex flex-col items-center text-center">
                <p className="text-base md:text-lg tracking-widest text-[#E8DCC4] mb-2 custom-font-amiri">
                  <EditableText id="intro-title">دعوة زفاف</EditableText>
                </p>
                <span className="text-[var(--gold)] text-xl mb-4">
                  <EditableText id="intro-icon">✿</EditableText>
                </span>
                {!fieldOff(inv, "groom") && (<h1 className="text-5xl min-[380px]:text-6xl min-[440px]:text-7xl md:text-9xl max-w-full break-words text-white mb-1 leading-none custom-font-ruqaa drop-shadow-2xl">
                  <EditableText id="groom">{inv.groom}</EditableText>
                </h1>)}
                {!fieldOff(inv, "groom") && !fieldOff(inv, "bride") && (<span className="text-3xl text-[var(--gold)] my-3 custom-font-ruqaa">
                  <EditableText id="names-separator">و</EditableText>
                </span>)}
                {!fieldOff(inv, "bride") && (<h1 className="text-5xl min-[380px]:text-6xl min-[440px]:text-7xl md:text-9xl max-w-full break-words text-white mt-1 leading-none custom-font-ruqaa drop-shadow-2xl">
                  <EditableText id="bride">{inv.bride}</EditableText>
                </h1>)}
                <div className="mt-8 space-y-2">
                  <p className="text-xl md:text-2xl text-[#FDFBF7] custom-font-amiri">
                    <EditableText id="date">{inv.date}</EditableText>
                  </p>
                  <p className="text-base md:text-lg text-[#E8DCC4] custom-font-tajawal">
                    <EditableText id="welcome-message">
                      فتحنا باب فرحتنا... وطارت البشائر تدعوكم
                    </EditableText>
                  </p>
                </div>
              </div>
              <div className="mb-4 flex flex-col items-center opacity-80">
                <p className="text-sm tracking-widest text-[#E8DCC4] mb-1 custom-font-tajawal">
                  <EditableText id="scroll-hint">مرر للأسفل</EditableText>
                </p>
                <ScrollArrow inv={inv} />
              </div>
            </DoorTextReveal>
          </EditableBackground>

          {/* الأقسام السفلية (مكبرة بنسبة 20%) */}
          <div className="w-full bg-[#FAF7F2] text-[#3D312A] relative z-20 flex flex-col">
            {/* قسم الآية وبطاقة الدعوة والعداد التنازلي — خلفية كريمية
                (قابلة للتلوين أو وضع صورة من التصميم المباشر) */}
<DuplicableSection sectionKey="verse">
            <EditableBackground
              id="bg-verse-section"
              className="py-24 px-6 flex flex-col items-center"
              style={{ backgroundColor: "#FAF7F2" }}
            >
              {!fieldOff(inv, "verse") && (<Reveal write className="text-center max-w-xl mb-20">
                <p
                  className="whitespace-pre-line leading-loose text-[#5A4A3C] custom-font-amiri break-keep"
                  style={{ fontSize: "clamp(1rem, 4.2vw, 1.5rem)" }}
                >
                  <EditableText id="verse">{inv.verse}</EditableText>
                </p>
              </Reveal>)}

              {/* بطاقة الدعوة التقليدية — نص تقليدي مكوّن من 9 أسطر منفصلة
                  (كل سطر EditableText مستقل، قابل للتعديل والتحكم بحجمه
                  ولونه من التصميم المباشر لكل دعوة على حدة) */}
              <Reveal write className="text-center max-w-lg mb-20">
                <p className="text-base text-[#8C7A6B] mb-6 custom-font-amiri">
                  <EditableText id="invite-line-1">
                    اللهم بارك لهما وبارك عليهما واجمع بينهما في خير
                  </EditableText>
                </p>

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-loose custom-font-amiri mb-1">
                  <EditableText id="invite-line-2">في ليلة جميلة</EditableText>
                </p>
                <p className="text-lg md:text-xl text-[#5A4A3C] leading-loose custom-font-amiri mb-6">
                  <EditableText id="invite-line-3">يضوي الفرح بعالي سماها</EditableText>
                </p>

                <h3 className="text-2xl md:text-3xl font-bold text-[#4A3B2C] mb-6 custom-font-amiri">
                  <EditableText id="invite-line-4">تتشرف</EditableText>
                </h3>

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-relaxed custom-font-amiri mb-6">
                  <EditableText id="invite-line-5">
                    {inv.groomFamily || "عائلة العريس"} و {inv.brideFamily || "عائلة العروس"}
                  </EditableText>
                </p>

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-relaxed custom-font-amiri mb-8">
                  <EditableText id="invite-line-6">
                    بدعوتكم لحضور حفل زفاف نجلهم وابنتهم
                  </EditableText>
                </p>

                {(!fieldOff(inv, "groom") || !fieldOff(inv, "bride")) && (<h2 className="text-4xl md:text-5xl font-bold text-[#4A3B2C] mb-8 custom-font-amiri">
                  <EditableText id="invite-line-7">
                    {[!fieldOff(inv, "groom") && inv.groom, !fieldOff(inv, "bride") && inv.bride].filter(Boolean).join(" & ")}
                  </EditableText>
                </h2>)}

                <p className="text-lg md:text-xl text-[#5A4A3C] leading-relaxed custom-font-amiri mb-6">
                  <EditableText id="invite-line-8">
                    وذلك بمشيئة الله تعالى {inv.date}
                  </EditableText>
                </p>

                <p className="text-base text-[#8C7A6B] custom-font-amiri">
                  <EditableText id="invite-line-9">
                    ويسعدنا حضوركم فهو زينة الفرح والسرور
                  </EditableText>
                </p>
              </Reveal>
            </EditableBackground>
</DuplicableSection>

            {/* قسم العداد التنازلي (باقي على فرحنا) — منفصل عن قسم الآية
                وبطاقة الدعوة، خلفية كريمية مستقلة قابلة للتلوين/الإخفاء
                لحالها من التصميم المباشر (معرّفها bg-countdown-section). */}
{!fieldOff(inv, "eventDateTime") && (<DuplicableSection sectionKey="countdown">
            <EditableBackground
              id="bg-countdown-section"
              className="py-16 px-6 flex flex-col items-center"
              style={{ backgroundColor: "#FAF7F2" }}
            >
              <Reveal write className="text-center w-full max-w-lg mb-16">
                <h4 className="text-2xl md:text-3xl font-bold text-[#4A3B2C] mb-10 custom-font-amiri">
                  <EditableText id="countdown-title">باقي على فرحنا</EditableText>
                </h4>
                <div
                  className="flex justify-center items-center gap-2 sm:gap-4"
                  dir="ltr"
                >
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-seconds"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {String(timeLeft.seconds).padStart(2, "0")}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-seconds">ثانية</EditableText>
                    </span>
                  </EditableBackground>
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-minutes"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {String(timeLeft.minutes).padStart(2, "0")}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-minutes">دقيقة</EditableText>
                    </span>
                  </EditableBackground>
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-hours"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {String(timeLeft.hours).padStart(2, "0")}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-hours">ساعة</EditableText>
                    </span>
                  </EditableBackground>
                  <EditableBackground id="bg-countdown-box" className="flex flex-col items-center bg-white border border-[var(--gold)]/30 rounded-2xl px-1 sm:px-5 py-3 sm:py-4 shadow-sm min-w-0 flex-1 sm:flex-none sm:min-w-[85px] md:min-w-[110px]">
                    <EditableText
                      id="countdown-number-days"
                      className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#4A3B2C] custom-font-amiri"
                    >
                      {timeLeft.days}
                    </EditableText>
                    <span className="text-sm text-[#8C7A6B] mt-1">
                      <EditableText id="countdown-label-days">يوم</EditableText>
                    </span>
                  </EditableBackground>
                </div>
              </Reveal>
            </EditableBackground>
</DuplicableSection>)}
{isAddCalendarOn(inv) && (<DuplicableSection sectionKey="savedate"><SaveTheDateSection inv={inv} /></DuplicableSection>)}

            {/* قسم برنامج الحفل — خلفية حمراء (قابلة للتلوين من التصميم المباشر) */}
<DuplicableSection sectionKey="venue">
            <EditableBackground
              id="bg-venue-section"
              className="py-20 px-6 flex flex-col items-center text-[#F5EBE0] border-t-2 border-[var(--gold)]"
              style={{ backgroundColor: "#4E1019" }}
            >
              {inv.schedule && inv.schedule.length > 0 && (
                <Reveal write className="text-center max-w-lg w-full">
                  <div className="flex items-center justify-center gap-3 mb-10">
                    <ScheduleTitleFlower />
                    <h3 className="text-3xl font-bold text-[#F1D989] custom-font-amiri">
                      <EditableText id="schedule-title">برنامج الحفل</EditableText>
                    </h3>
                    <ScheduleTitleFlower />
                  </div>
                  <div className="text-base md:text-lg text-[#F5EBE0]">
                    <ScheduleTrack
                      containerRef={scrollContainerRef}
                      items={inv.schedule}
                    />
                  </div>
                </Reveal>
              )}
            </EditableBackground>
</DuplicableSection>

            {/* قسم مكان الحفل — منفصل عن قسم البرنامج، خلفية حمراء مستقلة
                قابلة للتلوين/الإخفاء لحالها من التصميم المباشر (معرّفها
                bg-location-section). */}
<DuplicableSection sectionKey="location">
            <EditableBackground
              id="bg-location-section"
              className="py-20 px-6 flex flex-col items-center text-[#F5EBE0] border-t-2 border-[var(--gold)]"
              style={{ backgroundColor: "#4E1019" }}
            >
              <Reveal write className="text-center max-w-lg w-full">
                <h3 className="text-3xl font-bold text-[#F1D989] mb-7 custom-font-amiri">
                  <EditableText id="venue-title">مكان الحفل</EditableText>
                </h3>
                {!fieldOff(inv, "venue") && (<h4 className="text-2xl font-bold text-[#F5EBE0] mb-3">
                  <EditableText id="venue">{inv.venue}</EditableText>
                </h4>)}
                <p className="text-base text-[#E8DCC4]/80 mb-7">
                  <EditableText id="city">{inv.city}</EditableText>
                </p>
                {!fieldOff(inv, "mapUrl") && (<EditableLinkBackground
                  id="bg-map-button"
                  href={normalizeExternalUrl(inv.mapUrl, "https://maps.google.com")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full text-base font-bold text-white hover:bg-[#9E7024] shadow-md"
                  style={{ backgroundColor: "var(--gold)" }}
                >
                  <EditableText id="map-button-text">الموقع على الخريطة</EditableText>
                </EditableLinkBackground>)}
              </Reveal>
            </EditableBackground>
</DuplicableSection>

            {/* قسم تأكيد الحضور — يرجع كريمي مع خط ذهبي فاصل (قابلة للتلوين من التصميم المباشر) */}
<DuplicableSection sectionKey="rsvp">
            <EditableBackground
              id="bg-rsvp-section"
              className="py-20 px-6 flex flex-col items-center border-t-2 border-[var(--gold)]"
              style={{ backgroundColor: "#FAF7F2" }}
            >
              <Reveal write className="max-w-md w-full">
              <EditableBackground
                id="bg-rsvp-card"
                className="bg-white border border-[var(--gold)]/30 rounded-3xl p-10 shadow-lg"
              >
                <div className="text-center mb-10">
                  <span className="text-lg">
                    <EditableText id="rsvp-icon">⚙️</EditableText>
                  </span>
                  <h3 className="text-3xl font-bold text-[#4A3B2C] mt-2 custom-font-amiri">
                    <EditableText id="rsvp-title">{noAttend ? "رسالة للعروسين" : "تأكيد الحضور"}</EditableText>
                  </h3>
                  <p className="text-sm text-[#8C7A6B] mt-1">
                    <EditableText id="rsvp-subtitle">{noAttend ? "يسعدنا كلمتكم الطيبة" : "يسعدنا تأكيد حضوركم"}</EditableText>
                  </p>
                </div>

                {editable && (
                  <div className="flex justify-center mb-4">
                    <button
                      type="button"
                      onClick={() => setPreviewSuccess((v) => !v)}
                      className="px-4 py-1.5 rounded-full text-xs font-bold border border-[#B8862F] text-[#8a5f14] bg-white"
                    >
                      {previewSuccess ? "↩ رجوع لنموذج التأكيد" : "👁 عرض وتعديل شاشة ما بعد التأكيد"}
                    </button>
                  </div>
                )}
                {submitted || (editable && previewSuccess) ? (
                  <div className="text-center py-10 text-emerald-600 font-bold text-lg">
                    <EditableText id="rsvp-success-message">{noAttend ? "وصلت رسالتك للعروسين، شكراً لك! 🌸" : "تم إرسال تأكيد حضورك بنجاح، شكراً لك! 🌸"}</EditableText>
{(qrId || (editable && isQrEnabled(inv))) && <RsvpQrCard inv={inv} qrId={qrId || "preview"} name={qrId ? guestName : "اسم الضيف"} />}
                  </div>
                ) : (
                  <form onSubmit={handleRSVP} className="space-y-7">
{qrFull && (
  <p className="text-center text-sm font-bold text-red-600 bg-red-50 rounded-xl py-3 px-4">
    <EditableText id="rsvp-qr-full-message">عذراً، اكتمل العدد المحدد لهذه الدعوة ولا يمكن تأكيد الحضور.</EditableText>
  </p>
)}
{qrDup && (
  <p className="text-center text-sm font-bold text-red-600 bg-red-50 rounded-xl py-3 px-4">
    <EditableText id="rsvp-qr-dup-message">سبق وسجّلت حضورك من هذا الجهاز، ولا يمكن إنشاء باركود ثاني.</EditableText>
  </p>
)}
                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-name-label">الاسم الكريم</EditableText>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={20}
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="اسمك الكريم"
                        className="w-full bg-[#FAF7F2] border border-[var(--gold)]/30 rounded-2xl px-5 py-3.5 text-base focus:outline-none focus:border-[var(--gold)]"
                      />
                    </div>

{!noAttend && (                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-attend-label">هل ستحضر؟</EditableText>
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        {["نعم", "لا"].map((opt) => {
                          const isActive = attendance === opt
                          return (
                            <EditableButton
                              key={opt}
                              id={isActive ? "bg-rsvp-option-selected" : "bg-rsvp-option-unselected"}
                              type="button"
                              onClick={() => setAttendance(opt)}
                              className={`relative py-3 rounded-xl text-base font-bold transition active:scale-95 active:brightness-90 ${
                                isActive
                                  ? "text-white shadow-md"
                                  : "border border-[var(--gold)]/30 text-[#3D312A] font-medium"
                              }`}
                              style={{
                                backgroundColor: isActive ? "var(--gold)" : "#FAF7F2",
                                // بعض الدعوات لوّن خيار "محدد" و"غير محدد" بنفس اللون تقريباً
                                // من التصميم المباشر (حتى أبيض=أبيض بالاثنين) — فالتعبئة
                                // اللونية وحدها ما تكفي تبين التحديد. الحلقة هذي مستقلة عن
                                // bgColor/color اللي يتحكم فيهم التصميم المباشر، فتضل واضحة
                                // دايماً مهما كان لون الخيارين.
                                boxShadow: isActive
                                  ? `0 0 0 2px #fff, 0 0 0 5px ${inv.textStyles?.["bg-rsvp-option-selected"]?.borderColor || "var(--gold)"}`
                                  : undefined,
                              }}
                            >
                              <EditableText id={`rsvp-option-${opt}`}>
                                {opt}
                              </EditableText>
                            </EditableButton>
                          )
                        })}
                      </div>
                    </div> )}

                    {!noAttend && (editable || !noCompanions) && (
                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-companions-label">
                          عدد المرافقين (عدا حضورك - 0 إن كنت وحدك)
                        </EditableText>
                      </label>
                      <EditableBackground
                        id="bg-rsvp-companions-box"
                        className="flex items-center justify-center gap-6 border border-[var(--gold)]/30 rounded-2xl py-3"
                        style={{ backgroundColor: "#FAF7F2" }}
                      >
                        <EditableButton
                          id="bg-rsvp-counter-btn"
                          type="button"
                          onClick={() =>
                            setCompanions(Math.max(0, companions - 1))
                          }
                          className="w-10 h-10 rounded-full border border-[var(--gold)]/30 flex items-center justify-center text-xl font-bold shadow-sm"
                          style={{ backgroundColor: "#ffffff" }}
                        >
                          -
                        </EditableButton>
                        <span className="text-xl font-bold text-[#4A3B2C]">
                          {companions}
                        </span>
                        <EditableButton
                          id="bg-rsvp-counter-btn"
                          type="button"
                          onClick={() => setCompanions(Math.min(maxCompanions, companions + 1))}
                          className="w-10 h-10 rounded-full border border-[var(--gold)]/30 flex items-center justify-center text-xl font-bold shadow-sm"
                          style={{ backgroundColor: "#ffffff" }}
                        >
                          +
                        </EditableButton>
                      </EditableBackground>
                    </div>
                    )}

{!noNote && (                    <div>
                      <label className="block text-sm text-[#8C7A6B] mb-2 font-medium">
                        <EditableText id="rsvp-note-label">
                          كلمة للعروسين 💌
                        </EditableText>
                      </label>
                      <textarea
                        rows={3}
                        maxLength={80}
                        value={guestNote}
                        onChange={(e) => setGuestNote(e.target.value)}
                        placeholder={(inv.textStyles as any)?.["rsvp-note-ph"]?.text || "اكتب تهنئتك للعروسين..."}
                        className="w-full bg-[#FAF7F2] border border-[var(--gold)]/30 rounded-2xl px-5 py-3.5 text-base focus:outline-none focus:border-[var(--gold)] resize-none"
                      />
                    </div> )}

                    <EditableButton
                      id="bg-rsvp-submit"
                      type="submit"
                      disabled={isSubmitting}
                      className={`relative w-full py-4 hover:bg-[#9E7024] text-white font-bold rounded-2xl text-base transition active:scale-95 active:brightness-75 shadow-md flex items-center justify-center gap-2 overflow-hidden ${
                        isSubmitting ? "cursor-wait" : ""
                      }`}
                      style={{ backgroundColor: "var(--gold)" }}
                    >
                      {isSubmitting && (
                        // تعتيم ثابت فوق الزر (مش opacity على الزر كله) حتى يبان واضح
                        // مهما كان لون الزر فاتح أو غامق.
                        <span className="absolute inset-0 bg-black/25 pointer-events-none" />
                      )}
                      {isSubmitting && (
                        // mix-blend-difference يخلي لون الدائرة ينعكس تلقائياً حسب لون
                        // الخلفية تحتها، فتضل واضحة مهما كان لون الزر.
                        <span
                          className="relative inline-block w-5 h-5 border-[3px] border-white/40 border-t-white rounded-full animate-spin"
                          style={{ mixBlendMode: "difference" }}
                        />
                      )}
                      <EditableText id="rsvp-submit-button">{noAttend ? "إرسال الرسالة" : "إرسال التأكيد"}</EditableText>
                    </EditableButton>
                  </form>
                )}
              </EditableBackground>
              </Reveal>
            </EditableBackground>
</DuplicableSection>
{isWishesOn(inv) && (<DuplicableSection sectionKey="wishes"><WishesSection inv={inv} /></DuplicableSection>)}
          </div>
        </div>
      </div>

      {/* طبقة الضغط لفتح الدعوة — بدون بطاقة أو زر ظاهر.
          ملاحظة: ما نشيلها فوراً لمن isOpen تصير true، لأن هذا يقطع
          حركة التلاشي البصرية. بدل هيك نخليها opacity-0 لحد ما تخلص
          الحركة (١٠٠٠ملي ثانية) ثم doorRemoved يشيلها كلياً. */}
      {doorCardVisible && inv.doorStyle === "card" && (
        <div
          onClick={handleDoorTap}
          className={`fixed inset-0 z-50 bg-white flex flex-col items-center justify-end pb-14 sm:pb-20 transition-opacity duration-[1400ms] ${
            editable ? "cursor-default opacity-100" : `cursor-pointer ${isOpen ? "opacity-0 pointer-events-none" : "opacity-100"}`
          }`}
          style={{ height: "100dvh" }}
        >
          <video
            key={inv.introVideo || "default-intro-video"}
            ref={videoRef}
            src={inv.introVideo || "/videos/intro.mp4"}
            muted
            playsInline
            preload="none"
            onPlaying={() => setIntroVideoPlaying(true)}
            onEnded={completeOpening}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
          <DoorStartBackground inv={inv} hidden={introVideoPlaying || hideStartUi} />

          {/* دوائر الدق — توّلد بمكان الضغطة بالضبط وتكبر وتختفي */}
          {knockRipples.map((r) => (
            <KnockRipple key={r.id} x={r.x} y={r.y} />
          ))}

          {/* المربع الصغير أسفل الشاشة — خلفية Blur بدل السواد، وحد مزدوج (خارجي وداخلي رفيع).
              يختفي (fade) أول ما تكتمل الدقة الثالثة، قبل ما يبدأ فيديو الفتح. */}
          {!hideStartUi && (
<EditableText id="door-card-box" as="div"
            className={`relative z-10 flex flex-col items-center text-center px-6 py-6 w-[240px] sm:w-[280px] rounded-2xl border border-[var(--gold)]/40 shadow-2xl transition-opacity duration-500 ${
              boxHidden ? "opacity-0" : "opacity-100"
            }`}
            style={{ display: "flex", justifyContent: "center", borderRadius: 16, backgroundColor: "rgba(255, 255, 255, 0.06)", backdropFilter: "blur(18px)", WebkitBackdropFilter: "blur(18px)" }}
          >
            {/* الحد الداخلي الرفيع */}
            <div className="pointer-events-none absolute inset-[6px] border border-[var(--gold)]/30" style={{ borderRadius: "max(calc(var(--box-r, 18px) - 6px), 0px)" }} />

            <p className="text-[11px] tracking-[0.3em] text-[#E8DCC4] mb-3 custom-font-amiri">
              <EditableText id="door-card-title">دعوة زفاف</EditableText>
            </p>
            <p className="text-2xl font-bold text-[#F1D989] custom-font-ruqaa drop-shadow-lg" style={{ marginBottom: 0 }}>
              <EditableText id="door-card-tap-hint">اضغط لفتح الباب</EditableText>
            </p>
          </EditableText>
)}

          {/* تعليمة الدقّات الثلاث + النقاط — عنصر مستقل تحت المربع، بمنتصف الشاشة أفقياً.
              نفس فكرة الاختفاء قبل الفيديو. */}
          {!hideStartUi && (
<EditableText id="door-knock-group" as="div"
            className={`relative z-10 flex flex-col items-center text-center mt-4 transition-opacity duration-500 ${
              boxHidden ? "opacity-0" : "opacity-100"
            }`}
          >
            <p className="text-sm font-bold text-[#F1D989] custom-font-amiri drop-shadow-lg mb-2">
              <EditableText id="door-knock-hint">دُقّوا على الباب ثلاث دقّات ليُفتح</EditableText>
            </p>
            <div className="flex items-center justify-center gap-2.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="rounded-full transition-colors duration-300"
                  style={{
                    width: 9,
                    height: 9,
                    border: "1.5px solid #F1D989",
                    backgroundColor: i < knockCount ? "#F1D989" : "transparent",
                  }}
                />
              ))}
            </div>
          </EditableText>
)}
        </div>
      )}

      {!doorRemoved && inv.doorStyle !== "card" && (
        <div
          onClick={handleDoorTap}
          className={`fixed inset-0 z-50 flex items-center justify-center cursor-pointer transition-opacity duration-[1400ms] bg-white ${
            isOpen ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
          style={{ height: "100dvh" }}
        >
          <video
            key={inv.introVideo || "default-intro-video"}
            ref={videoRef}
            src={inv.introVideo || "/videos/intro.mp4"}
            muted
            playsInline
            preload="none"
            onPlaying={() => setIntroVideoPlaying(true)}
            onEnded={completeOpening}
            className="absolute inset-0 w-full h-full object-cover opacity-100 pointer-events-none"
          />
          <DoorStartBackground inv={inv} hidden={introVideoPlaying || hideStartUi} />
          {!hideStartUi && (
<p className="absolute bottom-10 left-1/2 -translate-x-1/2 z-10 text-[var(--gold)] text-sm md:text-base tracking-widest custom-font-amiri animate-pulse">
            <EditableText id="door-tap-hint">اضغط لفتح الدعوة</EditableText>
          </p>
)}
        </div>
      )}
    </div>
    </GoldAccentScope>
    </DeselectSurface>
</VideoGateContext.Provider>
    {editable && <EditPanel />}
    {editable && (
      <BackgroundsMenu
        sections={withSectionOrder(inv.textStyles, [
          { id: "bg-glass-splash", label: "🖼 صورة الشاشة الأولى (للفتح الزجاجي — اللي تنشق نصين)" },
          { id: "bg-invitation-gold", label: "🟡 اللون الذهبي العام (كل الدعوة)" },
          { id: "bg-hero-glow", label: "نسبة توهج الضوء الذهبي بالقسم الأول" },
          { id: "bg-open-flash", label: "✨ لمعة فتح الدعوة (لون / إيقاف)" },
          { id: "bg-knock-ripple", label: "⭕ دائرة الدق قبل دخول الدعوة (لون / إيقاف)" },
          { id: "bg-schedule-title-flowers", label: "الوردتان بجانب عنوان برنامج الحفل" },
          { id: "bg-hero-section", label: "القسم الأول (الغلاف) — الحجم والخلفية" },
          { id: "bg-verse-section", label: "خلفية قسم الآية وبطاقة الدعوة" },
          { id: "bg-countdown-section", label: "خلفية قسم العداد التنازلي (باقي على فرحنا)" },
          { id: "bg-countdown-box", label: "🟦 مربعات العداد (أيام/ساعات/دقائق/ثواني) — لون الخلفية" },
          ...(isAddCalendarOn(inv) ? [{ id: "bg-savedate-section", label: "خلفية قسم احفظ الموعد" }, { id: "bg-savedate-card", label: "بطاقة احفظ الموعد" }, { id: "bg-savedate-head", label: "ترويسة البطاقة (الشهر)" }, { id: "bg-savedate-ring", label: "🔗 الأذنين فوق البطاقة (اللون)" }, { id: "bg-savedate-flowers", label: "🌸 ورود قسم احفظ الموعد (ألوان وحجم)" }] : []),
          { id: "bg-venue-section", label: "خلفية قسم برنامج الحفل" },
          { id: "bg-location-section", label: "خلفية قسم مكان الحفل" },
          { id: "schedule-bullet-icon", label: "لون نقاط برنامج الحفل" },
          { id: "schedule-flower-icon", label: "أيقونة ولون الوردة المتحركة" },
          { id: "bg-schedule-line", label: "لون الخط الرفيع بين نقاط البرنامج" },
          { id: "bg-map-button", label: "خلفية زر الموقع على الخريطة" },
          { id: "bg-rsvp-section", label: "خلفية قسم تأكيد الحضور (كاملة)" },
          { id: "bg-rsvp-card", label: "خلفية بطاقة تأكيد الحضور" },
          { id: "bg-rsvp-companions-box", label: "خلفية صندوق عدد المرافقين" },
          { id: "bg-rsvp-counter-btn", label: "خلفية زري + / -" },
          { id: "bg-rsvp-option-selected", label: "خلفية وإطار أزرار الحضور (المحددة)" },
          { id: "bg-rsvp-option-unselected", label: "خلفية أزرار الحضور (غير محددة)" },
          { id: "bg-rsvp-submit", label: "خلفية زر إرسال التأكيد" },
          { id: "bg-qr-card", label: "بطاقة الباركود (إطار + نصوص)" },
          { id: "bg-wishes-section", label: "خلفية قسم تهاني وتبريكات" },
          { id: "bg-wish-card", label: "بطاقات التهاني (خلفية + إطار + لون النص)" },
        ], ["bg-verse-section", "bg-countdown-section", "bg-savedate-section", "bg-venue-section", "bg-location-section", "bg-rsvp-section", "bg-wishes-section"])}
      />
    )}
    {editable && (
      // بوضع التصميم المباشر الباب يشتغل عادي زي عند الزوّار (اضغطي عليه
      // ثلاث ضغطات بنفسك لتفتحينه)، وهذا الزر يرجّعك لشاشة الباب المغلقة
      // (بعداد الدقّات صفر) من جديد بأي لحظة، حتى تقدرين تعدّلين نصوصها
      // أو تعيدين تجربة الفتح كم مرة ما تحتاجين بدون تسكير لوحة التصميم.
      <button
        onClick={() => {
          setIsPlaying(false)
          if (timeoutRef.current) clearTimeout(timeoutRef.current)
          if (videoRef.current) {
            videoRef.current.pause()
            videoRef.current.currentTime = 0
          }
          setShowFlash(false)
          setIsOpen(false)
          setDoorRemoved(false)
          setKnockCount(0)
          setBoxHidden(false)
          setKnockRipples([])
        }}
        style={{
          position: "fixed",
          bottom: 70,
          insetInlineStart: 16,
          zIndex: 530,
          padding: "9px 16px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,.2)",
          background: "rgba(0,0,0,.65)",
          color: "#fff",
          fontSize: 12,
          fontWeight: 700,
          fontFamily: "system-ui, sans-serif",
          cursor: "pointer",
          boxShadow: "0 6px 18px rgba(0,0,0,.35)",
        }}
      >
        🔄 ابدأ من شاشة الباب
      </button>
    )}
    {editable && isPlaying && (
      // زر تخطي فيديو الفتح وقت التصميم بس — يقفل الفيديو فوراً وينهي
      // حركة الفتح زي ما لو خلصت لحالها، حتى ما تنتظرين مدتها كل مرة
      // تجربين تصميم خطوة المحتوى النهائي وأنتِ بنص خطوة الفتح.
      <button
        onClick={() => {
          videoRef.current?.pause()
          completeOpening()
        }}
        style={{
          position: "fixed",
          bottom: 114,
          insetInlineStart: 16,
          zIndex: 530,
          padding: "9px 16px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,.2)",
          background: "rgba(184,134,47,.85)",
          color: "#fff",
          fontSize: 12,
          fontWeight: 700,
          fontFamily: "system-ui, sans-serif",
          cursor: "pointer",
          boxShadow: "0 6px 18px rgba(0,0,0,.35)",
        }}
      >
        ⏭️ تخطي فيديو الفتح
      </button>
    )}
    </EditModeProvider>
  )
}

// طبقة فتح "الباب" تنركّب فوق أي قالب ثاني: نعرض قالب الباب المطلوب كامل بصمت،
// ولما ينفتح الباب تتلاشى الطبقة كلها وتكشف القالب الحقيقي تحتها.
function DoorOpeningOverlay({ inv, n, customFonts }: { inv: Invitation; n: 1 | 2 | 3; customFonts?: CustomFont[] }) {
  const [fade, setFade] = useState(false)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!fade) return
    const t = setTimeout(() => setGone(true), 1600)
    return () => clearTimeout(t)
  }, [fade])
  if (gone) return null
  const common = { inv: { ...inv, templateType: n === 1 ? ("wisal" as const) : n === 2 ? ("wisal2" as const) : ("wisal3" as const) }, silent: true, onDoorOpened: () => setFade(true), customFonts }
  return (
    <div
      className="absolute inset-0 z-[60] flex flex-col"
      style={{ opacity: fade ? 0 : 1, transition: "opacity 1400ms ease", pointerEvents: fade ? "none" : "auto" }}
    >
      {n === 1 ? <WisalTemplateView {...common} /> : n === 2 ? <WisalTemplateTwoView {...common} /> : <WisalTemplateThreeView {...common} />}
    </div>
  )
}

export default function InvitationFullView({
  inv,
  onClose,
  editable = false,
  onStylesChange,
  customFonts = [],
  skipIntro = false,
}: {
  inv: Invitation
  onClose: () => void
  editable?: boolean
  onStylesChange?: (styles: Record<string, TextStyle>) => void
  // خطوط مخصصة (من SiteSettings.customFonts) — تمرّ لكل القوالب حتى
  // تظهر بقائمة اختيار الخط بوضع "تعديل التصميم مباشر".
  customFonts?: CustomFont[]
  // معاينة بدون مقطع فيديو/حركة فتح الباب — تفتح الدعوة مباشرة على
  // محتواها النهائي بدون ما تحتاجين تضغطين الباب أو تنتظرين الفيديو.
  // تُستخدم من رابط المعاينة بلوحة التحكم (?preview=ID&skipIntro=1).
  skipIntro?: boolean
}) {
  useEffect(() => {
    window.scrollTo(0, 0)
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = ""
    }
  }, [])

  const debugInfo =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("debug") === "1"
  const tail = (u?: string) => (u ? "…" + u.slice(-28) : "—")
  const ts = inv.textStyles || {}
  // طريقة الفتح مستقلة عن القالب: لو المختارة غير فتح القالب الأصلي ننركّبها
  // كطبقة فوقه والقالب يبدأ مفتوح. ما ينطبق بالتصميم المباشر ولا بالمعاينة السريعة.
  const openStyle = effectiveOpenStyle(inv)
  const petals = petalsConfig(inv)
  useEffect(() => () => { setOpenPhase("body", null); setOpenPhase("overlay", null) }, [])
  // مرحلة الدعوة: شاشة البداية / فيديو الفتح / القسم الأول / باقي الدعوة
  const openPhase = useOpenPhase()
  const [scrollStage, setScrollStage] = useState<"hero" | "rest">("hero")
  const stage = openPhase === "open" ? scrollStage : openPhase
  // بدون "باقي الدعوة": الفراشات تلتزم بحدود القسم الأول وتتحرك مع السكرول وتطلع معه
  const petalsFollow = petals.stages.includes("hero") && !petals.stages.includes("rest")
  const petalsVisible = petalsFollow && openPhase === "open" ? true : petals.stages.includes(stage as any)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = rootRef.current
    if (!el || !petals.on) return
    const onScroll = (e: Event) => {
      const t = e.target as HTMLElement
      if (!t || t === (document as any) || !t.clientHeight || t.clientHeight < el.clientHeight * 0.6) return
      setScrollStage(t.scrollTop < t.clientHeight * 0.75 ? "hero" : "rest")
    }
    el.addEventListener("scroll", onScroll, true)
    return () => el.removeEventListener("scroll", onScroll, true)
  }, [petals.on])
  const overlayOpen = !editable && !skipIntro && openStyle !== nativeOpenStyle(inv.templateType)
  const innerSkip = skipIntro || overlayOpen

  return (
    <div ref={rootRef} className="fixed inset-0 z-50 flex flex-col w-full h-full bg-[#0D0706]">
      {petals.on && <PetalsOverlay key={petals.src} src={petals.src} color={petals.color} speed={petals.speed} fade={petals.fade} delay={petals.delay} opacity={petals.opacity} follow={petalsFollow} visible={petalsVisible} />}
      {overlayOpen && openStyle === "glass" && <GlassOpeningOverlay inv={inv} />}
      {overlayOpen && (openStyle === "door1" || openStyle === "door2" || openStyle === "door3") && (
        <DoorOpeningOverlay inv={inv} n={openStyle === "door1" ? 1 : openStyle === "door2" ? 2 : 3} customFonts={customFonts} />
      )}
      {debugInfo && (
        <div
          style={{
            position: "fixed",
            bottom: 4,
            left: 4,
            right: 4,
            zIndex: 9999,
            background: "rgba(0,0,0,.8)",
            color: "#0f0",
            font: "10px/1.35 monospace",
            padding: "4px 6px",
            direction: "ltr",
            textAlign: "left",
            pointerEvents: "none",
            whiteSpace: "pre-wrap",
            wordBreak: "break-all",
          }}
        >
          {`tpl=${inv.templateType} startRemoved=${!!ts["start-screen-removed"]?.hidden} introRemoved=${!!ts["intro-removed"]?.hidden} skipIntroVideo=${!!inv.skipIntroVideo} doorStyle=${inv.doorStyle}
introVideo=${tail(inv.introVideo)}
introPoster=${tail(inv.introPoster)}
doorScreenBg img=${tail(ts["door-screen-bg"]?.imageUrl)} vid=${tail(ts["door-screen-bg"]?.videoUrl)}
heroBg=${tail(inv.heroBg)} doorBgVideo=${tail(inv.doorBgVideo)}`}
        </div>
      )}
      {!editable && (inv.textStyles as any)?.["auto-scroll"]?.hidden && (
        <AutoScrollButton speed={Number((inv.textStyles as any)["auto-scroll"].speedPx) || 40} />
      )}
      {inv.templateType === "wisal" ? (
        <WisalTemplateView
          inv={inv}
          editable={editable}
          onStylesChange={onStylesChange}
          customFonts={customFonts}
          skipIntro={innerSkip}
        />
      ) : inv.templateType === "wisal2" ? (
        <WisalTemplateTwoView
          inv={inv}
          editable={editable}
          onStylesChange={onStylesChange}
          customFonts={customFonts}
          skipIntro={innerSkip}
        />
      ) : inv.templateType === "wisal3" ? (
        <WisalTemplateThreeView
          inv={inv}
          editable={editable}
          onStylesChange={onStylesChange}
          customFonts={customFonts}
          skipIntro={innerSkip}
        />
      ) : (inv.templateType === "wisal4" || inv.templateType === "wisal5" || inv.templateType === "wisal6") ? (
        <GlassTemplateView variant={inv.templateType === "wisal6" ? "v6" : undefined} scrollBg={inv.templateType === "wisal5"} inv={inv} editable={editable} onStylesChange={onStylesChange} customFonts={customFonts} skipIntro={innerSkip} />
      ) : (
        <EditModeProvider
          editable={editable}
          initialStyles={inv.textStyles || {}}
          onStylesChange={onStylesChange}
          onUploadImage={uploadDesignImage}
          customFonts={customFonts}
        >
        <DeselectSurface>
        <div
          className="flex-1 w-full h-full overflow-y-auto p-12 text-center"
          style={{
            background: `linear-gradient(180deg, ${inv.gradient[0]}, ${inv.gradient[1]})`,
            color: inv.accentColor,
            WebkitOverflowScrolling: "touch",
            overscrollBehaviorY: "contain",
            touchAction: "pan-y",
          }}
        >
          <Reveal write>
            <EditableText
              id="title"
              as="h1"
              className="text-4xl font-bold mb-4"
              style={{ fontFamily: "Amiri, serif" }}
            >
              {inv.title}
            </EditableText>
            <EditableText id="subtitle" as="p" className="text-xl">
              {inv.subtitle}
            </EditableText>
          </Reveal>
        </div>
        </DeselectSurface>
        {editable && <EditPanel />}
        {editable && (
          <BackgroundsMenu
            sections={[{ id: "bg-glass-splash", label: "🖼 صورة الشاشة الأولى (للفتح الزجاجي — اللي تنشق نصين)" }]}
          />
        )}
        </EditModeProvider>
      )}
    </div>
  )
}
