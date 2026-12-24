/**
 * ============================================================================
 * Live Editor — نظام تعديل مباشر شبيه بـ Figma/Canva
 * ============================================================================
 * نسخة "فريش" مجرّدة بالكامل من أي إعدادات أو بيانات أو Cache خاصة بأي
 * مشروع. ما فيها أي اعتماد على Supabase أو أي Backend محدد — كل حفظ/رفع
 * صورة يمر عبر Callbacks تمررها أنت من مشروعك.
 *
 * الاستخدام الأساسي:
 *
 *   <EditModeProvider editable={isEditing} initialStyles={{}} onSave={handleSave}>
 *     <EditableText id="title">عنوان قابل للتعديل</EditableText>
 *     <EditableImage id="hero-img" src="/img.jpg" alt="" />
 *     <EditPanel />
 *   </EditModeProvider>
 *
 * كل التعديلات (نص/لون/حجم/موضع/خط...) تتجمع بكائن واحد:
 *   Record<elementId, TextStyle>
 * وتوصلك جاهزة بدالة onSave اللي تمررها — احفظها وين ما تحب (DB, API...).
 * ما فيه أي تخزين محلي (localStorage/cache) داخل المكتبة نفسها.
 * ============================================================================
 */

import { qrCardConfig, QR_FIELDS } from "./rsvpQr"
import { ARROW_SHAPES, ArrowShapeSvg } from "./arrowShapes"
import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from "react"

// ---------------------------------------------------------------------------
// النموذج الأساسي للبيانات
// ---------------------------------------------------------------------------

export interface TextStyle {
  size?: number // px
  x?: number // % من عرض الشاشة (إزاحة أفقية)
  y?: number // % من عرض الشاشة (إزاحة رأسية)
  rotation?: number // درجات 0-360
  font?: string
  fontUrl?: string // رابط ملف خط مرفوع (اختياري)
  color?: string
  bgColor?: string
  // لون الخط الفاصل العلوي لأقسام الخلفية (EditableBackground) اللي
  // بالأصل يرسم خط رفيع ذهبي فوقها (border-t). لو محدد، يحل محل اللون
  // الافتراضي. يُتجاهل تماماً لو hideBorder مفعّل.
  borderColor?: string
  // يخفي الخط الفاصل العلوي نهائياً (بدون ما يأثر على أي حدود ثانية).
  hideBorder?: boolean
  hidden?: boolean
  // حذف نهائي للنص (زر "حذف النص نهائياً"): ما يظهر ولا بالمحرر ولا للزوار (بدون ظل 35%)
  deleted?: boolean
  // إطفاء محتويات القسم فقط (EditableBackground): كل ما داخل القسم من نصوص
  // وصور وبطاقات يختفي، وتبقى خلفية القسم (لون/صورة/فيديو) وحجمه فاضيين.
  hideContents?: boolean
  clearContents?: boolean // مع hideContents: للزوار ما نرندر المحتوى أبداً فيصغر القسم
  // --- أحجام الأقسام (EditableBackground) ---
  // أدنى ارتفاع للقسم كنسبة % من ارتفاع الشاشة (vh). غير محدد = تلقائي.
  sectionHeight?: number
  videoLoop?: boolean // false = الفيديو يتوقف عند نهايته (الافتراضي: يكرر)
  // المسافة الداخلية العلوية والسفلية للقسم بالبكسل. غير محدد = الافتراضي.
  sectionPadding?: number
  // تكبير/تصغير القسم كامل بمحتواه (%). غير محدد = 100.
  sectionScale?: number
  // القسم ياخذ حجم/نسبة صورة الخلفية نفسها (بدون قص). fitMaxWidth = أقصى عرض بالبكسل للشاشات الكبيرة.
  fitImage?: boolean
  fitMaxWidth?: number
  text?: string // نص مخصص يحل محل النص الأصلي
  imageUrl?: string // للصور المضافة يدويًا فقط
  videoUrl?: string // فيديو خلفية قسم (بدل صورة) — لعناصر EditableBackground فقط
  // لو العنصر ده "نسخة مكرّرة" من عنصر ثاني (زر "تكرار العنصر")، هذا
  // الحقل يحمل معرّف العنصر الأصلي اللي انسخت منه. العنصر الأصلي (id)
  // نفسه هو اللي يتكفّل يعرض كل نسخه المكرّرة جنبه (شوف EditableText).
  duplicateOf?: string
  // مدة انتقال/تلاشي (بالميلي ثانية) — تُستخدم بعناصر "انتقال" خاصة
  // (مو نص عادي) زي عنصر تلاشي فتح الدعوة. شوف TransitionsMenu.
  duration?: number
  // عدد نسخ القسم المكرّرة (شوف DuplicableSection). يُخزَّن بعنصر خاص باسم section-copies-<قسم>
  copies?: number
  // أقصى عدد (مثلاً أقصى عدد مرافقين بنموذج تأكيد الحضور)
  max?: number
  // نوع منحنى الحركة (سرعة الانتقال) — CSS transition-timing-function.
  easing?: "linear" | "ease" | "ease-in" | "ease-out" | "ease-in-out"
  // نمط ظهور النص عند وصول الزائر له بالتمرير (شوف TEXT_REVEAL_OPTIONS).
  // غير محدد = يتبع النمط العام (text-reveal-all) أو الافتراضي الحالي.
  reveal?: TextRevealStyle
  // ضبابية خلفية العنصر (backdrop-filter: blur) بالبكسل — للمربعات الزجاجية
  // مثل مربع "اطرق لفتح الباب". غير محدد = القيمة الافتراضية للعنصر.
  blur?: number
  // حجم وحدود "البوكس" (px): العرض/الارتفاع، انحناء الزوايا، سماكة ولون الحد.
  // غير محدد = القيمة الافتراضية للعنصر.
  boxWidth?: number
  boxHeight?: number
  radius?: number
  borderWidth?: number
  // سرعة الظهور: 0.5 (أبطأ) … 2 (أسرع). الافتراضي 1.
  revealSpeed?: number
}

// بوابة بدء أنميشن ظهور النصوص: نصوص الواجهة الأولى (الأسماء، العناوين...)
// تكون موجودة خلف الباب/الفيديو من لحظة التحميل، فلازم ما نبدأ حركتها إلا بعد
// ما يختفي الباب، وإلا تخلص الحركة وهي مخفية والزائر ما يشوفها.
// الافتراضي true (بدون بوابة)، ومكوّن DoorTextReveal يمرّر doorRemoved.
export const TextRevealGateContext = createContext<boolean>(true)

export type TextRevealStyle =
  | "none"
  | "rise"
  | "blur"
  | "rise-blur"
  | "fade"
  | "write"
  | "type"

export const TEXT_REVEAL_OPTIONS: { id: TextRevealStyle; label: string }[] = [
  { id: "rise", label: "⬆️ صعود سلس" },
  { id: "blur", label: "🌫 ضبابية تنجلي" },
  { id: "rise-blur", label: "✨ صعود + ضبابية" },
  { id: "fade", label: "🌙 تلاشي ناعم" },
  { id: "write", label: "✍️ كتابة سلسة" },
  { id: "type", label: "⌨️ كتابة فورية ناعمة" },
  { id: "none", label: "🚫 بدون حركة" },
]

// عناصر القالب الزجاجي (wisal4) اللي لها لوحة تحكم كاملة (موضع، حجم، Blur، حد...)
export const GLASS_IDS = ["bg-glass-splash", "bg-glass-logo", "bg-glass-card-hero", "bg-glass-card-count", "bg-glass-card-date", "bg-glass-card-program", "bg-glass-card-details", "bg-glass-dock"]

function boxStyleFrom(st: TextStyle): React.CSSProperties {
  const o: any = {}
  if (st.boxWidth !== undefined) {
    o.width = st.boxWidth
    o.maxWidth = "none"
  }
  if (st.boxHeight !== undefined) o.height = st.boxHeight
  if (st.radius !== undefined) {
    o.borderRadius = st.radius
    o["--box-r"] = `${st.radius}px`
  }
  if (st.borderWidth !== undefined || st.borderColor) {
    o.borderStyle = "solid"
    if (st.borderWidth !== undefined) o.borderWidth = st.borderWidth
    if (st.borderColor) o.borderColor = st.borderColor
  }
  return o
}

// يشغّل أنميشن ظهور النص على عنصر DOM (Web Animations API) — نستخدم خصائص
// ما تتعارض مع تحريك/تدوير العنصر بالتصميم (translate المستقلة، opacity،
// filter، mask، clip-path). يرجّع الأنميشن حتى نقدر نلغيه.
export function playTextReveal(
  el: HTMLElement,
  style: TextRevealStyle,
  speed = 1,
  delay = 0,
): Animation | null {
  if (style === "none" || typeof el.animate !== "function") return null
  const sp = Math.min(2, Math.max(0.5, speed || 1))
  const len = Math.max(1, (el.textContent || "").trim().length)
  const soft = "cubic-bezier(.22,.7,.25,1)"
  const opt = (duration: number, easing = soft): KeyframeAnimationOptions => ({
    duration: duration / sp,
    delay,
    easing,
    fill: "both",
  })
  let anim: Animation
  switch (style) {
    case "rise":
      anim = el.animate(
        [
          { opacity: 0, translate: "0 22px" },
          { opacity: 1, translate: "0 0" },
        ],
        opt(1100),
      )
      break
    case "blur":
      anim = el.animate(
        [
          { opacity: 0, filter: "blur(10px)" },
          { opacity: 1, filter: "blur(0px)" },
        ],
        opt(1300),
      )
      break
    case "rise-blur":
      anim = el.animate(
        [
          { opacity: 0, filter: "blur(10px)", translate: "0 20px" },
          { opacity: 1, filter: "blur(0px)", translate: "0 0" },
        ],
        opt(1300),
      )
      break
    case "fade":
      anim = el.animate([{ opacity: 0 }, { opacity: 1 }], opt(1400, "ease-out"))
      break
    case "write": {
      // مسح ناعم بحافة متدرجة من اليمين لليسار (كأن الحبر ينتشر)
      const grad = "linear-gradient(to left, #000 0%, #000 35%, transparent 60%)"
      const e = el.style as any
      e.maskImage = e.webkitMaskImage = grad
      e.maskSize = e.webkitMaskSize = "300% 100%"
      e.maskRepeat = e.webkitMaskRepeat = "no-repeat"
      anim = el.animate(
        [
          { maskPosition: "0% 0%", webkitMaskPosition: "0% 0%" },
          { maskPosition: "100% 0%", webkitMaskPosition: "100% 0%" },
        ] as Keyframe[],
        opt(Math.min(3200, Math.max(1100, len * 80)), "cubic-bezier(.45,.1,.3,1)"),
      )
      const clean = () => {
        e.maskImage = e.webkitMaskImage = ""
        e.maskSize = e.webkitMaskSize = ""
        e.maskRepeat = e.webkitMaskRepeat = ""
      }
      anim.onfinish = clean
      anim.oncancel = clean
      return anim
    }
    case "type": {
      // كتابة ناعمة: مسح متواصل بحافة ناعمة (بدون خطوات steps ولا blur عشان
      // ما تتقطع بالجوالات) — كل ما كان النص أطول طالت المدة.
      const grad = "linear-gradient(to left, #000 0%, #000 78%, transparent 100%)"
      const e = el.style as any
      e.maskImage = e.webkitMaskImage = grad
      e.maskSize = e.webkitMaskSize = "250% 100%"
      e.maskRepeat = e.webkitMaskRepeat = "no-repeat"
      anim = el.animate(
        [
          { maskPosition: "0% 0%", webkitMaskPosition: "0% 0%" },
          { maskPosition: "100% 0%", webkitMaskPosition: "100% 0%" },
        ] as Keyframe[],
        opt(Math.min(2600, Math.max(900, len * 55)), "linear"),
      )
      const clean = () => {
        e.maskImage = e.webkitMaskImage = ""
        e.maskSize = e.webkitMaskSize = ""
        e.maskRepeat = e.webkitMaskRepeat = ""
      }
      anim.onfinish = clean
      anim.oncancel = clean
      return anim
    }
    default:
      return null
  }
  anim.onfinish = () => anim.cancel()
  return anim
}

export type SidebarTab = "text" | "background" | "properties" | "insert"

const MIN_PX = 8
const MAX_PX = 160
const MAX_OFFSET = 40 // % حد أقصى للإزاحة حتى لا يخرج العنصر عن الشاشة
export const MIN_ZOOM = 0.5
export const MAX_ZOOM = 1.5

// المرجع اللي نستخدمه لتحويل نسبة% <-> بكسل بناءً على عرض شاشة العميل فعليًا
function referenceWidth() {
  if (typeof window === "undefined") return 400
  return Math.min(window.innerWidth, 480)
}
function pxToPercent(px: number) {
  return (px / referenceWidth()) * 100
}
function percentToPx(percent: number) {
  return (percent / 100) * referenceWidth()
}

// ---------------------------------------------------------------------------
// خطوط وألوان جاهزة (استبدلها بما يناسب مشروعك الجديد بحرية تامة)
// ---------------------------------------------------------------------------

export const FONT_OPTIONS: { label: string; family: string }[] = [
  { label: "افتراضي", family: "inherit" },
  { label: "Sans", family: "system-ui, sans-serif" },
  { label: "Serif", family: "Georgia, serif" },
  { label: "Mono", family: "ui-monospace, monospace" },
]

export const COLOR_PRESETS: string[] = [
  // محايدة
  "#000000", "#111111", "#333333", "#666666", "#999999", "#CCCCCC", "#F5F5F5", "#FFFFFF",
  // كريمي وبيج
  "#FEFCF8", "#F5E9E4", "#EBDCC3", "#D8C3A5", "#A68A64", "#6F4E37", "#3E2723",
  // ذهبي
  "#F1D989", "#D4AF37", "#B8862F", "#8A6A1F",
  // وردي وأحمر
  "#FADADD", "#F4A6B7", "#E75480", "#C2185B", "#7A3546", "#B71C1C", "#800020",
  // بنفسجي
  "#E6DDF5", "#B39DDB", "#7E57C2", "#4A148C",
  // أزرق
  "#DCEBF7", "#90CAF9", "#2A6F97", "#1A3A5C", "#0B1F3A",
  // أخضر
  "#DDEFE0", "#9CCC9F", "#2F7A4F", "#1B4332", "#0F2A1D",
  // برتقالي
  "#FFE0B2", "#F5A25D", "#C75B12",
]

const injectedFonts = new Set<string>()
export function injectFontFace(family: string, url: string) {
  if (!family || !url || injectedFonts.has(family)) return
  injectedFonts.add(family)
  const styleEl = document.createElement("style")
  styleEl.textContent = `@font-face { font-family: '${family}'; src: url('${url}'); font-display: swap; }`
  document.head.appendChild(styleEl)
}

// خط مخصص واحد أضافه المشرف (اسم + رابط ملف الخط) — شكله هنا مطابق
// لـ CustomFont بـ types.ts لكن معرّف محلياً حتى LiveEditor يضل مستقل
// بالكامل عن باقي المشروع (شوف تعليق أعلى الملف).
export interface CustomFontOption {
  name: string
  url: string
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export interface EditModeValue {
  editable: boolean
  styles: Record<string, TextStyle>
  selectedId: string | null
  setSelectedId: (id: string | null) => void
  updateStyle: (id: string, patch: Partial<TextStyle>) => void
  resetStyle: (id: string) => void
  // ينشئ نسخة جديدة كاملة من عنصر موجود (نفس الستايل) بمعرّف جديد،
  // ويحددها تلقائياً حتى يقدر المستخدم يسحبها لمكانها فوراً.
  duplicateElement: (id: string) => void
  // تكرار قسم كامل: يزيد/ينقص عدد نسخه. onCopy: يعطي معرّفات عناصر الأصل لنسخ تصميمها
  // emptyCopy: النسخة الجديدة تجي بدون محتويات (نفس القياس والخلفية والموضع) وتقدرين تشغلين محتوياتها بعدين
  setSectionCopies: (key: string, count: number, sourceIds?: string[], emptyCopy?: boolean) => void
  // يضيف نص جديد حر بالمكان اللي تشوفينه بالدعوة (شوف AddedTexts)
  addText?: () => void
  // يضيف صورة (PNG وغيره) حرة فوق الدعوة بالمكان اللي تشوفينه (شوف AddedImages)
  addImage?: (url: string) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  activeTab: SidebarTab | null
  setActiveTab: (tab: SidebarTab | null) => void
  zoom: number
  setZoom: (z: number) => void
  // اختياري: تمرره لو تحتاج رفع صور حقيقية (بدل base64 المؤقت)
  onUploadImage?: (file: File) => Promise<string>
  // خطوط مخصصة إضافية (فوق FONT_OPTIONS الثابتة) — تظهر بقائمة اختيار
  // الخط بـ EditPanel. تُحقن كـ @font-face تلقائياً عند التوفر.
  customFonts: CustomFontOption[]
  // بالإطار المنفصل (iframe) عنصر النص موجود بالنافذة الثانية — اللوحة تطلب المعاينة عبرها
  previewReveal?: (id: string, reveal: string, speed: number) => void
}

export const EditModeContext = createContext<EditModeValue>({
  editable: false,
  styles: {},
  selectedId: null,
  setSelectedId: () => {},
  updateStyle: () => {},
  resetStyle: () => {},
  duplicateElement: () => {},
  setSectionCopies: () => {},
  undo: () => {},
  redo: () => {},
  canUndo: false,
  canRedo: false,
  activeTab: null,
  setActiveTab: () => {},
  zoom: 1,
  setZoom: () => {},
  customFonts: [],
})

// بادئة معرّفات العناصر داخل نسخ الأقسام المكرّرة (DuplicableSection):
// كل نسخة عندها بادئة خاصة، فكل نص/خلفية فيها يتخزن بمعرّف مستقل ولا يلمس الأصل.
export const IdPrefixContext = createContext<string>("")

// بوابة فيديوهات الأقسام: الزوّار ما يبدأ فيديو القسم عندهم إلا بعد ما
// ينفتح فيديو الفتح ويختفي الباب (القيمة الافتراضية true = يشتغل مباشرة).
export const VideoGateContext = createContext<boolean>(true)

// ---------------------------------------------------------------------------
// إطار التصميم المباشر: الدعوة تنعرض داخل iframe بعرض جوال حقيقي (?designframe=1)
// ولوحات التحكم (EditPanel/BackgroundsMenu) تنعرض بالنافذة الأم خارج الدعوة.
// FrameBridge يشتغل داخل الإطار: يرسل الحالة للنافذة الأم وينفذ أوامرها.
// ---------------------------------------------------------------------------
export const IN_DESIGN_FRAME =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("designframe") === "1"

function FrameBridge() {
  const ctx = useEditMode()
  const ref = useRef(ctx)
  ref.current = ctx

  // الافتراضي: العناصر المطفأة ما تاخذ مساحة (نفس المعاينة) — الزر فوق يظهرها
  useEffect(() => {
    document.documentElement.setAttribute("data-hide-ghosts", "")
  }, [])

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      const d = e.data
      if (!d) return
      if (d.type === "design-key") {
        window.dispatchEvent(
          new KeyboardEvent("keydown", { key: d.key, shiftKey: !!d.shiftKey, ctrlKey: !!d.ctrlKey, metaKey: !!d.metaKey, bubbles: true, cancelable: true }),
        )
        return
      }
      if (d.type !== "design-call") return
      const c = ref.current
      const a = d.args || []
      switch (d.fn) {
        case "setSelectedId": c.setSelectedId(a[0]); break
        case "updateStyle": c.updateStyle(a[0], a[1]); break
        case "resetStyle": c.resetStyle(a[0]); break
        case "duplicateElement": c.duplicateElement(a[0]); break
        case "setSectionCopies": c.setSectionCopies(a[0], a[1], a[2], a[3]); break
        case "addText": c.addText?.(); break
        case "addImage": c.addImage?.(a[0]); break
        case "undo": c.undo(); break
        case "redo": c.redo(); break
        case "setActiveTab": c.setActiveTab(a[0]); break
        case "setZoom": c.setZoom(a[0]); break
        case "setGhosts": document.documentElement.toggleAttribute("data-hide-ghosts", !a[0]); break
        case "previewReveal": {
          const el = document.querySelector<HTMLElement>(`[data-editable-id="${a[0]}"]`)
          if (el) playTextReveal(el, a[1], a[2])
          break
        }
      }
    }
    window.addEventListener("message", onMsg)
    return () => window.removeEventListener("message", onMsg)
  }, [])

  useEffect(() => {
    window.parent.postMessage(
      {
        type: "design-state",
        state: {
          styles: ctx.styles,
          selectedId: ctx.selectedId,
          activeTab: ctx.activeTab,
          zoom: ctx.zoom,
          canUndo: ctx.canUndo,
          canRedo: ctx.canRedo,
        },
      },
      window.location.origin,
    )
  }, [ctx.styles, ctx.selectedId, ctx.activeTab, ctx.zoom, ctx.canUndo, ctx.canRedo])

  return null
}

export function useEditMode() {
  return useContext(EditModeContext)
}

// ---------------------------------------------------------------------------
// Provider — القلب: يمسك الحالة، التراجع/الإعادة، والحفظ
// ---------------------------------------------------------------------------

export function EditModeProvider({
  editable,
  initialStyles = {},
  onStylesChange,
  onUploadImage,
  customFonts = [],
  children,
}: {
  editable: boolean
  initialStyles?: Record<string, TextStyle>
  // يُستدعى مع كل تغيير — مرره لدالة تحفظ بمشروعك (API/DB). لا تخزين داخلي.
  onStylesChange?: (styles: Record<string, TextStyle>) => void
  onUploadImage?: (file: File) => Promise<string>
  // خطوط مخصصة (اسم + رابط ملف) تضاف لقائمة اختيار الخط — مرّرها من
  // إعدادات مشروعك (مثلاً SiteSettings.customFonts) حتى تبقى محفوظة
  // ومتاحة بكل مكان يستخدم هذا الـ Provider.
  customFonts?: CustomFontOption[]
  children: ReactNode
}) {
  const [styles, setStyles] = useState<Record<string, TextStyle>>(initialStyles)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<SidebarTab | null>(null)
  const [zoom, setZoomState] = useState(1)
  // مرجع دايم التحديث لآخر عنصر محدد — نستخدمه بمستمع لوحة المفاتيح
  // (تحريك بالأسهم) حتى ما نحتاج نعيد تسجيل الـ listener كل مرة يتغيّر
  // فيها التحديد (وإلا تصير كل خطوة سهم "تتأخر" خطوة عن آخر تحديث).
  const selectedRef = useRef<string | null>(null)
  selectedRef.current = selectedId

  // تراجع/إعادة بسيط: مكدّس من اللقطات الكاملة لـ styles
  const undoStack = useRef<Record<string, TextStyle>[]>([])
  const redoStack = useRef<Record<string, TextStyle>[]>([])

  const pushHistory = (prev: Record<string, TextStyle>) => {
    undoStack.current.push(prev)
    if (undoStack.current.length > 50) undoStack.current.shift()
    redoStack.current = []
  }

  const updateStyle = (id: string, patch: Partial<TextStyle>) => {
    setStyles((prev) => {
      pushHistory(prev)
      const next = { ...prev, [id]: { ...prev[id], ...patch } }
      onStylesChange?.(next)
      return next
    })
  }

  const resetStyle = (id: string) => {
    setStyles((prev) => {
      pushHistory(prev)
      const next = { ...prev }
      delete next[id]
      onStylesChange?.(next)
      return next
    })
  }

  // تكرار عنصر: ننسخ كل خصائص التصميم الحالية للعنصر الأصلي (النص،
  // اللون، الخط، الحجم...) بمعرّف جديد فريد، ونربطه بالأصل عبر
  // duplicateOf حتى EditableText يعرف يعرض النسخة جنب عنصرها الأصلي.
  // ننزّل النسخة شوي (y +6%) حتى تبان كعنصر منفصل بدل ما تتراكب بالضبط
  // فوق الأصل، ونحددها فوراً حتى المستخدم يقدر يسحبها لمكانها.
  const duplicateElement = (id: string) => {
    const newId = `${id}__dup${Date.now()}`
    setStyles((prev) => {
      pushHistory(prev)
      const base = prev[id] || {}
      const next = {
        ...prev,
        [newId]: { ...base, duplicateOf: id, y: (base.y || 0) + 6 },
      }
      onStylesChange?.(next)
      return next
    })
    setSelectedId(newId)
  }

  const sectionPrefix = (key: string, i: number) => `sec-${key}-${i}--`
  const setSectionCopies = (key: string, count: number, sourceIds: string[] = [], emptyCopy = false) => {
    const n = Math.max(0, Math.min(5, Math.floor(count)))
    setStyles((prev) => {
      pushHistory(prev)
      const next = { ...prev }
      const old = prev[`section-copies-${key}`]?.copies || 0
      if (n > old) {
        // نسخة جديدة: ننسخ تصميم عناصر الأصل (ألوان/خطوط/نصوص) لمعرّفات النسخة
        for (let i = old + 1; i <= n; i++) {
          const pre = sectionPrefix(key, i)
          for (const sid of sourceIds) {
            if (prev[sid]) {
              const st = { ...prev[sid] }
              if (st.duplicateOf) st.duplicateOf = pre + st.duplicateOf
              next[pre + sid] = st
            }
          }
          // نسخة فاضية: نفس قياس القسم وخلفيته وموضعه، بدون أي محتويات (تنطفي، وترجعينها من "إطفاء محتويات القسم")
          if (emptyCopy) {
            const bgId = `bg-${key}-section`
            next[pre + bgId] = { ...(next[pre + bgId] || prev[bgId] || {}), hideContents: true }
          }
        }
      } else if (n < old) {
        // حذف نسخ: نمسح كل ستايلاتها حتى ما يبقى شي يتسرّب لو انضافت من جديد
        for (let i = n + 1; i <= old; i++) {
          const pre = sectionPrefix(key, i)
          for (const k of Object.keys(next)) if (k.startsWith(pre)) delete next[k]
        }
      }
      next[`section-copies-${key}`] = { ...(prev[`section-copies-${key}`] || {}), copies: n }
      onStylesChange?.(next)
      return next
    })
  }

  // إضافة نص جديد: يتثبت بالمكان اللي تشوفينه حالياً بالدعوة، وتسحبينه/تكبرينه/تلونينه مثل أي نص
  const addText = () => {
    const sc = document.querySelector<HTMLElement>(".royal-scroll, .glass-scroll")
    const top = Math.round((sc?.scrollTop || 0) + Math.min(240, (sc?.clientHeight || 600) * 0.35))
    const newId = `added-text-${Date.now().toString(36)}`
    setStyles((prev) => {
      pushHistory(prev)
      const cur = parseAddedTexts((prev[ADDED_TEXTS_KEY] as any)?.text)
      const next = {
        ...prev,
        [newId]: { text: "نص جديد", size: 28 },
        [ADDED_TEXTS_KEY]: { ...(prev[ADDED_TEXTS_KEY] || {}), text: JSON.stringify({ items: [...cur, { id: newId, top }] }) },
      }
      onStylesChange?.(next)
      return next
    })
    setSelectedId(newId)
  }

  // إضافة صورة حرة: تتثبت بالمكان اللي تشوفينه، وتسحبينها/تكبرينها/تدوّرينها مثل أي عنصر
  const addImage = (url: string) => {
    const sc = document.querySelector<HTMLElement>(".royal-scroll, .glass-scroll")
    const top = Math.round((sc?.scrollTop || 0) + Math.min(200, (sc?.clientHeight || 600) * 0.3))
    const newId = `added-img-${Date.now().toString(36)}`
    setStyles((prev) => {
      pushHistory(prev)
      const cur = parseAddedTexts((prev[ADDED_IMAGES_KEY] as any)?.text)
      const next = {
        ...prev,
        [newId]: { imageUrl: url, size: 160 },
        [ADDED_IMAGES_KEY]: { ...(prev[ADDED_IMAGES_KEY] || {}), text: JSON.stringify({ items: [...cur, { id: newId, top }] }) },
      }
      onStylesChange?.(next)
      return next
    })
    setSelectedId(newId)
  }

  const undo = () => {
    const prev = undoStack.current.pop()
    if (!prev) return
    setStyles((current) => {
      redoStack.current.push(current)
      onStylesChange?.(prev)
      return prev
    })
  }

  const redo = () => {
    const next = redoStack.current.pop()
    if (!next) return
    setStyles((current) => {
      undoStack.current.push(current)
      onStylesChange?.(next)
      return next
    })
  }

  const setZoom = (z: number) => setZoomState(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z)))

  // نحقن @font-face لكل خط مخصص فور توفره (لو الصفحة تحمّل خطوط قبل ما
  // أي عنصر يختارها فعلياً) حتى معاينة الخط بقائمة الاختيار نفسها تبان
  // بشكلها الصح فوراً، مو بس بعد ما ينحفظ باستايل عنصر.
  useEffect(() => {
    customFonts.forEach((f) => injectFontFace(f.name, f.url))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customFonts])

  // اختصارات لوحة المفاتيح: Ctrl/Cmd+Z للتراجع، Ctrl/Cmd+Shift+Z للإعادة
  useEffect(() => {
    if (!editable) return
    const handler = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (!mod || e.key.toLowerCase() !== "z") return
      e.preventDefault()
      if (e.shiftKey) redo()
      else undo()
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable])

  // تحريك بالأسهم: تحريك العنصر المحدد حبة حبة (خطوة صغيرة ثابتة) بدل
  // السحب الحر — أدق وأسهل للتحكم، خصوصاً لضبط موضع دقيق. Shift+سهم
  // يعطي خطوة أكبر للتحريك السريع. نتجاهل الضغط لو المستخدم يكتب داخل
  // حقل نص/textarea (مثلاً بنموذج RSVP الحقيقي بالمعاينة) حتى ما نخطف
  // أسهم لوحة المفاتيح من التمرير/التحرير داخل الحقل.
  useEffect(() => {
    if (!editable) return
    const ARROW_KEYS: Record<string, [number, number]> = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    }
    const STEP = 0.4 // % — خطوة صغيرة دقيقة
    const STEP_FAST = 2 // % — خطوة أكبر مع Shift
    const handler = (e: KeyboardEvent) => {
      const dir = ARROW_KEYS[e.key]
      if (!dir) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return
      // عناصر الخلفية (EditableBackground) ما تدعم تحريك أصلاً (بس لون/صورة)
      if (!selectedRef.current || selectedRef.current.replace(/^.*--/, "").startsWith("bg-")) return
      e.preventDefault()
      const step = e.shiftKey ? STEP_FAST : STEP
      setStyles((prev) => {
        pushHistory(prev)
        const id = selectedRef.current as string
        const cur = prev[id] || {}
        const nextX = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, (cur.x || 0) + dir[0] * step))
        const nextY = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, (cur.y || 0) + dir[1] * step))
        const next = { ...prev, [id]: { ...cur, x: nextX, y: nextY } }
        onStylesChange?.(next)
        return next
      })
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable])

  return (
    <EditModeContext.Provider
      value={{
        editable,
        styles,
        selectedId,
        setSelectedId,
        updateStyle,
        resetStyle,
        duplicateElement,
        setSectionCopies,
        addText,
        addImage,
        undo,
        redo,
        canUndo: undoStack.current.length > 0,
        canRedo: redoStack.current.length > 0,
        activeTab,
        setActiveTab,
        zoom,
        setZoom,
        onUploadImage,
        customFonts,
      }}
    >
      {children}
    </EditModeContext.Provider>
  )
}

// يلغي التحديد لو ضغط المستخدم على مساحة فاضية (خارج أي عنصر قابل للتعديل)
export function DeselectSurface({ children }: { children: ReactNode }) {
  const { setSelectedId } = useEditMode()
  return (
    <div style={{ width: "100%", height: "100%" }} onClick={() => setSelectedId(null)}>
      {children}
    </div>
  )
}

// ---------------------------------------------------------------------------
// EditableText — نص قابل للتحديد/السحب/التكبير/التدوير/التلوين
// ---------------------------------------------------------------------------

type DragMode = "resize" | "move" | "rotate"
interface DragState {
  mode: DragMode
  startX: number
  startY: number
  startSize: number
  startX0: number
  startY0: number
  centerX: number
  centerY: number
  startRotation: number
}

export function EditableText({
  id: rawId,
  as = "span",
  className,
  style,
  children,
}: {
  id: string
  as?: string
  className?: string
  style?: React.CSSProperties
  children: ReactNode
}) {
  const { editable, styles, selectedId, setSelectedId, updateStyle, zoom } = useEditMode()
  const id = useContext(IdPrefixContext) + rawId
  const ref = useRef<HTMLElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom

  const currentStyle = styles[id]
  useEffect(() => {
    if (currentStyle?.font && currentStyle?.fontUrl) {
      injectFontFace(currentStyle.font, currentStyle.fontUrl)
    }
  }, [currentStyle?.font, currentStyle?.fontUrl])

  const Tag = as as any
  const displayChildren = currentStyle?.text !== undefined ? currentStyle.text : children

  // نمط ظهور النص بالتمرير: نمط العنصر نفسه، وإلا النمط العام (text-reveal-all)
  const revealStyle = currentStyle?.reveal ?? styles["text-reveal-all"]?.reveal
  const revealSpeed = currentStyle?.revealSpeed ?? styles["text-reveal-all"]?.revealSpeed ?? 1
  const reducedMotion =
    typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  const revealActive = !editable && !!revealStyle && revealStyle !== "none" && !reducedMotion
  const revealGateOpen = useContext(TextRevealGateContext)
  const [revealWaiting, setRevealWaiting] = useState(true)
  useEffect(() => {
    const el = ref.current
    if (!revealActive || !el || !revealGateOpen) return
    if (typeof IntersectionObserver === "undefined") {
      setRevealWaiting(false)
      return
    }
    let anim: Animation | null = null
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((en) => en.isIntersecting)) return
        io.disconnect()
        anim = playTextReveal(el, revealStyle as TextRevealStyle, revealSpeed, 120)
        // الأنميشن (fill: both) يمسك أول إطار طول فترة التأخير، فنقدر نشيل
        // الإخفاء المبدئي بدون وميض.
        setRevealWaiting(false)
      },
      { threshold: 0.2, rootMargin: "0px 0px -30px 0px" },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      anim?.cancel()
    }
  }, [revealActive, revealStyle, revealSpeed, revealGateOpen])
  const revealAttrs = revealStyle
    ? {
        "data-reveal-style": revealStyle,
        ref,
      }
    : { ref }
  const revealHideStyle: React.CSSProperties | null =
    revealActive && revealWaiting
      ? { opacity: 0, ...(as === "span" ? { display: "inline-block" } : null) }
      : revealActive && as === "span"
        ? { display: "inline-block" }
        : null

  // أي عناصر ثانية بستايلز الصفحة مربوطة بهالعنصر عن طريق duplicateOf
  // (يعني اتسوّت له بزر "تكرار") — نعرضها كنسخ شقيقة جنبه مباشرة، بنفس
  // الشكل (as/className/style/children) بس كل وحدة فيها تدير نفسها
  // بمعرّفها الخاص (موقعها/لونها/نصها...) بشكل مستقل تماماً عن الأصل.
  const duplicateIds = Object.keys(styles).filter(
    (key) => styles[key]?.duplicateOf === id,
  )
  const duplicatesNode =
    duplicateIds.length > 0 ? (
      <>
        {duplicateIds.map((dupId) => (
          <IdPrefixContext.Provider key={dupId} value="">
            <EditableText id={dupId} as={as} className={className} style={style}>
              {children}
            </EditableText>
          </IdPrefixContext.Provider>
        ))}
      </>
    ) : null

  // ---- وضع العرض العادي (خارج التعديل) ----
  if (!editable) {
    const saved = styles[id]
    if (saved?.hidden) return duplicatesNode
    if (!saved && !revealStyle) {
      return (
        <>
          <Tag className={className} style={style}>
            {children}
          </Tag>
          {duplicatesNode}
        </>
      )
    }
    if (!saved) {
      return (
        <>
          <Tag className={className} style={{ ...style, ...revealHideStyle }} {...revealAttrs}>
            {children}
          </Tag>
          {duplicatesNode}
        </>
      )
    }
    const x = percentToPx(Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, saved.x || 0)))
    const y = percentToPx(Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, saved.y || 0)))
    return (
      <>
        <Tag
          {...revealAttrs}
          className={className}
          style={{
            ...style,
            ...(saved.size ? { fontSize: `${saved.size}px` } : null),
            ...(saved.font ? { fontFamily: saved.font } : null),
            ...(saved.color ? { color: saved.color } : null),
            ...(saved.bgColor ? { backgroundColor: saved.bgColor } : null),
            ...(saved.blur !== undefined
              ? { backdropFilter: `blur(${saved.blur}px)`, WebkitBackdropFilter: `blur(${saved.blur}px)` }
              : null),
            ...boxStyleFrom(saved),
            transform: `translate(${x}px, ${y}px)`,
            ...(saved.rotation ? { rotate: `${saved.rotation}deg` } : null),
            display: (style?.display as any) ?? "inline-block",
            position: "relative",
            ...(revealActive && revealWaiting ? { opacity: 0 } : null),
          }}
        >
          {displayChildren}
        </Tag>
        {duplicatesNode}
      </>
    )
  }

  // ---- وضع التعديل ----
  const isSelected = selectedId === id
  const st = styles[id] || {}
  const px = st.size
  const offX = st.x || 0
  const offY = st.y || 0
  const rotation = st.rotation || 0

  const handleMove = (ev: PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    if (d.mode === "resize") {
      const delta = (ev.clientY - d.startY) / zoomRef.current
      const next = Math.max(MIN_PX, Math.min(MAX_PX, d.startSize + delta * 0.6))
      updateStyle(id, { size: next })
    } else if (d.mode === "rotate") {
      const startAngle = (Math.atan2(d.startY - d.centerY, d.startX - d.centerX) * 180) / Math.PI
      const currentAngle = (Math.atan2(ev.clientY - d.centerY, ev.clientX - d.centerX) * 180) / Math.PI
      let next = d.startRotation + (currentAngle - startAngle)
      next = ((next % 360) + 360) % 360
      const snapped = Math.round(next / 15) * 15
      if (Math.abs(snapped - next) < 4) next = snapped % 360
      updateStyle(id, { rotation: next })
    } else {
      const dxPct = (pxToPercent(ev.clientX - d.startX))
      const dyPct = (pxToPercent(ev.clientY - d.startY))
      const nextX = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, d.startX0 + dxPct))
      const nextY = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, d.startY0 + dyPct))
      updateStyle(id, { x: nextX, y: nextY })
    }
  }
  const handleUp = () => {
    dragRef.current = null
    window.removeEventListener("pointermove", handleMove)
    window.removeEventListener("pointerup", handleUp)
  }

  const beginDrag = (mode: DragMode) => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const el = ref.current
    const rect = el?.getBoundingClientRect()
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startSize: px ?? (el ? parseFloat(getComputedStyle(el).fontSize) : 24),
      startX0: offX,
      startY0: offY,
      centerX: rect ? rect.left + rect.width / 2 : e.clientX,
      centerY: rect ? rect.top + rect.height / 2 : e.clientY,
      startRotation: rotation,
    }
    window.addEventListener("pointermove", handleMove)
    window.addEventListener("pointerup", handleUp)
  }

  const isHidden = !!st.hidden
  const handleBtnStyle: React.CSSProperties = {
    width: 22,
    height: 22,
    borderRadius: "50%",
    background: "#1A1210",
    border: "1px solid #B8862F",
    color: "#F1D989",
    fontSize: 12,
    lineHeight: "20px",
    textAlign: "center",
    userSelect: "none",
    touchAction: "none",
  }

  // نص محذوف نهائياً: ما نعرضه بالمحرر أبداً (لا ظل ولا إطار)، ونعرض نسخه فقط
  if (st.deleted) return duplicatesNode

  return (
    <>
    <Tag
      ref={ref}
      className={className}
      data-editable-id={id}
      data-ghost={editable && st.hidden ? "1" : undefined}
      style={{
        ...style,
        ...(px ? { fontSize: `${px}px` } : null),
        ...(st.font ? { fontFamily: st.font } : null),
        ...(st.color ? { color: st.color } : null),
        ...(st.bgColor ? { backgroundColor: st.bgColor } : null),
        ...(st.blur !== undefined
          ? { backdropFilter: `blur(${st.blur}px)`, WebkitBackdropFilter: `blur(${st.blur}px)` }
          : null),
        ...boxStyleFrom(st),
        transform: `translate(${percentToPx(offX)}px, ${percentToPx(offY)}px)`,
        ...(rotation ? { rotate: `${rotation}deg` } : null),
        display: (style?.display as any) ?? "inline-block",
        position: "relative",
        cursor: "pointer",
        opacity: isHidden ? 0.35 : 1,
        outline: isSelected ? "2px dashed #B8862F" : "2px dashed transparent",
        outlineOffset: 4,
        borderRadius: st.radius ?? (style?.borderRadius as any) ?? 4,
        transition: "outline-color .15s ease, opacity .15s ease",
        zIndex: isSelected ? 350 : offX || offY ? 40 : undefined,
      }}
      onClick={(e: React.MouseEvent) => {
        e.stopPropagation()
        setSelectedId(id)
      }}
    >
      {displayChildren}
      {isSelected && (
        <span
          contentEditable={false}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            insetInlineStart: "50%",
            transform: "translateX(-50%)",
            bottom: -30,
            display: "flex",
            gap: 5,
            background: "#1A1210",
            border: "1px solid #B8862F",
            borderRadius: 999,
            padding: "3px 5px",
            zIndex: 400,
            whiteSpace: "nowrap",
            boxShadow: "0 4px 14px rgba(0,0,0,.35)",
          }}
        >
          <span onPointerDown={beginDrag("resize")} title="تكبير/تصغير" style={handleBtnStyle}>⇕</span>
          <span onPointerDown={beginDrag("move")} title="تحريك" style={handleBtnStyle}>✥</span>
          <span onPointerDown={beginDrag("rotate")} title="تدوير" style={handleBtnStyle}>⟳</span>
        </span>
      )}
    </Tag>
    {duplicatesNode}
    </>
  )
}

// ---------------------------------------------------------------------------
// EditableLinkBackground — رابط <a> حقيقي (مثل زر "الموقع على الخريطة")
// بخلفية قابلة للتلوين. بوضع التعديل: الضغط يحدد الرابط بدل ما يفتحه
// فعلياً (حتى ما ينقلك لصفحة الخريطة وأنت بس عم تلوّن الزر).
// ---------------------------------------------------------------------------

export function EditableLinkBackground({
  id: rawId,
  href,
  target,
  rel,
  className,
  style,
  children,
}: {
  id: string
  href: string
  target?: string
  rel?: string
  className?: string
  style?: React.CSSProperties
  children?: ReactNode
}) {
  const { editable, styles, selectedId, setSelectedId } = useEditMode()
  const id = useContext(IdPrefixContext) + rawId
  const st = styles[id] || {}
  const isSelected = editable && selectedId === id

  if (!editable && st.hidden) return null

  return (
    <a
      href={editable ? undefined : href}
      target={editable ? undefined : target}
      rel={editable ? undefined : rel}
      data-editable-id={id}
      data-ghost={editable && st.hidden ? "1" : undefined}
      className={className}
      style={{
        ...style,
        ...(st.bgColor ? { backgroundColor: st.bgColor } : null),
        ...(st.color ? { color: st.color } : null),
        cursor: editable ? "pointer" : undefined,
        outline: isSelected ? "2px dashed #B8862F" : "2px dashed transparent",
        outlineOffset: 2,
        ...(editable && st.hidden ? { opacity: 0.35 } : null),
      }}
      onClick={(e) => {
        if (editable) {
          e.preventDefault()
          e.stopPropagation()
          setSelectedId(id)
        }
      }}
    >
      {children}
    </a>
  )
}

// ---------------------------------------------------------------------------
// EditableImage — نفس فكرة EditableText بس لصورة (بدون لون/خط)
// ---------------------------------------------------------------------------

export function EditableImage({
  id: rawId,
  src,
  alt = "",
  className,
  style,
}: {
  id: string
  src: string
  alt?: string
  className?: string
  style?: React.CSSProperties
}) {
  const { editable, styles, selectedId, setSelectedId, updateStyle } = useEditMode()
  const id = useContext(IdPrefixContext) + rawId
  const st = styles[id] || {}
  const finalSrc = st.imageUrl || src
  const isSelected = editable && selectedId === id

  if (!editable && st.hidden) return null

  const x = percentToPx(st.x || 0)
  const y = percentToPx(st.y || 0)

  return (
    <img
      src={finalSrc}
      alt={alt}
      data-editable-id={id}
      data-ghost={editable && st.hidden ? "1" : undefined}
      className={className}
      style={{
        ...style,
        ...(st.size ? { width: `${st.size}px` } : null),
        transform: `translate(${x}px, ${y}px)`,
        ...(st.rotation ? { rotate: `${st.rotation}deg` } : null),
        position: "relative",
        cursor: editable ? "pointer" : undefined,
        outline: isSelected ? "2px dashed #B8862F" : "2px dashed transparent",
        outlineOffset: 4,
        opacity: st.hidden ? 0.35 : 1,
      }}
      onClick={(e) => {
        if (!editable) return
        e.stopPropagation()
        setSelectedId(id)
      }}
      onError={() => {}}
    />
  )
}

// ---------------------------------------------------------------------------
// EditableButton — زر حقيقي (submit/button) بخلفية قابلة للتلوين من لوحة
// التصميم. بوضع التعديل: الضغط يحدد الزر بدل ما ينفّذ فعله الأصلي (مهم
// خصوصاً لأزرار type="submit" حتى ما ترسل نموذج RSVP فعلياً وإحنا بس
// عم نلوّن الزر).
// ---------------------------------------------------------------------------

export function EditableButton({
  id: rawId,
  type = "button",
  onClick,
  className,
  style,
  children,
  disabled,
}: {
  id: string
  type?: "button" | "submit" | "reset"
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void
  className?: string
  style?: React.CSSProperties
  children?: ReactNode
  disabled?: boolean
}) {
  const { editable, styles, selectedId, setSelectedId } = useEditMode()
  const id = useContext(IdPrefixContext) + rawId
  const st = styles[id] || {}
  const isSelected = editable && selectedId === id

  return (
    <button
      type={editable ? "button" : type}
      disabled={disabled}
      data-editable-id={id}
      data-ghost={editable && st.hidden ? "1" : undefined}
      className={className}
      style={{
        ...style,
        ...(st.bgColor ? { backgroundColor: st.bgColor } : null),
        ...(st.color ? { color: st.color } : null),
        outline: isSelected ? "2px dashed #B8862F" : "2px dashed transparent",
        outlineOffset: 2,
      }}
      onClick={(e) => {
        if (editable) {
          e.preventDefault()
          e.stopPropagation()
          setSelectedId(id)
          return
        }
        onClick?.(e)
      }}
    >
      {children}
    </button>
  )
}

// ---------------------------------------------------------------------------
// EditableBackground — خلفية قسم قابلة لتغيير اللون/الصورة
// ---------------------------------------------------------------------------

export function EditableBackground({
  id: rawId,
  className,
  style,
  children,
  position = "relative",
}: {
  id: string
  className?: string
  style?: React.CSSProperties
  children?: ReactNode
  // بعض الاستخدامات (زي خط برنامج الحفل) تحتاج "absolute" بدل الافتراضي
  // "relative" حتى تتوسط بالضبط داخل حاويتها بدل ما تاخذ مكانها بالتدفق
  // العادي للصفحة. الافتراضي "relative" يحافظ على السلوك القديم لكل
  // الاستخدامات الثانية بدون أي تغيير.
  position?: React.CSSProperties["position"]
}) {
  const { editable, styles, selectedId, setSelectedId } = useEditMode()
  const id = useContext(IdPrefixContext) + rawId
  const st = styles[id] || {}
  const isSelected = editable && selectedId === id
  const videoGateOpen = useContext(VideoGateContext)
  const sectionVideoRef = useRef<HTMLVideoElement | null>(null)
  useEffect(() => {
    if (videoGateOpen || editable) sectionVideoRef.current?.play().catch(() => {})
  }, [videoGateOpen, editable, st.videoUrl])

  // نسبة الصورة الطبيعية (لخيار "حجم القسم = حجم الصورة")
  const [imgRatio, setImgRatio] = useState<string>("")
  useEffect(() => {
    if (!st.fitImage || !st.imageUrl) { setImgRatio(""); return }
    let dead = false
    const im = new Image()
    im.onload = () => { if (!dead && im.naturalWidth && im.naturalHeight) setImgRatio(`${im.naturalWidth} / ${im.naturalHeight}`) }
    im.src = st.imageUrl
    return () => { dead = true }
  }, [st.fitImage, st.imageUrl])
  const fitOn = !!(st.fitImage && st.imageUrl && !st.videoUrl && imgRatio)

  // وضع العرض العادي (زوار الدعوة الحقيقيين): لو القسم اتطفى بالكامل من
  // التصميم المباشر، ما نرندر منه ولا حرف — القسم كله (بكل ما فيه من
  // نصوص/صور/بطاقات) يختفي من الصفحة تمامًا، مو بس تصير خلفيته شفافة.
  if (!editable && st.hidden) return null

  return (
    <div
      data-editable-id={id}
      data-ghost={editable && st.hidden ? "1" : undefined}
      className={className}
      style={{
        ...style,
        ...(st.bgColor ? { backgroundColor: st.bgColor, backgroundImage: "none" } : null),
        ...(st.imageUrl && !st.videoUrl
          ? { backgroundImage: `url(${st.imageUrl})`, backgroundSize: fitOn ? "100% 100%" : "cover", backgroundPosition: "center", backgroundRepeat: "no-repeat" }
          : null),
        // حجم القسم = نسبة الصورة (القسم يكبر لو المحتوى أطول من الصورة)
        ...(fitOn
          ? { aspectRatio: imgRatio, width: "100%", maxWidth: st.fitMaxWidth ?? 560, marginInline: "auto", minHeight: undefined }
          : null),
        // تخصيص/إخفاء الخط الفاصل العلوي (لو القسم أصلاً فيه border-t
        // بالـ className). الإخفاء له أولوية على تخصيص اللون.
        ...(st.hideBorder
          ? { borderTopWidth: 0, borderTopStyle: "none" }
          : st.borderColor
            ? { borderTopColor: st.borderColor }
            : null),
        // أحجام القسم من التصميم المباشر
        ...(st.sectionHeight && !fitOn
          ? { minHeight: `${st.sectionHeight}vh`, justifyContent: "center" }
          : null),
        ...(st.sectionPadding !== undefined
          ? { paddingTop: st.sectionPadding, paddingBottom: st.sectionPadding }
          : null),
        ...(st.sectionScale && st.sectionScale !== 100
          ? ({ zoom: st.sectionScale / 100 } as React.CSSProperties)
          : null),
        ...(GLASS_IDS.includes(rawId)
          ? ({
              ...(st.blur !== undefined
                ? { backdropFilter: `blur(${st.blur}px)`, WebkitBackdropFilter: `blur(${st.blur}px)` }
                : null),
              ...boxStyleFrom(st),
              ...(st.x || st.y ? { translate: `${st.x ?? 0}vw ${st.y ?? 0}vw` } : null),
            } as React.CSSProperties)
          : null),
        position,
        overflow: st.videoUrl ? "hidden" : undefined,
        outline: isSelected ? "2px dashed #B8862F" : "2px dashed transparent",
        outlineOffset: -2,
        // بوضع التصميم المباشر نفسه نبقي القسم ظاهر (باهت) حتى المصمم
        // يقدر يرجّعه أو يعدّل عليه، بدل ما يختفي كليًا ويصير يصعب الوصول له.
        ...(editable && st.hidden ? { opacity: 0.35 } : null),
      }}
      onClick={(e) => {
        if (!editable) return
        e.stopPropagation()
        setSelectedId(id)
      }}
    >
      {st.videoUrl && (
        <video
          key={st.videoUrl}
          ref={sectionVideoRef}
          src={st.videoUrl}
          preload="auto"
          autoPlay={editable || videoGateOpen}
          loop={st.videoLoop !== false}
          muted
          playsInline
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            zIndex: 0,
            pointerEvents: "none",
          }}
        />
      )}
      {editable && st.hideContents && !st.hidden && (
        <div
          contentEditable={false}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            top: 8,
            insetInlineStart: "50%",
            transform: "translateX(-50%)",
            zIndex: 60,
            background: "#1A1210",
            border: "1px solid #B8862F",
            color: "#F1D989",
            fontSize: 11,
            fontFamily: "system-ui, sans-serif",
            padding: "4px 12px",
            borderRadius: 999,
            whiteSpace: "nowrap",
            pointerEvents: "none",
          }}
        >
          🧹 محتويات هذا القسم مطفية عن الزوار
        </div>
      )}
      {editable && st.hidden && (
        <div
          contentEditable={false}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            top: 8,
            insetInlineStart: "50%",
            transform: "translateX(-50%)",
            zIndex: 60,
            background: "#1A1210",
            border: "1px solid #B8862F",
            color: "#F1D989",
            fontSize: 11,
            fontFamily: "system-ui, sans-serif",
            padding: "4px 12px",
            borderRadius: 999,
            whiteSpace: "nowrap",
            pointerEvents: "none",
          }}
        >
          🚫 هذا القسم مخفي عن الزوار
        </div>
      )}
      {st.hideContents && st.clearContents && !editable ? null : st.hideContents ? (
        // نبقي المحتوى بمكانه (حتى يبقى ارتفاع القسم نفسه) لكن غير مرئي
        // للزوار؛ بوضع التصميم نعرضه باهتاً حتى تقدرين ترجعينه.
        <div
          aria-hidden={!editable}
          style={{
            position: "relative",
            zIndex: 1,
            visibility: editable ? "visible" : "hidden",
            opacity: editable ? 0.15 : undefined,
            pointerEvents: editable ? undefined : "none",
          }}
        >
          {children}
        </div>
      ) : st.videoUrl ? (
        <div style={{ position: "relative", zIndex: 1 }}>{children}</div>
      ) : (
        children
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// EditPanel — لوحة الخصائص الجانبية (بسيطة: نص/لون/خط/حجم/إخفاء/تصفير)
// ---------------------------------------------------------------------------

export function EditPanel() {
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null)
  const {
    editable,
    selectedId,
    styles,
    updateStyle,
    resetStyle,
    duplicateElement,
    setSelectedId,
    undo,
    redo,
    canUndo,
    canRedo,
    onUploadImage,
    customFonts,
    previewReveal,
  } = useEditMode()

  if (IN_DESIGN_FRAME) return <FrameBridge />
  if (!editable || !selectedId) return null
  const st = styles[selectedId] || {}
  const isDuplicate = !!st.duplicateOf
  // عناصر الخلفية (EditableBackground) معرّفها يبدأ بـ "bg-" — نعرض لها
  // لوحة مختصرة (لون خلفية + صورة + إخفاء) بدل كل خصائص النص اللي ما
  // تنطبق عليها (حجم خط، خط، تدوير...).
  const baseSelId = selectedId.replace(/^.*--/, "")
  const isBackground = baseSelId.startsWith("bg-")

  const panelStyle: React.CSSProperties = {
    position: "fixed",
    insetInlineEnd: 16,
    top: 64,
    width: 260,
    maxHeight: "calc(100vh - 96px)",
    overflowY: "auto",
    background: "#15100E",
    border: "1px solid #3A2A1E",
    borderRadius: 16,
    padding: 16,
    color: "#F1D989",
    fontFamily: "system-ui, sans-serif",
    fontSize: 13,
    zIndex: 500,
    boxShadow: "0 20px 50px rgba(0,0,0,.4)",
  }

  const row: React.CSSProperties = { marginBottom: 14 }
  const label: React.CSSProperties = { display: "block", marginBottom: 6, opacity: 0.8, fontSize: 11 }
  const input: React.CSSProperties = {
    width: "100%",
    background: "#1F1712",
    border: "1px solid #3A2A1E",
    borderRadius: 8,
    color: "#fff",
    padding: "6px 8px",
    fontSize: 13,
  }
  const btn: React.CSSProperties = {
    padding: "6px 10px",
    borderRadius: 999,
    border: "1px solid #3A2A1E",
    background: "transparent",
    color: "#F1D989",
    fontSize: 11,
    cursor: "pointer",
  }

  return (
    <div style={panelStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 6 }}>
          <button style={btn} disabled={!canUndo} onClick={undo}>↶ تراجع</button>
          <button style={btn} disabled={!canRedo} onClick={redo}>↷ إعادة</button>
        </div>
        <button style={btn} onClick={() => setSelectedId(null)}>✕</button>
      </div>

      {isBackground ? (
        <>
          {baseSelId === "bg-open-flash" || baseSelId === "bg-knock-ripple" ? (
            <div style={row}>
              <label style={label}>{baseSelId === "bg-knock-ripple" ? "دائرة الدق (ومضة الضغط على شاشة الباب)" : "لمعة لحظة فتح الدعوة"}</label>
              <button
                style={{
                  ...btn,
                  width: "100%",
                  borderColor: st.hidden ? "#B8862F" : "#3A2A1E",
                  background: st.hidden ? "rgba(184,134,47,.18)" : "transparent",
                }}
                onClick={() => updateStyle(selectedId, { hidden: !st.hidden })}
              >
                {st.hidden ? "🔆 تشغيل" : "🚫 إيقاف"}
              </button>
              <label style={{ ...label, marginTop: 12 }}>اللون</label>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="color"
                  value={st.bgColor || (baseSelId === "bg-knock-ripple" ? "#F1D989" : "#D4AF37")}
                  onChange={(e) => updateStyle(selectedId, { bgColor: e.target.value })}
                  style={{ width: 32, height: 28, padding: 0, border: "none", background: "none" }}
                />
                <button style={btn} onClick={() => updateStyle(selectedId, { bgColor: undefined })}>
                  رجوع للذهبي
                </button>
              </div>
              <div style={{ fontSize: 10, color: "#8C7A6B", marginTop: 6 }}>
                تشوفها بالمعاينة العادية (مو بوضع التعديل).
              </div>
            </div>
          ) : baseSelId === "bg-qr-card" ? (
            <QrCardPanel styles={styles} updateStyle={updateStyle} customFonts={customFonts} S={{ row, label, input, btn }} />
          ) : baseSelId === "bg-savedate-flowers" ? (
            (() => {
              const f: any = styles["savedate-flowers"] || {}
              const upd = (patch: Record<string, any>) => updateStyle("savedate-flowers", patch as any)
              return (
                <div style={row}>
                  <label style={{ ...label, fontSize: 13, opacity: 1 }}>🌸 ورود قسم احفظ الموعد</label>
                  {([
                    { k: "color", t: "لون الورد (البنفسجي)", def: "#CDB2DD" },
                    { k: "color2", t: "لون الورد (الذهبي)", def: "#E6D7A6" },
                  ] as const).map((c) => (
                    <div key={c.k} style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
                      <span style={{ fontSize: 12, minWidth: 120 }}>{c.t}</span>
                      <input
                        type="color"
                        value={f[c.k] || c.def}
                        onChange={(e) => upd({ [c.k]: e.target.value })}
                        style={{ width: 40, height: 30, padding: 0, border: "1px solid #3A2A1E", borderRadius: 8, background: "none", cursor: "pointer" }}
                      />
                      <button style={btn} onClick={() => upd({ [c.k]: undefined })}>افتراضي</button>
                    </div>
                  ))}
                  <div style={{ marginTop: 10 }}>
                    <label style={label}>الحجم: {f.size || 100}%</label>
                    <input type="range" min={40} max={250} value={f.size || 100} onChange={(e) => upd({ size: Number(e.target.value) })} style={{ width: "100%" }} />
                  </div>
                  <div style={{ marginTop: 6 }}>
                    <label style={label}>الوضوح: {f.opacity ?? 70}%</label>
                    <input type="range" min={10} max={100} value={f.opacity ?? 70} onChange={(e) => upd({ opacity: Number(e.target.value) })} style={{ width: "100%" }} />
                  </div>
                  <button style={{ ...btn, marginTop: 10 }} onClick={() => upd({ hidden: !f.hidden })}>
                    {f.hidden ? "👁 إظهار الورود" : "🚫 إخفاء الورود"}
                  </button>
                </div>
              )
            })()
          ) : baseSelId === "scroll-arrow" ? (
            (() => {
              const f: any = styles["scroll-arrow"] || {}
              const im: any = styles["scroll-arrow-img"] || {}
              const hasImg = typeof im.imageUrl === "string" && im.imageUrl.trim() !== ""
              const upd = (patch: Record<string, any>) => updateStyle("scroll-arrow", patch as any)
              const slider = (t: string, k: string, min: number, max: number, def: number, step = 1) => (
                <div style={{ marginTop: 8 }}>
                  <label style={label}>{t}: {f[k] ?? def}</label>
                  <input type="range" min={min} max={max} step={step} value={f[k] ?? def} onChange={(e) => upd({ [k]: Number(e.target.value) })} style={{ width: "100%" }} />
                </div>
              )
              return (
                <div style={row}>
                  <label style={{ ...label, fontSize: 13, opacity: 1 }}>⬇️ سهم «مرر للأسفل»</label>
                  {slider("مدى النزول (بكسل)", "travel", 0, 80, 16)}
                  {slider("مدة النزول (ثواني — الرقم الأصغر = أسرع)", "speedDown", 0.2, 3, (f.speed ? f.speed / 2 : 0.9), 0.1)}
                  {slider("مدة الصعود (ثواني — الرقم الأصغر = أسرع)", "speedUp", 0.2, 3, (f.speed ? f.speed / 2 : 0.9), 0.1)}
                  {slider("الموضع أفقياً (يمين+ / يسار−)", "x", -150, 150, 0)}
                  {slider("الموضع عمودياً (أسفل+ / أعلى−)", "y", -100, 100, 0)}
                  {!hasImg && (
                    <div style={{ marginTop: 8 }}>
                      <label style={label}>شكل السهم</label>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                        {ARROW_SHAPES.map((sh) => {
                          const on = (f.shape || "ring") === sh.id
                          return (
                            <button
                              key={sh.id}
                              title={sh.label}
                              onClick={() => upd({ shape: sh.id })}
                              style={{ ...btn, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "8px 4px", color: f.color || "#D4AF37", borderColor: on ? "#D4AF37" : "#3A2A1E", background: on ? "rgba(212,175,55,0.15)" : "transparent" }}
                            >
                              <ArrowShapeSvg shape={sh.id} width={sh.id === "mouse" ? 16 : 24} />
                              <span style={{ fontSize: 10, color: "#CBB9A6" }}>{sh.label}</span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  {hasImg ? (
                    <div style={{ marginTop: 8 }}>
                      <label style={label}>حجم الصورة: {im.size ?? 44}px</label>
                      <input type="range" min={16} max={160} value={im.size ?? 44} onChange={(e) => updateStyle("scroll-arrow-img", { size: Number(e.target.value) } as any)} style={{ width: "100%" }} />
                    </div>
                  ) : (
                    <>
                      {slider("حجم السهم", "size", 14, 80, 30)}
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
                        <span style={{ fontSize: 12, minWidth: 80 }}>اللون</span>
                        <input
                          type="color"
                          value={f.color || "#D4AF37"}
                          onChange={(e) => upd({ color: e.target.value })}
                          style={{ width: 40, height: 30, padding: 0, border: "1px solid #3A2A1E", borderRadius: 8, background: "none", cursor: "pointer" }}
                        />
                        <button style={btn} onClick={() => upd({ color: undefined })}>افتراضي</button>
                      </div>
                    </>
                  )}
                  <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                    <button style={btn} onClick={() => upd({ travel: undefined, speed: undefined, speedDown: undefined, speedUp: undefined, shape: undefined, x: undefined, y: undefined })}>رجوع للافتراضي</button>
                    <button style={btn} onClick={() => upd({ hidden: !f.hidden })}>{f.hidden ? "👁 إظهار السهم" : "🚫 إخفاء السهم"}</button>
                  </div>
                  {!hasImg && <div style={{ fontSize: 10, color: "#8C7A6B", marginTop: 6 }}>لصورة مخصصة بدل هذي الأشكال: ارفعيها من تعديل البيانات (سهم مرر للأسفل).</div>}
                </div>
              )
            })()
          ) : baseSelId === "bg-hero-glow" ? (
            <div style={row}>
              <label style={label}>نسبة التوهج ({st.size ?? 20}%)</label>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={st.size ?? 20}
                onChange={(e) => updateStyle(selectedId, { size: Number(e.target.value) })}
                style={{ width: "100%" }}
              />
              <button style={{ ...btn, marginTop: 6 }} onClick={() => updateStyle(selectedId, { size: undefined })}>
                افتراضي (20%)
              </button>
              <button style={{ ...btn, marginTop: 6, marginInlineStart: 6 }} onClick={() => updateStyle(selectedId, { size: 0 })}>
                إيقاف التوهج
              </button>
              <label style={{ ...label, marginTop: 12 }}>لون التوهج</label>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="color"
                  value={st.bgColor || "#D4AF37"}
                  onChange={(e) => updateStyle(selectedId, { bgColor: e.target.value })}
                  style={{ width: 32, height: 28, padding: 0, border: "none", background: "none" }}
                />
                <button style={btn} onClick={() => updateStyle(selectedId, { bgColor: undefined })}>
                  رجوع للذهبي
                </button>
              </div>
            </div>
          ) : baseSelId === "bg-rsvp-option-selected" ? (
            <div style={row}>
              <label style={label}>الخيار المحدد (مثلاً «نعم» بعد الضغط)</label>
              {([
                { k: "bgColor", t: "لون الخلفية", def: "#D4AF37" },
                { k: "borderColor", t: "لون الإطار (الأصفر)", def: "#D4AF37" },
                { k: "color", t: "لون الكلمة", def: "#ffffff" },
              ] as const).map((f) => (
                <div key={f.k} style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
                  <span style={{ fontSize: 12, minWidth: 110 }}>{f.t}</span>
                  <input
                    type="color"
                    value={(st as any)[f.k] || f.def}
                    onChange={(e) => updateStyle(selectedId, { [f.k]: e.target.value })}
                    style={{ width: 40, height: 30, padding: 0, border: "1px solid #3A2A1E", borderRadius: 8, background: "none", cursor: "pointer" }}
                  />
                  <button style={btn} onClick={() => updateStyle(selectedId, { [f.k]: undefined })}>افتراضي</button>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div style={row}>
                <label style={label}>لون الخلفية</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  
                  <input
                    type="color"
                    value={st.bgColor || "#ffffff"}
                    onChange={(e) => updateStyle(selectedId, { bgColor: e.target.value, imageUrl: undefined, videoUrl: undefined })}
                    style={{ width: 56, height: 40, padding: 0, border: "1px solid #3A2A1E", borderRadius: 8, background: "none", cursor: "pointer" }}
                  />
                  <button style={btn} onClick={() => updateStyle(selectedId, { bgColor: undefined })}>افتراضي</button>
                </div>
              </div>

              {onUploadImage && (
                <div style={row}>
                  <label style={label}>صورة أو مقطع فيديو للخلفية (اختياري)</label>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    style={input}
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      const url = await onUploadImage(file)
                      if (file.type.startsWith("video/")) {
                        updateStyle(selectedId, { videoUrl: url, imageUrl: undefined })
                      } else {
                        updateStyle(selectedId, { imageUrl: url, videoUrl: undefined })
                      }
                    }}
                  />
                  <div style={{ fontSize: 10, color: "#8C7A6B", marginTop: 4 }}>
                    اختاري صورة (jpg/png...) أو مقطع فيديو (mp4...) — يشتغل خلفية متحركة تلقائيًا.
                  </div>
                  {st.videoUrl && (
                    <label style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6, fontSize: 12, color: "#C9B896" }}>
                      <input
                        type="checkbox"
                        checked={st.videoLoop !== false}
                        onChange={(e) => updateStyle(selectedId, { videoLoop: e.target.checked ? undefined : false })}
                      />
                      Loop — يعيد الفيديو باستمرار
                    </label>
                  )}
                  {st.imageUrl && !st.videoUrl && (
                    <div style={{ marginTop: 8 }}>
                      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={!!st.fitImage}
                          onChange={(e) => updateStyle(selectedId, { fitImage: e.target.checked ? true : undefined })}
                        />
                        📐 حجم القسم = حجم الصورة (بدون قص)
                      </label>
                      {st.fitImage && (
                        <>
                          <label style={{ ...label, marginBottom: 2, marginTop: 6 }}>
                            أقصى عرض على الشاشات الكبيرة ({st.fitMaxWidth ?? 560}px)
                          </label>
                          <input
                            type="range"
                            min={320}
                            max={1200}
                            step={20}
                            value={st.fitMaxWidth ?? 560}
                            onChange={(e) => updateStyle(selectedId, { fitMaxWidth: Number(e.target.value) })}
                            style={{ width: "100%" }}
                          />
                        </>
                      )}
                    </div>
                  )}
                  {(st.imageUrl || st.videoUrl) && (
                    <button
                      style={{ ...btn, marginTop: 6 }}
                      onClick={() => updateStyle(selectedId, { imageUrl: undefined, videoUrl: undefined })}
                    >
                      إزالة {st.videoUrl ? "الفيديو" : "الصورة"}
                    </button>
                  )}
                </div>
              )}

              <div style={row}>
                <label style={label}>الخط الفاصل العلوي</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  
                  <input
                    type="color"
                    disabled={!!st.hideBorder}
                    value={st.borderColor || "#D4AF37"}
                    onChange={(e) => updateStyle(selectedId, { borderColor: e.target.value })}
                    style={{ width: 26, height: 26, padding: 0, border: "none", background: "none", opacity: st.hideBorder ? 0.4 : 1 }}
                  />
                  <button
                    style={btn}
                    disabled={!!st.hideBorder}
                    onClick={() => updateStyle(selectedId, { borderColor: undefined })}
                  >
                    افتراضي
                  </button>
                </div>
                <button
                  style={{ ...btn, marginTop: 6 }}
                  onClick={() => updateStyle(selectedId, { hideBorder: !st.hideBorder })}
                >
                  {st.hideBorder ? "إرجاع الخط الفاصل" : "حذف الخط الفاصل"}
                </button>
              </div>
            </>
          )}

          {/* حجم القسم: ارتفاع + مسافة داخلية + تكبير/تصغير. نخفيه عن
              العناصر الخاصة (خط البرنامج، لمعة الفتح، التوهج) لأن حجمها
              محسوب تلقائياً من مكان ثاني. */}
          {GLASS_IDS.includes(baseSelId) && (
            <div style={row}>
              <label style={label}>🪟 تحكم بالعنصر الزجاجي</label>
              {(
                [
                  { key: "x", text: "الموضع الأفقي", min: -60, max: 60, def: 0, unit: "%" },
                  { key: "y", text: "الموضع العمودي", min: -100, max: 100, def: 0, unit: "%" },
                  { key: "boxWidth", text: "العرض", min: 60, max: 600, def: 300, unit: "px" },
                  { key: "boxHeight", text: "الارتفاع", min: 40, max: 900, def: 300, unit: "px" },
                  { key: "sectionScale", text: "تكبير/تصغير", min: 50, max: 150, def: 100, unit: "%" },
                  { key: "blur", text: "نسبة الـ Blur", min: 0, max: 40, def: 18, unit: "px" },
                  { key: "radius", text: "انحناء الزوايا", min: 0, max: 120, def: 32, unit: "px" },
                  { key: "borderWidth", text: "سماكة الحد (Border)", min: 0, max: 10, def: 1, unit: "px" },
                ] as const
              ).filter((f) => baseSelId !== "bg-glass-splash" || f.key === "blur").map((f) => {
                const v = (st as any)[f.key] as number | undefined
                return (
                  <div key={f.key} style={{ marginBottom: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, opacity: 0.85 }}>
                      <span>{f.text}: {v === undefined ? "افتراضي" : `${v}${f.unit}`}</span>
                      {v !== undefined && (
                        <span style={{ textDecoration: "underline", cursor: "pointer" }} onClick={() => updateStyle(selectedId, { [f.key]: undefined })}>
                          افتراضي
                        </span>
                      )}
                    </div>
                    <input
                      type="range"
                      min={f.min}
                      max={f.max}
                      step={1}
                      value={v ?? f.def}
                      onChange={(e) => updateStyle(selectedId, { [f.key]: Number(e.target.value) })}
                      style={{ width: "100%" }}
                    />
                  </div>
                )
              })}
              {baseSelId !== "bg-glass-splash" && (<>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, marginBottom: 8 }}>
                <span>لون الحد</span>
                <input
                  type="color"
                  value={st.borderColor || "#ffffff"}
                  onChange={(e) => updateStyle(selectedId, { borderColor: e.target.value })}
                  style={{ width: 48, height: 32, padding: 0, border: "1px solid #3A2A1E", borderRadius: 8, background: "none", cursor: "pointer" }}
                />
                {st.borderColor && (
                  <span style={{ textDecoration: "underline", cursor: "pointer" }} onClick={() => updateStyle(selectedId, { borderColor: undefined })}>
                    افتراضي
                  </span>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
                <span>لون الزجاج</span>
                <input
                  type="color"
                  value={(st.bgColor || "#fffaf4").slice(0, 7)}
                  onChange={(e) => updateStyle(selectedId, { bgColor: e.target.value + (st.bgColor && st.bgColor.length === 9 ? st.bgColor.slice(7) : "94") })}
                  style={{ width: 48, height: 32, padding: 0, border: "1px solid #3A2A1E", borderRadius: 8, background: "none", cursor: "pointer" }}
                />
                {st.bgColor && (
                  <span style={{ textDecoration: "underline", cursor: "pointer" }} onClick={() => updateStyle(selectedId, { bgColor: undefined })}>
                    افتراضي
                  </span>
                )}
              </div>
              {st.bgColor && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 11, opacity: 0.85 }}>
                    شفافية الزجاج: {Math.round((st.bgColor.length === 9 ? parseInt(st.bgColor.slice(7), 16) / 255 : 1) * 100)}%
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round((st.bgColor.length === 9 ? parseInt(st.bgColor.slice(7), 16) / 255 : 1) * 100)}
                    onChange={(e) => {
                      const a = Math.round((Number(e.target.value) / 100) * 255)
                      const base = st.bgColor!.slice(0, 7)
                      updateStyle(selectedId, { bgColor: a >= 255 ? base : base + a.toString(16).padStart(2, "0") })
                    }}
                    style={{ width: "100%" }}
                  />
                </div>
              )}
              </>)}
            </div>
          )}

          {!["bg-schedule-line", "bg-open-flash", "bg-knock-ripple", "bg-hero-glow", ...GLASS_IDS].includes(baseSelId) && (
            <div style={row}>
              <label style={label}>📐 حجم القسم</label>

              <label style={{ ...label, marginBottom: 2 }}>
                الارتفاع ({st.sectionHeight ? `${st.sectionHeight}% من الشاشة` : "تلقائي"})
              </label>
              <input
                type="range"
                min={10}
                max={200}
                step={5}
                value={st.sectionHeight ?? 10}
                onChange={(e) => updateStyle(selectedId, { sectionHeight: Number(e.target.value) })}
                style={{ width: "100%" }}
              />

              <label style={{ ...label, marginBottom: 2, marginTop: 8 }}>
                المسافة العلوية والسفلية ({st.sectionPadding !== undefined ? `${st.sectionPadding}px` : "افتراضي"})
              </label>
              <input
                type="range"
                min={0}
                max={300}
                step={4}
                value={st.sectionPadding ?? 80}
                onChange={(e) => updateStyle(selectedId, { sectionPadding: Number(e.target.value) })}
                style={{ width: "100%" }}
              />

              <label style={{ ...label, marginBottom: 2, marginTop: 8 }}>
                تكبير/تصغير المحتوى ({st.sectionScale ?? 100}%)
              </label>
              <input
                type="range"
                min={50}
                max={150}
                step={5}
                value={st.sectionScale ?? 100}
                onChange={(e) => updateStyle(selectedId, { sectionScale: Number(e.target.value) })}
                style={{ width: "100%" }}
              />

              <button
                style={{ ...btn, marginTop: 8, width: "100%" }}
                onClick={() =>
                  updateStyle(selectedId, {
                    sectionHeight: undefined,
                    sectionPadding: undefined,
                    sectionScale: undefined,
                  })
                }
              >
                إرجاع الحجم الافتراضي
              </button>
            </div>
          )}

          {/* إطفاء محتويات القسم فقط: يشيل كل شي بالقسم ويبقي الخلفية فاضية */}
          <div style={row}>
            <button
              style={{
                ...btn,
                width: "100%",
                fontWeight: 700,
                borderColor: st.hideContents ? "#B8862F" : "#3A2A1E",
                background: st.hideContents ? "rgba(184,134,47,.18)" : "transparent",
              }}
              onClick={() => updateStyle(selectedId, { hideContents: !st.hideContents, clearContents: st.hideContents ? undefined : st.clearContents })}
            >
              {st.hideContents ? "🧹 إرجاع محتويات القسم" : "🧹 مسح كل عناصر القسم"}
            </button>
            <p style={{ fontSize: 10, opacity: 0.6, margin: "4px 0 0" }}>
              يمسح كل النصوص والصور والبطاقات بالقسم دفعة وحدة ويترك الخلفية فاضية. تقدرين ترجعينها بأي وقت.
            </p>
            {st.hideContents && (
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, marginTop: 6, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={!!st.clearContents}
                  onChange={(e) => updateStyle(selectedId, { clearContents: e.target.checked ? true : undefined })}
                />
                📏 وتصغير القسم (ما يبقى مكان العناصر المحذوفة)
              </label>
            )}
          </div>

          {/* تشغيل/إطفاء القسم بالكامل — يخفي كل محتوى القسم (نصوصه
              وصوره وبطاقاته) عن الزوار دفعة وحدة، مو بس لونه/صورته. */}
          <div style={row}>
            <button
              style={{
                ...btn,
                width: "100%",
                fontWeight: 700,
                borderColor: st.hidden ? "#B8862F" : "#3A2A1E",
                background: st.hidden ? "rgba(184,134,47,.18)" : "transparent",
              }}
              onClick={() => updateStyle(selectedId, { hidden: !st.hidden })}
            >
              {st.hidden ? "👁 تشغيل (إظهار) القسم" : "🚫 إطفاء (إخفاء) القسم كامل"}
            </button>
          </div>
        </>
      ) : (
        <>
          <div style={row}>
            <label style={label}>النص</label>
            <textarea
              ref={textAreaRef}
              style={{ ...input, minHeight: 60, resize: "vertical" }}
              value={st.text ?? ""}
              placeholder="(النص الأصلي)"
              onChange={(e) => updateStyle(selectedId, { text: e.target.value || undefined })}
            />
            {/* أرقام عربية جاهزة: اضغطي رقم يدخل بمكان المؤشر داخل النص */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6, direction: "rtl" }}>
              {["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩", "٪", "،", ":", "/"].map((d) => (
                <button
                  key={d}
                  type="button"
                  title={`إدخال ${d}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const ta = textAreaRef.current
                    const cur = st.text ?? ""
                    const a = ta?.selectionStart ?? cur.length
                    const b = ta?.selectionEnd ?? cur.length
                    updateStyle(selectedId, { text: cur.slice(0, a) + d + cur.slice(b) })
                    setTimeout(() => {
                      ta?.focus()
                      ta?.setSelectionRange(a + d.length, a + d.length)
                    }, 0)
                  }}
                  style={{ ...btn, minWidth: 30, padding: "4px 0", fontSize: 15 }}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div style={row}>
            <label style={label}>حجم الخط ({st.size ?? "افتراضي"})</label>
            <input
              type="range"
              min={MIN_PX}
              max={MAX_PX}
              value={st.size ?? 24}
              style={{ width: "100%" }}
              onChange={(e) => updateStyle(selectedId, { size: Number(e.target.value) })}
            />
          </div>

          <div style={row}>
            <label style={label}>الخط</label>
            <select
              style={input}
              value={st.font ?? ""}
              onChange={(e) => {
                const chosenFamily = e.target.value || undefined
                // لو اختار خط مخصص (من قائمة "خطوط مضافة")، نخزن رابط ملفه
                // (fontUrl) مع اسمه بنفس TextStyle العنصر، مو بس الاسم —
                // حتى الخط يشتغل بأي صفحة يفتح فيها العنصر لحاله (مثل رابط
                // المعاينة ?preview=ID) حتى لو ما وصلتها قائمة customFonts
                // الكاملة لأي سبب، بدل ما يعتمد بس على حقن الخط العام وقت
                // فتح لوحة التصميم.
                const customMatch = customFonts.find((f) => f.name === chosenFamily)
                updateStyle(selectedId, {
                  font: chosenFamily,
                  fontUrl: customMatch?.url,
                })
              }}
            >
              <option value="">افتراضي</option>
              {FONT_OPTIONS.map((f) => (
                <option key={f.family} value={f.family}>{f.label}</option>
              ))}
              {customFonts.length > 0 && (
                <optgroup label="خطوط مضافة">
                  {customFonts.map((f) => (
                    <option key={f.name} value={f.name}>{f.name}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div style={row}>
            <label style={label}>لون النص</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              
              <input
                type="color"
                value={st.color || "#ffffff"}
                onChange={(e) => updateStyle(selectedId, { color: e.target.value })}
                style={{ width: 56, height: 40, padding: 0, border: "1px solid #3A2A1E", borderRadius: 8, background: "none", cursor: "pointer" }}
              />
            </div>
          </div>

          <div style={row}>
            <label style={label}>لون الخلفية</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              
              <input
                type="color"
                value={(st.bgColor || "#ffffff").slice(0, 7)}
                onChange={(e) =>
                  updateStyle(selectedId, { bgColor: e.target.value + (st.bgColor && st.bgColor.length === 9 ? st.bgColor.slice(7) : "") })
                }
                style={{ width: 56, height: 40, padding: 0, border: "1px solid #3A2A1E", borderRadius: 8, background: "none", cursor: "pointer" }}
                title="أي لون"
              />
              <button style={btn} onClick={() => updateStyle(selectedId, { bgColor: undefined })}>بدون</button>
            </div>
            {st.bgColor && (
              <div style={{ marginTop: 8 }}>
                <label style={label}>
                  شفافية الخلفية: {Math.round((st.bgColor.length === 9 ? parseInt(st.bgColor.slice(7), 16) / 255 : 1) * 100)}%
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round((st.bgColor.length === 9 ? parseInt(st.bgColor.slice(7), 16) / 255 : 1) * 100)}
                  onChange={(e) => {
                    const a = Math.round((Number(e.target.value) / 100) * 255)
                    const base = st.bgColor!.slice(0, 7)
                    updateStyle(selectedId, {
                      bgColor: a >= 255 ? base : base + a.toString(16).padStart(2, "0"),
                    })
                  }}
                  style={{ width: "100%" }}
                />
              </div>
            )}
          </div>

          <div style={row}>
            <label style={label}>
              ضبابية الخلفية خلف العنصر (Blur):{" "}
              {st.blur === undefined ? "افتراضي" : `${st.blur}px`}
            </label>
            <input
              type="range"
              min={0}
              max={40}
              step={1}
              value={st.blur ?? 18}
              onChange={(e) => updateStyle(selectedId, { blur: Number(e.target.value) })}
              style={{ width: "100%" }}
            />
            <button style={{ ...btn, marginTop: 6 }} onClick={() => updateStyle(selectedId, { blur: undefined })}>
              رجوع للافتراضي
            </button>
          </div>

          <div style={row}>
            <label style={label}>📦 حجم البوكس وحدوده</label>
            {(
              [
                { key: "boxWidth", text: "العرض", min: 100, max: 420, def: 240 },
                { key: "boxHeight", text: "الارتفاع", min: 40, max: 420, def: 110 },
                { key: "radius", text: "انحناء الزوايا", min: 0, max: 60, def: 16 },
                { key: "borderWidth", text: "سماكة الحد", min: 0, max: 8, def: 1 },
              ] as const
            ).map((f) => {
              const v = st[f.key]
              return (
                <div key={f.key} style={{ marginBottom: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, opacity: 0.8 }}>
                    <span>
                      {f.text}: {v === undefined ? "تلقائي" : `${v}px`}
                    </span>
                    {v !== undefined && (
                      <span
                        style={{ textDecoration: "underline", cursor: "pointer" }}
                        onClick={() => updateStyle(selectedId, { [f.key]: undefined })}
                      >
                        تلقائي
                      </span>
                    )}
                  </div>
                  <input
                    type="range"
                    min={f.min}
                    max={f.max}
                    step={1}
                    value={v ?? f.def}
                    onChange={(e) => updateStyle(selectedId, { [f.key]: Number(e.target.value) })}
                    style={{ width: "100%" }}
                  />
                </div>
              )
            })}
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
              <span>لون الحد</span>
              <input
                type="color"
                value={st.borderColor || "#d4af37"}
                onChange={(e) => updateStyle(selectedId, { borderColor: e.target.value })}
                style={{ width: 56, height: 40, padding: 0, border: "1px solid #3A2A1E", borderRadius: 8, background: "none", cursor: "pointer" }}
              />
              {st.borderColor && (
                <span
                  style={{ textDecoration: "underline", cursor: "pointer" }}
                  onClick={() => updateStyle(selectedId, { borderColor: undefined })}
                >
                  تلقائي
                </span>
              )}
            </div>
          </div>

          {onUploadImage && (
            <div style={row}>
              <label style={label}>رفع صورة (لو العنصر صورة)</label>
              <input
                type="file"
                accept="image/*"
                style={input}
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const url = await onUploadImage(file)
                  updateStyle(selectedId, { imageUrl: url })
                }}
              />
            </div>
          )}

          <div style={row}>
            <label style={label}>✨ نمط ظهور النص (عند التمرير)</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <button
                style={{
                  ...btn,
                  borderColor: st.reveal === undefined ? "#B8862F" : "#3A2A1E",
                  background: st.reveal === undefined ? "rgba(184,134,47,.18)" : "transparent",
                }}
                onClick={() => updateStyle(selectedId, { reveal: undefined })}
                title="يتبع النمط العام أو الافتراضي الحالي"
              >
                افتراضي
              </button>
              {TEXT_REVEAL_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  style={{
                    ...btn,
                    borderColor: st.reveal === o.id ? "#B8862F" : "#3A2A1E",
                    background: st.reveal === o.id ? "rgba(184,134,47,.18)" : "transparent",
                  }}
                  onClick={() => {
                    updateStyle(selectedId, { reveal: o.id })
                    if (previewReveal) previewReveal(selectedId, o.id, st.revealSpeed ?? 1)
                    else {
                      const el = document.querySelector<HTMLElement>(
                        `[data-editable-id="${selectedId}"]`,
                      )
                      if (el) playTextReveal(el, o.id, st.revealSpeed ?? 1)
                    }
                  }}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <label style={{ ...label, marginTop: 10 }}>
              السرعة ({(st.revealSpeed ?? 1).toFixed(1)}×)
            </label>
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.1}
              value={st.revealSpeed ?? 1}
              onChange={(e) => updateStyle(selectedId, { revealSpeed: Number(e.target.value) })}
              style={{ width: "100%" }}
            />
            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              <button
                style={{ ...btn, flex: 1 }}
                onClick={() => {
                  if (previewReveal) {
                    if (st.reveal) previewReveal(selectedId, st.reveal, st.revealSpeed ?? 1)
                    return
                  }
                  const el = document.querySelector<HTMLElement>(
                    `[data-editable-id="${selectedId}"]`,
                  )
                  if (el && st.reveal) playTextReveal(el, st.reveal, st.revealSpeed ?? 1)
                }}
              >
                ▶ معاينة
              </button>
              <button
                style={{ ...btn, flex: 1 }}
                onClick={() =>
                  updateStyle("text-reveal-all", {
                    reveal: st.reveal,
                    revealSpeed: st.revealSpeed,
                  })
                }
                title="يطبّق هذا النمط والسرعة على كل النصوص اللي ما لها نمط خاص"
              >
                تطبيق على كل النصوص
              </button>
            </div>
            {styles["text-reveal-all"]?.reveal && (
              <p style={{ fontSize: 10, opacity: 0.7, margin: "6px 0 0" }}>
                النمط العام الحالي: {TEXT_REVEAL_OPTIONS.find((o) => o.id === styles["text-reveal-all"]?.reveal)?.label}{" "}
                <span
                  style={{ textDecoration: "underline", cursor: "pointer" }}
                  onClick={() => resetStyle("text-reveal-all")}
                >
                  إلغاء
                </span>
              </p>
            )}
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button
              style={{ ...btn, flex: 1 }}
              onClick={() => updateStyle(selectedId, { hidden: !st.hidden })}
            >
              {st.hidden ? "إظهار" : "إخفاء"}
            </button>
            <button style={{ ...btn, flex: 1 }} onClick={() => duplicateElement(selectedId)}>
              ⧉ تكرار
            </button>
          </div>
        </>
      )}

      {!isBackground && !isDuplicate && (
        <div style={{ marginTop: 8 }}>
          <button
            style={{ ...btn, width: "100%", borderColor: "#8B2A2A", color: "#FF9A9A" }}
            onClick={() => {
              if (!window.confirm("حذف هذا النص نهائياً من الدعوة؟ (تقدرين ترجعينه بزر التراجع ↩ قبل الحفظ)")) return
              updateStyle(selectedId, { hidden: true, deleted: true })
              setSelectedId(null)
            }}
          >
            🗑 حذف النص نهائياً من الدعوة
          </button>
        </div>
      )}
      <div style={{ marginTop: 8 }}>
        <button
          style={{ ...btn, width: "100%" }}
          onClick={() => {
            resetStyle(selectedId)
            if (isDuplicate) setSelectedId(null)
          }}
        >
          {isBackground ? "إرجاع الخلفية الأصلية" : isDuplicate ? "🗑 حذف النسخة" : "إرجاع الأصل"}
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// BackgroundsMenu — قائمة سريعة لتحديد أي خلفية بالصفحة بالاسم بدل الضغط
// عليها مباشرة بالمعاينة. مفيدة لخلفيات صار مساحتها الظاهرة صغيرة/متغطاة
// (مثل خلفية قسم كامل ورا بطاقة كبيرة بتاخذ كل المساحة) وصعب توصلها
// بالضغط المباشر — هذا الطريق يضمن اختيارها دايماً بشكل مضمون ١٠٠٪.
// ---------------------------------------------------------------------------

export const ADDED_TEXTS_KEY = "added-texts"
export function parseAddedTexts(raw: string | undefined): { id: string; top: number }[] {
  try {
    const j = JSON.parse(raw || "{}")
    return Array.isArray(j.items) ? j.items.filter((x: any) => x && typeof x.id === "string").map((x: any) => ({ id: x.id, top: Number(x.top) || 0 })) : []
  } catch {
    return []
  }
}

// طبقة النصوص المضافة: توضع داخل محتوى الدعوة القابل للتمرير (أول ابن relative) وكل نص يتثبت بموضعه الرأسي
export function AddedTexts() {
  const { styles } = useEditMode()
  const items = parseAddedTexts((styles[ADDED_TEXTS_KEY] as any)?.text).filter((it) => !styles[it.id]?.deleted)
  if (!items.length) return null
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 0, zIndex: 45, pointerEvents: "none" }}>
      {items.map((it) => (
        <div key={it.id} style={{ position: "absolute", top: it.top, left: 0, right: 0, textAlign: "center", pointerEvents: "auto", padding: "0 24px" }}>
          <EditableText id={it.id} as="div" className="text-[28px] leading-snug" style={{ color: "#3D312A", display: "inline-block", maxWidth: "100%" }}>
            نص جديد
          </EditableText>
        </div>
      ))}
    </div>
  )
}

export const ADDED_IMAGES_KEY = "added-images"
// طبقة الصور المضافة (نفس فكرة AddedTexts): كل صورة تتثبت بموضعها الرأسي داخل الدعوة
export function AddedImages() {
  const { styles } = useEditMode()
  const items = parseAddedTexts((styles[ADDED_IMAGES_KEY] as any)?.text).filter((it) => !styles[it.id]?.deleted)
  if (!items.length) return null
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 0, zIndex: 44, pointerEvents: "none" }}>
      {items.map((it) => (
        <div key={it.id} style={{ position: "absolute", top: it.top, left: 0, right: 0, textAlign: "center", pointerEvents: "none" }}>
          <div style={{ display: "inline-block", pointerEvents: "auto", maxWidth: "100%" }}>
            <EditableImage id={it.id} src={(styles[it.id] as any)?.imageUrl || ""} style={{ maxWidth: "none", height: "auto", display: "block" }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export interface BackgroundSectionOption {
  id: string
  label: string
  // ترتيب الأقسام: لو orderKey موجود تظهر أزرار ▲ ▼ للقسم (movable) و🗑 للأقسام المضافة (removable)
  // وزر "➕ إضافة قسم". الترتيب يتخزن بـ styles[orderKey].text كـ JSON {order:[...], added:[...]}.
  orderKey?: string
  movable?: boolean
  removable?: boolean // قسم مضاف: حذف فعلي. غيره: الحذف = إخفاء (يتسترجع بزر 🚫)
  addable?: boolean // يظهر زر "➕ إضافة قسم جديد" (أقسام الصور المضافة)
}

export const SECTIONS_ORDER_KEY = "sections-order"

// يرتب أقسام القائمة القابلة للنقل حسب الترتيب المحفوظ، ويعلّمها movable. الباقي يبقى بمكانه.
const SECTION_KEYS = ["verse", "countdown", "savedate", "venue", "location", "rsvp", "wishes"]
// قيمة ترتيب (CSS order، رقم صحيح) للقسم الأصلي (copy=0) أو لنسخة منه. النسخة الجديدة بلا ترتيب محفوظ تجي بعد أصلها مباشرة.
export function sectionOrderValue(saved: string[], key: string, copy: number): number {
  const baseId = `bg-${key}-section`
  const id = copy ? `sec-${key}-${copy}--${baseId}` : baseId
  const i = saved.indexOf(id)
  if (i >= 0) return i * 100
  const bi = saved.indexOf(baseId)
  const baseVal = bi >= 0 ? bi * 100 : (1000 + Math.max(0, SECTION_KEYS.indexOf(key)) * 10) * 100
  return baseVal + copy
}

export function withSectionOrder(
  styles: Record<string, TextStyle> | undefined,
  items: BackgroundSectionOption[],
  movableIds: string[],
): BackgroundSectionOption[] {
  const saved = parseSectionOrder((styles?.[SECTIONS_ORDER_KEY] as any)?.text).order
  const mov: (BackgroundSectionOption & { _v: number })[] = []
  for (const x of items.filter((y) => movableIds.includes(y.id))) {
    const key = x.id.replace(/^bg-/, "").replace(/-section$/, "")
    mov.push({ ...x, movable: true, orderKey: SECTIONS_ORDER_KEY, _v: sectionOrderValue(saved, key, 0) })
    const n = Math.max(0, Math.min(5, (styles?.[`section-copies-${key}`] as any)?.copies || 0))
    for (let i = 1; i <= n; i++) {
      mov.push({
        id: `sec-${key}-${i}--${x.id}`,
        label: `${x.label} — نسخة ${i}`,
        movable: true,
        orderKey: SECTIONS_ORDER_KEY,
        _v: sectionOrderValue(saved, key, i),
      })
    }
  }
  mov.sort((p, q) => p._v - q._v)
  const rest = items.filter((x) => !movableIds.includes(x.id))
  return [...mov.map(({ _v, ...o }) => o), ...rest]
}

export function parseSectionOrder(raw: string | undefined): { order: string[]; added: string[] } {
  try {
    const j = JSON.parse(raw || "{}")
    return {
      order: Array.isArray(j.order) ? j.order.filter((x: any) => typeof x === "string") : [],
      added: Array.isArray(j.added) ? j.added.filter((x: any) => typeof x === "string") : [],
    }
  } catch {
    return { order: [], added: [] }
  }
}

export function BackgroundsMenu({ sections }: { sections: BackgroundSectionOption[] }) {
  const { editable, styles, selectedId, setSelectedId, updateStyle, resetStyle, addText, addImage, onUploadImage } = useEditMode()
  const [open, setOpen] = useState(false)
  const [imgBusy, setImgBusy] = useState(false)
  const sectionsKey = JSON.stringify(sections)
  const orderKey = sections.find((x) => x.orderKey)?.orderKey
  const canAdd = sections.some((x) => x.addable)
  // ترتيب الأقسام القابلة للنقل بالشكل الحالي (القائمة تجي مرتبة من القالب)
  const movableIds = sections.filter((x) => x.movable).map((x) => x.id)
  const saveOrder = (order: string[], added: string[]) =>
    orderKey && updateStyle(orderKey, { text: JSON.stringify({ order, added }) } as any)
  const curAdded = orderKey ? parseSectionOrder((styles[orderKey] as any)?.text).added : []
  const moveSection = (id: string, dir: -1 | 1) => {
    const i = movableIds.indexOf(id), j = i + dir
    if (i < 0 || j < 0 || j >= movableIds.length) return
    const next = [...movableIds]
    ;[next[i], next[j]] = [next[j], next[i]]
    saveOrder(next, curAdded)
  }
  const addSection = () => {
    const id = `bg-glass-sec-x${Date.now().toString(36)}`
    saveOrder([...movableIds, id], [...curAdded, id])
    setSelectedId(id)
    setOpen(false)
  }
  const removeSection = (id: string) => {
    saveOrder(movableIds.filter((x) => x !== id), curAdded.filter((x) => x !== id))
    resetStyle(id)
  }
  useEffect(() => {
    if (IN_DESIGN_FRAME) window.parent.postMessage({ type: "design-sections", sections }, window.location.origin)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionsKey])

  if (IN_DESIGN_FRAME) return null
  if (!editable || sections.length === 0) return null

  return (
    <div
      style={{
        position: "fixed",
        bottom: 16,
        insetInlineStart: 16,
        zIndex: 530,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
      }}
    >
      {open && (
        <div
          style={{
            marginBottom: 8,
            background: "#15100E",
            border: "1px solid #3A2A1E",
            borderRadius: 12,
            padding: 6,
            display: "flex",
            flexDirection: "column",
            gap: 3,
            maxHeight: "72vh",
            overflowY: "auto",
            minWidth: 280,
            boxShadow: "0 12px 30px rgba(0,0,0,.4)",
          }}
        >
          {addText && (
            <button
              onClick={() => { addText(); setOpen(false) }}
              style={{ margin: "2px 0 6px", padding: "9px 10px", borderRadius: 8, border: "1px solid #B8862F", background: "rgba(184,134,47,.2)", color: "#F1D989", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
            >
              ✍️ إضافة نص جديد (بمكان نظرك الحالي)
            </button>
          )}
          {addImage && onUploadImage && (
            <label
              style={{ display: "block", textAlign: "center", margin: "2px 0 6px", padding: "9px 10px", borderRadius: 8, border: "1px solid #B8862F", background: "rgba(184,134,47,.2)", color: "#F1D989", fontSize: 12, fontWeight: 700, cursor: imgBusy ? "wait" : "pointer", opacity: imgBusy ? 0.6 : 1 }}
            >
              {imgBusy ? "جاري رفع الصورة..." : "🖼 إضافة صورة / PNG (بمكان نظرك الحالي)"}
              <input
                type="file"
                accept="image/*"
                disabled={imgBusy}
                style={{ display: "none" }}
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ""
                  if (!file) return
                  setImgBusy(true)
                  try {
                    const url = await onUploadImage(file)
                    addImage(url)
                    setOpen(false)
                  } catch (err: any) {
                    alert(err?.message || "تعذّر رفع الصورة")
                  } finally {
                    setImgBusy(false)
                  }
                }}
              />
            </label>
          )}
          {(orderKey ? [...sections.filter((x) => x.movable), ...sections.filter((x) => !x.movable)] : sections).map((s, rowIdx, all) => {
            const isHidden = !!styles[s.id]?.hidden
            const firstMovable = !!orderKey && s.movable && rowIdx === 0
            const firstOther = !!orderKey && !s.movable && (rowIdx === 0 || !!all[rowIdx - 1].movable)
            return (
              <Fragment key={s.id}>
              {firstMovable && (
                <div style={{ color: "#B8862F", fontSize: 11, fontWeight: 700, padding: "4px 6px 2px", fontFamily: "system-ui, sans-serif" }}>📑 الأقسام — رتّبيها بالأسهم ▲ ▼</div>
              )}
              {firstOther && (
                <>
                  {canAdd && (
                    <button onClick={addSection}
                      style={{ margin: "4px 0", padding: "8px 10px", borderRadius: 8, border: "1px dashed #B8862F", background: "rgba(184,134,47,.1)", color: "#F1D989", fontSize: 12, cursor: "pointer" }}>
                      ➕ إضافة قسم جديد (ارفعي صورته)
                    </button>
                  )}
                  <div style={{ color: "#B8862F", fontSize: 11, fontWeight: 700, padding: "6px 6px 2px", fontFamily: "system-ui, sans-serif" }}>🪟 البطاقات والعناصر</div>
                </>
              )}
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  onClick={() => {
                    setSelectedId(s.id)
                    setOpen(false)
                  }}
                  style={{
                    flex: 1,
                    textAlign: "start",
                    padding: "7px 10px",
                    borderRadius: 8,
                    border: selectedId === s.id ? "1px solid #B8862F" : "1px solid transparent",
                    background: selectedId === s.id ? "rgba(184,134,47,.18)" : "transparent",
                    color: isHidden ? "#8C7A6B" : "#F1D989",
                    fontSize: 12,
                    fontFamily: "system-ui, sans-serif",
                    cursor: "pointer",
                    textDecoration: isHidden ? "line-through" : "none",
                  }}
                >
                  {s.label}
                </button>
                {s.movable && (
                  <>
                    <button onClick={(e) => { e.stopPropagation(); moveSection(s.id, -1) }} title="نقل لفوق"
                      style={{ flexShrink: 0, width: 26, height: 26, borderRadius: "50%", border: "1px solid #3A2A1E", background: "transparent", color: "#F1D989", fontSize: 11, cursor: "pointer" }}>▲</button>
                    <button onClick={(e) => { e.stopPropagation(); moveSection(s.id, 1) }} title="نقل لتحت"
                      style={{ flexShrink: 0, width: 26, height: 26, borderRadius: "50%", border: "1px solid #3A2A1E", background: "transparent", color: "#F1D989", fontSize: 11, cursor: "pointer" }}>▼</button>
                  </>
                )}
                {s.movable && (s.removable || !isHidden) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      if (s.removable) removeSection(s.id)
                      else updateStyle(s.id, { hidden: true })
                    }}
                    title={s.removable ? "حذف هذا القسم" : "حذف القسم (تقدرين ترجعينه بزر 🚫)"}
                    style={{ flexShrink: 0, width: 26, height: 26, borderRadius: "50%", border: "1px solid #7a2b2b", background: "transparent", color: "#ff9a9a", fontSize: 12, cursor: "pointer" }}>🗑</button>
                )}
                {/* تشغيل/إطفاء سريع بدون فتح اللوحة الجانبية */}
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    updateStyle(s.id, { hidden: !isHidden })
                  }}
                  title={isHidden ? "إظهار القسم" : "إخفاء القسم"}
                  style={{
                    flexShrink: 0,
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    border: isHidden ? "1px solid #B8862F" : "1px solid #3A2A1E",
                    background: isHidden ? "rgba(184,134,47,.18)" : "transparent",
                    color: "#F1D989",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {isHidden ? "🚫" : "👁"}
                </button>
              </div>
              </Fragment>
            )
          })}
          {canAdd && !sections.some((x) => !x.movable) && (
            <button onClick={addSection}
              style={{ marginTop: 4, padding: "8px 10px", borderRadius: 8, border: "1px dashed #B8862F", background: "rgba(184,134,47,.1)", color: "#F1D989", fontSize: 12, cursor: "pointer" }}>
              ➕ إضافة قسم جديد (ارفعي صورته)
            </button>
          )}
        </div>
      )}
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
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
        🎨 الخلفيات
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// TransitionsMenu — قائمة سريعة للتحكم بمدة/سرعة أي "انتقال تلاشي" بالصفحة
// (مثل تلاشي ظهور النصوص بعد فتح الدعوة). كل عنصر انتقال له id مستقل
// يُخزَّن ضبطه (duration + easing) بنفس نظام styles العام، فينحفظ وينحمّل
// تلقائياً زي أي تعديل ثاني بدون أي تخزين إضافي.
// ---------------------------------------------------------------------------

export interface TransitionOption {
  id: string
  label: string
  defaultDuration?: number // ms — لو ما فيه قيمة محفوظة بعد
  // اختياري: تمرّرها لو تبي زر "جرّب الآن" يعيد تشغيل الانتقال فعلياً
  // بالمعاينة (بنفس المدة/السرعة الحالية) بدل ما يبقى بس سلايدر بدون
  // نتيجة مرئية فورية.
  onPreview?: () => void
}

const EASING_OPTIONS: {
  value: NonNullable<TextStyle["easing"]>
  label: string
}[] = [
  { value: "linear", label: "ثابتة" },
  { value: "ease", label: "طبيعية" },
  { value: "ease-in", label: "بطيئة البداية" },
  { value: "ease-out", label: "بطيئة النهاية" },
  { value: "ease-in-out", label: "بطيئة الطرفين" },
]

export function TransitionsMenu({ items }: { items: TransitionOption[] }) {
  const { editable, styles, updateStyle } = useEditMode()
  const [open, setOpen] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(items[0]?.id ?? null)

  if (!editable || items.length === 0) return null

  const active = items.find((i) => i.id === activeId) || items[0]
  const st = styles[active.id] || {}
  const duration = st.duration ?? active.defaultDuration ?? 1000
  const easing = st.easing || "ease"

  return (
    <div
      style={{
        position: "fixed",
        bottom: 16,
        insetInlineStart: 150,
        zIndex: 530,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
      }}
    >
      {open && (
        <div
          style={{
            marginBottom: 8,
            background: "#15100E",
            border: "1px solid #3A2A1E",
            borderRadius: 12,
            padding: 14,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            minWidth: 240,
            boxShadow: "0 12px 30px rgba(0,0,0,.4)",
          }}
        >
          {items.length > 1 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {items.map((it) => (
                <button
                  key={it.id}
                  onClick={() => setActiveId(it.id)}
                  style={{
                    textAlign: "start",
                    padding: "6px 10px",
                    borderRadius: 8,
                    border:
                      activeId === it.id
                        ? "1px solid #B8862F"
                        : "1px solid transparent",
                    background:
                      activeId === it.id
                        ? "rgba(184,134,47,.18)"
                        : "transparent",
                    color: "#F1D989",
                    fontSize: 12,
                    fontFamily: "system-ui, sans-serif",
                    cursor: "pointer",
                  }}
                >
                  {it.label}
                </button>
              ))}
            </div>
          )}

          <div>
            <label
              style={{
                color: "#F1D989",
                fontSize: 11,
                fontFamily: "system-ui, sans-serif",
                display: "flex",
                justifyContent: "space-between",
                marginBottom: 4,
              }}
            >
              <span>مدة التلاشي</span>
              <span>{(duration / 1000).toFixed(1)} ثانية</span>
            </label>
            <input
              type="range"
              min={200}
              max={3000}
              step={100}
              value={duration}
              onChange={(e) =>
                updateStyle(active.id, { duration: Number(e.target.value) })
              }
              style={{ width: "100%" }}
            />
          </div>

          <div>
            <label
              style={{
                color: "#F1D989",
                fontSize: 11,
                fontFamily: "system-ui, sans-serif",
                display: "block",
                marginBottom: 6,
              }}
            >
              سرعة الحركة
            </label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
              {EASING_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => updateStyle(active.id, { easing: opt.value })}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 999,
                    fontSize: 11,
                    fontFamily: "system-ui, sans-serif",
                    border:
                      easing === opt.value
                        ? "1px solid #B8862F"
                        : "1px solid rgba(255,255,255,.15)",
                    background:
                      easing === opt.value
                        ? "rgba(184,134,47,.25)"
                        : "transparent",
                    color: "#F1D989",
                    cursor: "pointer",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {active.onPreview && (
            <button
              onClick={active.onPreview}
              style={{
                padding: "9px 12px",
                borderRadius: 10,
                border: "1px solid #B8862F",
                background: "rgba(184,134,47,.18)",
                color: "#F1D989",
                fontSize: 12,
                fontWeight: 700,
                fontFamily: "system-ui, sans-serif",
                cursor: "pointer",
              }}
            >
              ▶ جرّب الآن
            </button>
          )}
        </div>
      )}
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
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
        ⏱️ الانتقالات
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// ZoomControls — شريط تحكم بالزوم (اختياري، للعرض بالمحرر فقط)
// ---------------------------------------------------------------------------

export function ZoomControls() {
  const { zoom, setZoom } = useEditMode()
  const percent = Math.round(zoom * 100)
  const btn: React.CSSProperties = {
    width: 28, height: 28, borderRadius: "50%", border: "none",
    background: "transparent", color: "#fff", fontSize: 14, cursor: "pointer",
  }
  return (
    <div
      style={{
        position: "fixed", bottom: 16, insetInlineStart: "50%", transform: "translateX(-50%)",
        display: "flex", alignItems: "center", gap: 4, background: "rgba(0,0,0,.6)",
        border: "1px solid rgba(255,255,255,.2)", borderRadius: 999, padding: 6, zIndex: 530,
      }}
    >
      <button style={btn} disabled={zoom <= MIN_ZOOM} onClick={() => setZoom(zoom - 0.1)}>−</button>
      <span style={{ color: "#fff", fontSize: 11, minWidth: 40, textAlign: "center" }}>{percent}%</span>
      <button style={btn} disabled={zoom >= MAX_ZOOM} onClick={() => setZoom(zoom + 0.1)}>+</button>
    </div>
  )
}


// ---------------------------------------------------------------------------
// DuplicableSection — يلفّ قسم ويسمح بتكراره من التصميم المباشر. الأصل يبقى
// بمعرّفاته كما هي (بدون أي تغيير بالبيانات المحفوظة)، وكل نسخة تشتغل
// بمعرّفات ببادئة خاصة فتتعدّل باستقلال. للأقسام اللي بدون حالة خاصة فقط
// (مو نموذج تأكيد الحضور).
// ---------------------------------------------------------------------------
export function DuplicableSection({ sectionKey, children }: { sectionKey: string; children: ReactNode }) {
  const { editable, styles, setSectionCopies } = useEditMode()
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const copies = Math.max(0, Math.min(5, styles[`section-copies-${sectionKey}`]?.copies || 0))
  const parentPrefix = useContext(IdPrefixContext)

  const bar = (label: string, onClick: () => void, danger = false) => (
    <div style={{ display: "flex", justifyContent: "center", padding: "6px 0", background: "#fefcf8" }}>
      <button
        type="button"
        onClick={onClick}
        style={{
          padding: "6px 16px",
          borderRadius: 999,
          fontSize: 12,
          fontWeight: 700,
          cursor: "pointer",
          border: `1px solid ${danger ? "#dc2626" : "#B8862F"}`,
          color: danger ? "#dc2626" : "#8a5f14",
          background: "#fff",
        }}
      >
        {label}
      </button>
    </div>
  )

  const add = (emptyCopy = false) => {
    const ids = Array.from(wrapRef.current?.querySelectorAll<HTMLElement>("[data-editable-id]") || [])
      .map((el) => el.getAttribute("data-editable-id") || "")
      .filter(Boolean)
    setSectionCopies(sectionKey, copies + 1, ids, emptyCopy)
  }

  // ترتيب الأقسام (من 🎨 الخلفيات): الحاوية flex عمودي، وكل قسم (والنسخ) له ترتيبه المستقل
  const savedOrder = parseSectionOrder((styles[SECTIONS_ORDER_KEY] as any)?.text).order
  return (
    <>
      <div style={{ order: sectionOrderValue(savedOrder, sectionKey, 0) }}>
        <div ref={wrapRef} style={{ display: "contents" }}>
          {children}
        </div>
        {editable && copies < 5 && (
          <div style={{ display: "flex", justifyContent: "center", gap: 8, padding: "6px 0", background: "#fefcf8", flexWrap: "wrap" }}>
            {[
              { label: "➕ تكرار القسم فاضي (نفس القياس)", fn: () => add(true) },
              { label: "➕ تكرار بالمحتويات", fn: () => add(false) },
            ].map((b) => (
              <button key={b.label} type="button" onClick={b.fn}
                style={{ padding: "6px 14px", borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: "pointer", border: "1px solid #B8862F", color: "#8a5f14", background: "#fff" }}>
                {b.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {Array.from({ length: copies }, (_, idx) => (
        <div key={idx} style={{ order: sectionOrderValue(savedOrder, sectionKey, idx + 1) }}>
          <IdPrefixContext.Provider value={`${parentPrefix}sec-${sectionKey}-${idx + 1}--`}>
            {children}
            {editable && idx === copies - 1 && bar("🗑 حذف آخر نسخة من القسم", () => setSectionCopies(sectionKey, copies - 1), true)}
          </IdPrefixContext.Provider>
        </div>
      ))}
    </>
  )
}


// لوحة تعديل بطاقة الباركود: إطار + خلفية + (نص/خط/لون/حجم) لكل سطر. تتخزن بـ textStyles["qr-checkin"].
function QrCardPanel({
  styles, updateStyle, customFonts, S,
}: {
  styles: Record<string, TextStyle>
  updateStyle: (id: string, patch: Partial<TextStyle>) => void
  customFonts: CustomFontOption[]
  S: { row: React.CSSProperties; label: React.CSSProperties; input: React.CSSProperties; btn: React.CSSProperties }
}) {
  const cur: any = styles["qr-checkin"] || {}
  const q = qrCardConfig({ textStyles: { "qr-checkin": cur } })
  let raw: any = {}
  try { raw = cur.text ? JSON.parse(cur.text) : {} } catch {}
  const setF = (k: string, patch: Record<string, any>) => {
    const old = raw[k] && typeof raw[k] === "object" ? raw[k] : { t: raw[k] }
    const merged: any = { ...old, ...patch }
    for (const key of Object.keys(merged)) if (merged[key] === undefined || merged[key] === "") delete merged[key]
    const all: any = { ...raw }
    if (Object.keys(merged).length) all[k] = merged
    else delete all[k]
    updateStyle("qr-checkin", { text: Object.keys(all).length ? JSON.stringify(all) : undefined })
  }
  const FONTS = [
    ...FONT_OPTIONS.filter((f) => f.family !== "inherit"),
    { label: "تجوال", family: "Tajawal" },
    { label: "أميري", family: "Amiri" },
    { label: "عارف رقعة", family: "Aref Ruqaa" },
  ]
  const colorInput = (value: string, onChange: (v: string) => void) => (
    <input
      type="color"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{ width: 40, height: 30, padding: 0, border: "1px solid #3A2A1E", borderRadius: 8, background: "none", cursor: "pointer" }}
    />
  )
  return (
    <div style={S.row}>
      <label style={{ ...S.label, fontSize: 13, opacity: 1 }}>بطاقة الباركود</label>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
        <span style={{ fontSize: 12, minWidth: 100 }}>لون الإطار الذهبي</span>
        {colorInput(q.color, (v) => updateStyle("qr-checkin", { color: v }))}
        <button style={S.btn} onClick={() => updateStyle("qr-checkin", { color: undefined })}>افتراضي</button>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
        <span style={{ fontSize: 12, minWidth: 100 }}>لون خلفية البطاقة</span>
        {colorInput(q.bg, (v) => updateStyle("qr-checkin", { bgColor: v }))}
        <button style={S.btn} onClick={() => updateStyle("qr-checkin", { bgColor: undefined })}>افتراضي</button>
      </div>
      {QR_FIELDS.map((d) => {
        const v = q.f[d.k]
        const o = raw[d.k] && typeof raw[d.k] === "object" ? raw[d.k] : {}
        const changed = !!(v.text || o.color || o.font || o.size || o.bg)
        return (
          <div key={d.k} style={{ borderTop: "1px solid #3A2A1E", paddingTop: 10, marginTop: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}>
              <span>{d.label}</span>
              {changed && (
                <span style={{ textDecoration: "underline", cursor: "pointer", fontWeight: 400, fontSize: 11 }} onClick={() => setF(d.k, { t: undefined, color: undefined, font: undefined, fontUrl: undefined, size: undefined, bg: undefined })}>
                  رجوع للافتراضي
                </span>
              )}
            </div>
            {d.hasText && (
              <input style={{ ...S.input, marginTop: 6 }} placeholder={d.ph} value={v.text} onChange={(e) => setF(d.k, { t: e.target.value })} />
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
              <span style={{ fontSize: 11, minWidth: 44 }}>الخط</span>
              <select
                style={{ ...S.input, flex: 1 }}
                value={v.font}
                onChange={(e) => {
                  const fam = e.target.value
                  const cm = customFonts.find((f) => f.name === fam)
                  setF(d.k, { font: fam || undefined, fontUrl: cm?.url })
                }}
              >
                <option value="">افتراضي</option>
                {FONTS.map((f) => (
                  <option key={f.family} value={f.family}>{f.label}</option>
                ))}
                {customFonts.length > 0 && (
                  <optgroup label="خطوط مضافة">
                    {customFonts.map((f) => (
                      <option key={f.name} value={f.name}>{f.name}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            {d.bg && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                <span style={{ fontSize: 11, minWidth: 44 }}>الخلفية</span>
                {colorInput(v.bg, (c) => setF(d.k, { bg: c }))}
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
              <span style={{ fontSize: 11, minWidth: 44 }}>{d.bg ? "الكلمة" : "اللون"}</span>
              {colorInput(v.color, (c) => setF(d.k, { color: c }))}
              <span style={{ fontSize: 11, minWidth: 36, marginInlineStart: 6 }}>الحجم {v.size}</span>
              <input type="range" min={d.size[0]} max={d.size[1]} value={v.size} onChange={(e) => setF(d.k, { size: Number(e.target.value) })} style={{ flex: 1 }} />
            </div>
          </div>
        )
      })}
      <div style={{ fontSize: 10, color: "#8C7A6B", marginTop: 10 }}>الخانة الفاضية = النص الافتراضي. اسم الضيف والباركود يتغيرون تلقائياً لكل ضيف.</div>
    </div>
  )
}
