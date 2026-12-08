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
    : PETAL_STAGES.map((o) => o.id) // الافتراضي: كل المراحل
  const url = typeof st.videoUrl === "string" ? st.videoUrl.trim() : ""
  return {
    on: !!st.hidden,
    src: url || BUTTERFLY_VIDEO, // مقطع خلفيته سودا من عندها، أو الفراشات الافتراضية
    custom: !!url,
    color: first || "", // فاضي = أبيض أصلي
    speed: Math.max(25, Math.min(300, Number(st.size) || 100)),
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

export function PetalsOverlay({
  src = BUTTERFLY_VIDEO, color, speed, visible = true, fade = 2, delay = 0,
}: { src?: string; color: string; speed: number; visible?: boolean; fade?: number; delay?: number }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const v = ref.current
    if (v) { v.muted = true; v.playbackRate = speed / 100 }
  }, [speed])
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
  }, [visible, fade])
  return (
    <div
      aria-hidden
      style={{
        position: "absolute", inset: 0, pointerEvents: "none", zIndex: 55, mixBlendMode: "screen", overflow: "hidden",
        opacity: shown ? 1 : 0,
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
        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
      />
      {color && <div style={{ position: "absolute", inset: 0, background: color, mixBlendMode: "multiply" }} />}
    </div>
  )
}
