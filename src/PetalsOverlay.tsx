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
// فنعرضه على كانفس ونمزج كل فريمين
