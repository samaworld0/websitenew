import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import type { Invitation } from "./types"

// فراشات متوهجة (فيديو) فوق الدعوة — تشغيل/إيقاف + لون اختياري + سرعة + المراحل اللي تظهر فيها.
// يتخزن بـ textStyles["petals-fx"]: videoUrl = مقطع خلفيته سودا ترفعه بنفسها (فاضي = الفراشات الافتراضية)، hidden=true يعني مفعّل، text = لون واحد (فاضي = الأبيض الأصلي)،
// size = السرعة بالمئة (100 = عادي)، stages = المراحل. بدون تغيير بقاعدة البيانات.
// الفيديو خلفيته سودا ويندمج بنمط screen فيختفي الأسود وتبقى الفراشات بوهجها.

export const BUTTERFLY_VIDEO = "/fx/butterflies.mp4"

export type PetalStage = "start" | "video" | "hero" | "rest"
export const PETAL_STAGES: { id: PetalStage; label: string }[] = [
  { id: "start", label: "شاشة «اضغط لفتح الدعوة»" },
  { id: "video", label: "فيديو الفتح" },
  { id: "hero", label: "القسم الأول" },
  { id: "rest", label: "باقي الدعوة" },
]

export function petalsConfig(inv: Pick<Invitation, "textStyles">) {
  const st: any = inv.textStyles?.["petals-fx"] || {}
  const first = String(st.text || "").split(",").map((c) => c.trim()).find((c) => /^#[0-9a-f]{6}$/i.test(c))
  const stages: PetalStage[] = Array.isArray(st.stages)
    ? st.stages.filter((x: any) => PETAL_STAGES.some((o) => o.id === x))
    : PETAL_STAGES.map((o) => o.id).filter((id) => id !== "rest") // الافتراضي: الفراشات بحدود القسم الأول فقط (ما تنزل لباقي الدعوة)
  const url = typeof st.videoUrl === "string" ? st.videoUrl.trim() : ""
  return {
    on: !!st.hidden,
    src: url || BUTTERFLY_VIDEO, // مقطع خلفيته سودا من عندها، أو الفراشات الافتراضية
    custom: !!url,
    color: first || "", // فاضي = أبيض أصلي
    speed: Math.max(10, Math.min(300, Number(st.size) || 100)),
    opacity: Math.max(5, Math.min(100, st.opacity === undefined || st.opacity === "" ? 100 : Number(st.opacity) || 100)), // شفافية المقطع %
    fade: Math.max(0, Math.min(8, st.fade === undefined || st.fade === "" ? 2 : Number(st.fade) || 0)), // مدة الظهور التدريجي بالثواني
    delay: Math.max(0, Math.min(15, Number(st.delay) || 0)), // تأخير قبل ما تبدأ تظهر بالثواني
    stages,
  }
}

// ---- مرحلة الدعوة الحالية (القوالب والفتح تكتبها، والطبقة تقرأها) ----
// body = مرحلة القالب نفسه، overlay = مرحلة طبقة الفتح (زجاجي/باب فوق قالب ثاني) وتغلب على body.
export type OpenPhase = "start" | "video" | "open"
const phaseState: { body: OpenPhase; overlay: OpenPhase | null } = { body: "open", overlay: null }
const phaseSubs = new Set<() => void>()
let phaseSnap: OpenPhase = "open"
const recompute = () => {
  const next = phaseState.overlay ?? phaseState.body
  if (next !== phaseSnap) {
    phaseSnap = next
    phaseSubs.forEach((f) => f())
  }
}
export function setOpenPhase(layer: "body" | "overlay", p: OpenPhase | null) {
  if (layer === "body") phaseState.body = p ?? "open"
  else phaseState.overlay = p
  recompute()
}
export function useOpenPhase(): OpenPhase {
  return useSyncExternalStore(
    (f) => { phaseSubs.add(f); return () => phaseSubs.delete(f) },
    () => phaseSnap,
    () => "open" as OpenPhase,
  )
}

// لما السرعة أقل من 100% الفيديو العادي يعرض كل فريم أطول فيطلع متقطع (كأنه فريمات ناقصة).
// فنعرضه على كانفس ونمزج كل فريمين متتاليين بنعومة بسرعة شاشتك (60 مرة بالثانية) فتطلع الحركة سلسة.
const HAS_RVFC = typeof HTMLVideoElement !== "undefined" && "requestVideoFrameCallback" in HTMLVideoElement.prototype

export function PetalsOverlay({
  src = BUTTERFLY_VIDEO, color, speed, visible = true, fade = 2, delay = 0, opacity = 100, follow = false,
}: { src?: string; color: string; speed: number; visible?: boolean; fade?: number; delay?: number; opacity?: number; follow?: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLVideoElement>(null)
  const cvRef = useRef<HTMLCanvasElement>(null)
  const [shown, setShown] = useState(false)
  // الطبقة تنشال كلياً من الصفحة بعد ما تخلص مرحلتها (بدل ما تبقى شفافة بملء الشاشة)،
  // لأن بعض الجوالات تظل تعاملها كطبقة نشطة وتتعثر معها اللمسات والسكرول.
  const [keep, setKeep] = useState(visible)
  useEffect(() => {
    if (visible) { setKeep(true); return }
    const t = window.setTimeout(() => setKeep(false), Math.min(fade, 1.2) * 1000 + 300)
    return () => window.clearTimeout(t)
  }, [visible, fade])
  const alive = visible || keep
  const smooth = HAS_RVFC && speed < 99
  useEffect(() => {
    const v = ref.current
    if (v) { v.muted = true; v.playbackRate = speed / 100 }
  }, [speed, smooth])
  // الدخول: نبدأ المقطع من أوله ونخلي الظهور تدريجي (بعد التأخير) بدل ما تطلع فجأة.
  // الخروج: اختفاء ناعم أسرع شوي، ونوقف الفيديو بعده لتوفير البطارية.
  useEffect(() => {
    const v = ref.current
    if (!visible) {
      setShown(false)
      const t = window.setTimeout(() => ref.current?.pause(), Math.min(fade, 1.2) * 1000 + 100)
      return () => window.clearTimeout(t)
    }
    if (v && v.paused) { try { v.currentTime = 0 } catch {} }
    v?.play().catch(() => {})
    const r = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(r)
  }, [visible, fade, alive])

  // مزج الفريمات للسرعة البطيئة
  useEffect(() => {
    if (!smooth) return
    const v = ref.current, cv = cvRef.current
    if (!v || !cv) return
    const g = cv.getContext("2d")!
    const mk = () => { const c = document.createElement("canvas"); c.width = 1; c.height = 1; return c }
    let prev = mk(), cur = mk()
    let have = 0 // كم فريم وصل
    let tCur = performance.now(), dur = 66, lastMT = -1
    let raf = 0, vfc = 0
    const onFrame = (_now: number, meta: any) => {
      const mt = meta?.mediaTime ?? v.currentTime
      if (lastMT >= 0 && mt > lastMT && mt - lastMT < 0.5) dur = Math.max(16, ((mt - lastMT) * 1000) / Math.max(0.05, v.playbackRate))
      lastMT = mt
      const vw = v.videoWidth, vh = v.videoHeight
      if (vw && vh) {
        const k = Math.min(1, 540 / vw)
        const w = Math.round(vw * k), h = Math.round(vh * k)
        const t = prev; prev = cur; cur = t
        if (cur.width !== w || cur.height !== h) { cur.width = w; cur.height = h }
        cur.getContext("2d")!.drawImage(v, 0, 0, w, h)
        if (prev.width < 4) { prev.width = w; prev.height = h }
        tCur = performance.now()
        have++
      }
      vfc = (v as any).requestVideoFrameCallback(onFrame)
    }
    vfc = (v as any).requestVideoFrameCallback(onFrame)
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const draw = () => {
      raf = requestAnimationFrame(draw)
      if (have < 1) return
      const r = cv.getBoundingClientRect()
      const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr))
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
      const a = Math.min(1, (performance.now() - tCur) / dur)
      g.clearRect(0, 0, W, H)
      const put = (img: HTMLCanvasElement, al: number) => {
        if (img.width < 4) return
        const sc = Math.max(W / img.width, H / img.height) // نفس cover
        const dw = img.width * sc, dh = img.height * sc
        g.globalAlpha = al
        g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh)
      }
      if (have > 1) put(prev, 1)
      put(cur, have > 1 ? a : 1)
      g.globalAlpha = 1
    }
    raf = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(raf); try { (v as any).cancelVideoFrameCallback(vfc) } catch {} }
  }, [smooth, src, alive])

  // وضع "بحدود القسم الأول": الطبقة تاخذ ارتفاع القسم الأول فقط وتتحرك مع السكرول، فتطلع معه ولا تنزل لباقي الدعوة
  useEffect(() => {
    const w = wrapRef.current
    const root = w?.parentElement
    if (!w || !root || !follow) return
    let scroller: HTMLElement | null = null
    const heroEl = () =>
      scroller &&
      ((scroller.querySelector('[data-editable-id$="bg-hero-section"]') ||
        scroller.querySelector('[data-editable-id^="bg-glass-sec-"]') ||
        scroller.querySelector('[data-editable-id="bg-glass-card-hero"]')) as HTMLElement | null)
    const update = () => {
      if (!scroller || !scroller.isConnected) scroller = root.querySelector<HTMLElement>(".royal-scroll, .glass-scroll")
      if (!scroller) return
      const st = scroller.scrollTop
      const el = heroEl()
      let h = scroller.clientHeight
      if (el) {
        const b = el.getBoundingClientRect().bottom - scroller.getBoundingClientRect().top + st
        if (b > 40) h = b
      }
      w.style.bottom = "auto"
      w.style.height = `${Math.round(h)}px`
      w.style.transform = `translate3d(0,${-st}px,0)`
    }
    update()
    const onScroll = () => update()
    root.addEventListener("scroll", onScroll, true)
    const iv = window.setInterval(update, 400) // الصور والخطوط ممكن تغيّر ارتفاع القسم بعد التحميل
    window.addEventListener("resize", update)
    return () => {
      root.removeEventListener("scroll", onScroll, true)
      window.clearInterval(iv)
      window.removeEventListener("resize", update)
      w.style.bottom = ""
      w.style.height = ""
      w.style.transform = ""
    }
  }, [follow, alive])

  if (!alive) return null
  const base = { width: "100%", height: "100%", display: "block" } as const
  return (
    <div
      ref={wrapRef}
      aria-hidden
      style={{
        position: "absolute", inset: 0, pointerEvents: "none", zIndex: 55, mixBlendMode: "screen", overflow: "hidden",
        opacity: shown ? opacity / 100 : 0,
        transition: shown ? `opacity ${fade}s ease-in-out ${delay}s` : `opacity ${Math.min(fade, 1.2)}s ease-in-out 0s`,
      }}
    >
      <video
        ref={ref}
        src={src}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        style={{ ...base, objectFit: "cover", position: "absolute", inset: 0, opacity: smooth ? 0 : 1 }}
      />
      {smooth && <canvas ref={cvRef} style={{ ...base, position: "absolute", inset: 0 }} />}
      {color && <div style={{ position: "absolute", inset: 0, background: color, mixBlendMode: "multiply" }} />}
    </div>
  )
}
