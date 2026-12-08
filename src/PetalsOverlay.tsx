import { useEffect, useRef, useSyncExternalStore } from "react"
import type { Invitation } from "./types"

// ورق ورد وفراشات تنزل فوق الدعوة — تشغيل/إيقاف + نوع + ألوان + سرعة + المراحل اللي يظهر فيها.
// يتخزن بـ textStyles["petals-fx"]: hidden=true يعني مفعّل، kind = النوع، text = الألوان مفصولة بفاصلة
// (فاضي = ألوان النوع الافتراضية)، size = السرعة بالمئة (100 = عادي)، stages = المراحل. بدون تغيير بقاعدة البيانات.

export type PetalKind = "classic" | "blossom" | "crimson" | "glossy" | "butterfly"

export const PETAL_KINDS: { id: PetalKind; label: string; colors: string[] }[] = [
  { id: "classic", label: "🌸 ورد وردي (الأصلي)", colors: ["#b3123b", "#e8467c", "#f07aa0", "#f8b4c8", "#d9456b"] },
  { id: "blossom", label: "🌷 ورد صغير ناعم (كثيف)", colors: ["#f06d97", "#f7a1bd", "#ec4f84"] },
  { id: "crimson", label: "🌹 جوري أحمر داكن", colors: ["#c8102e", "#a30f2a", "#d81e3c"] },
  { id: "glossy", label: "💮 ورق ورد كبير لامع", colors: ["#e81e4d", "#ff4d5e", "#ff6a4d"] },
  { id: "butterfly", label: "🦋 فراشات (ألوان مائية)", colors: ["#5b8fe0", "#8fb4f0", "#3f6fc4"] },
]
export const PETAL_DEFAULT_COLORS = PETAL_KINDS[0].colors
export const kindDefaults = (k: PetalKind) => (PETAL_KINDS.find((x) => x.id === k) || PETAL_KINDS[0]).colors

export type PetalStage = "start" | "video" | "hero" | "rest"
export const PETAL_STAGES: { id: PetalStage; label: string }[] = [
  { id: "start", label: "شاشة «اضغط لفتح الدعوة»" },
  { id: "video", label: "فيديو الفتح" },
  { id: "hero", label: "القسم الأول" },
  { id: "rest", label: "باقي الدعوة" },
]

export function petalsConfig(inv: Pick<Invitation, "textStyles">) {
  const st: any = inv.textStyles?.["petals-fx"] || {}
  const kind: PetalKind = PETAL_KINDS.some((k) => k.id === st.kind) ? st.kind : "classic"
  const custom = String(st.text || "")
    .split(",")
    .map((c) => c.trim())
    .filter((c) => /^#[0-9a-f]{3,8}$/i.test(c))
  const stages: PetalStage[] = Array.isArray(st.stages)
    ? st.stages.filter((x: any) => PETAL_STAGES.some((o) => o.id === x))
    : PETAL_STAGES.map((o) => o.id) // الافتراضي: كل المراحل
  return {
    on: !!st.hidden,
    kind,
    custom: custom.length > 0,
    colors: custom.length ? custom : kindDefaults(kind),
    speed: Math.max(10, Math.min(400, Number(st.size) || 100)),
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

// ---------------------------------------------------------------------------
type RGB = [number, number, number]
function parseHex(h: string): RGB {
  let x = h.replace("#", "")
  if (x.length === 3 || x.length === 4) x = x.split("").map((c) => c + c).join("")
  const n = parseInt(x.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const rgba = (c: RGB, a: number) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`
const WHITE: RGB = [255, 255, 255]

type Petal = {
  x: number; y: number; s: number; vy: number; amp: number; ph: number; fq: number
  rot: number; vr: number; flip: number; vf: number; c: number; wd: number; tone: number
  vx: number
  // للفراشات: هدفها بالشاشة وحالتها (0 تدخل، 1 ترفرف بمكانها، 2 تطلع)
  tx?: number; ty?: number; st?: number; t?: number; svx?: number; svy?: number; slot?: number; seed?: number
}

type Spec = {
  n: number
  size: [number, number]
  vy: [number, number]
  amp: [number, number]
  vr: [number, number]
  vf: [number, number]
  draw: (g: CanvasRenderingContext2D, p: Petal, col: RGB, time: number) => void
}

// ===== الأشكال =====
// الأصلي: ورقة وردة بتدرّج ولمعة وعروق وحافة ملتفّة
const drawClassic = (g: CanvasRenderingContext2D, p: Petal, col: RGB) => {
  const cs = Math.cos(p.flip)
  const face = Math.abs(cs)
  const L = p.s * 1.15
  const W = p.s * 1.05 * p.wd
  const base = p.tone >= 0 ? mix(col, WHITE, p.tone) : mix(col, [40, 0, 12], -p.tone)
  const dark = mix(base, [60, 0, 20], 0.38)
  const light = mix(base, WHITE, 0.38)
  const back = cs < 0
  g.save()
  g.translate(p.x + Math.sin(p.ph) * p.amp, p.y)
  g.rotate(p.rot + Math.sin(p.ph * 0.7) * 0.25)
  g.scale(Math.max(0.22, face), 1)
  g.shadowColor = "rgba(60,10,25,.22)"
  g.shadowBlur = 5
  g.shadowOffsetY = 2
  g.beginPath()
  g.moveTo(0, L)
  g.bezierCurveTo(W * 0.35, L * 0.75, W * 1.15, L * 0.1, W * 0.95, -L * 0.45)
  g.bezierCurveTo(W * 0.8, -L * 0.95, W * 0.2, -L * 1.0, W * 0.06, -L * 0.82)
  g.quadraticCurveTo(0, -L * 0.78, -W * 0.06, -L * 0.82)
  g.bezierCurveTo(-W * 0.2, -L * 1.0, -W * 0.8, -L * 0.95, -W * 0.95, -L * 0.45)
  g.bezierCurveTo(-W * 1.15, L * 0.1, -W * 0.35, L * 0.75, 0, L)
  g.closePath()
  const grad = g.createLinearGradient(0, L, 0, -L)
  grad.addColorStop(0, rgba(dark, 0.96))
  grad.addColorStop(0.45, rgba(base, 0.94))
  grad.addColorStop(1, rgba(light, back ? 0.8 : 0.9))
  g.fillStyle = grad
  g.fill()
  g.shadowColor = "transparent"
  const sheen = g.createRadialGradient(-W * 0.35, -L * 0.3, 1, -W * 0.35, -L * 0.3, W * 0.9)
  sheen.addColorStop(0, "rgba(255,255,255,.38)")
  sheen.addColorStop(1, "rgba(255,255,255,0)")
  g.fillStyle = sheen
  g.fill()
  g.strokeStyle = rgba(dark, 0.22)
  g.lineWidth = 0.7
  for (const dx of [-0.38, 0, 0.38]) {
    g.beginPath()
    g.moveTo(0, L * 0.92)
    g.quadraticCurveTo(W * dx * 0.5, 0, W * dx * 0.7, -L * 0.7)
    g.stroke()
  }
  g.strokeStyle = rgba(light, 0.55)
  g.lineWidth = 1.6
  g.beginPath()
  g.moveTo(-W * 0.9, -L * 0.5)
  g.bezierCurveTo(-W * 0.75, -L * 0.92, -W * 0.2, -L * 0.98, -W * 0.05, -L * 0.82)
  g.moveTo(W * 0.05, -L * 0.82)
  g.bezierCurveTo(W * 0.2, -L * 0.98, W * 0.75, -L * 0.92, W * 0.9, -L * 0.5)
  g.stroke()
  g.restore()
}

// صغير ناعم: بتلات صغيرة كثيرة، قاعدة بيضاء وطرف بلون
const drawBlossom = (g: CanvasRenderingContext2D, p: Petal, col: RGB) => {
  const face = Math.max(0.2, Math.abs(Math.cos(p.flip)))
  const L = p.s
  const W = p.s * 0.55 * p.wd
  g.save()
  g.translate(p.x + Math.sin(p.ph) * p.amp, p.y)
  g.rotate(p.rot)
  g.scale(face, 1)
  g.beginPath()
  g.moveTo(0, L)
  g.bezierCurveTo(W * 1.2, L * 0.5, W * 1.3, -L * 0.7, 0, -L)
  g.bezierCurveTo(-W * 1.3, -L * 0.7, -W * 1.2, L * 0.5, 0, L)
  g.closePath()
  const grad = g.createLinearGradient(0, L, 0, -L)
  grad.addColorStop(0, "rgba(255,255,255,.95)")
  grad.addColorStop(0.55, rgba(mix(col, WHITE, 0.45), 0.95))
  grad.addColorStop(1, rgba(col, 0.98))
  g.fillStyle = grad
  g.fill()
  g.restore()
}

// جوري أحمر داكن: بتلة ممتلئة شبه بيضاوية، مركز أفتح وحواف أغمق
const drawCrimson = (g: CanvasRenderingContext2D, p: Petal, col: RGB) => {
  const cs = Math.cos(p.flip)
  const face = Math.max(0.28, Math.abs(cs))
  const L = p.s
  const W = p.s * 0.95 * p.wd
  const base = p.tone >= 0 ? mix(col, WHITE, p.tone * 0.5) : mix(col, [20, 0, 6], -p.tone)
  const dark = mix(base, [25, 0, 8], 0.5)
  g.save()
  g.translate(p.x + Math.sin(p.ph) * p.amp, p.y)
  g.rotate(p.rot + Math.sin(p.ph * 0.8) * 0.2)
  g.scale(face, 1)
  g.shadowColor = "rgba(0,0,0,.35)"
  g.shadowBlur = 4
  g.beginPath()
  g.moveTo(0, L)
  g.bezierCurveTo(W * 0.9, L * 0.8, W * 1.25, -L * 0.2, W * 0.55, -L * 0.85)
  g.bezierCurveTo(W * 0.25, -L * 1.05, -W * 0.25, -L * 1.05, -W * 0.55, -L * 0.85)
  g.bezierCurveTo(-W * 1.25, -L * 0.2, -W * 0.9, L * 0.8, 0, L)
  g.closePath()
  const grad = g.createRadialGradient(0, -L * 0.1, 1, 0, 0, L * 1.1)
  grad.addColorStop(0, rgba(mix(base, WHITE, 0.12), 1))
  grad.addColorStop(0.6, rgba(base, 1))
  grad.addColorStop(1, rgba(dark, 1))
  g.fillStyle = grad
  g.fill()
  g.shadowColor = "transparent"
  g.fillStyle = "rgba(255,255,255,.16)"
  g.beginPath()
  g.ellipse(-W * 0.3, -L * 0.45, W * 0.22, L * 0.28, -0.4, 0, 6.3)
  g.fill()
  g.restore()
}

// كبير لامع: بتلة بطرف مدبب، تدرّج أحمر → مرجاني، لمعة وخط طي
const drawGlossy = (g: CanvasRenderingContext2D, p: Petal, col: RGB) => {
  const cs = Math.cos(p.flip)
  const face = Math.max(0.3, Math.abs(cs))
  const L = p.s
  const W = p.s * 0.85 * p.wd
  const base = p.tone >= 0 ? mix(col, WHITE, p.tone * 0.5) : mix(col, [40, 0, 10], -p.tone)
  const hot = mix(base, [255, 150, 90], 0.45)
  const deep = mix(base, [120, 0, 25], 0.45)
  g.save()
  g.translate(p.x + Math.sin(p.ph) * p.amp, p.y)
  g.rotate(p.rot + Math.sin(p.ph * 0.9) * 0.3)
  g.scale(face, 1)
  g.shadowColor = "rgba(90,0,20,.28)"
  g.shadowBlur = 6
  g.shadowOffsetY = 3
  g.beginPath()
  g.moveTo(0, L)
  g.bezierCurveTo(W * 0.5, L * 0.9, W * 1.3, L * 0.1, W * 0.8, -L * 0.6)
  g.bezierCurveTo(W * 0.5, -L * 1.0, -W * 0.1, -L * 1.15, -W * 0.45, -L * 0.8)
  g.bezierCurveTo(-W * 1.2, -L * 0.2, -W * 0.7, L * 0.8, 0, L)
  g.closePath()
  const grad = g.createLinearGradient(-W, -L, W * 0.6, L)
  grad.addColorStop(0, rgba(hot, 1))
  grad.addColorStop(0.5, rgba(base, 1))
  grad.addColorStop(1, rgba(deep, 1))
  g.fillStyle = grad
  g.fill()
  g.shadowColor = "transparent"
  const shine = g.createLinearGradient(-W * 0.6, -L * 0.7, W * 0.1, L * 0.1)
  shine.addColorStop(0, "rgba(255,255,255,.5)")
  shine.addColorStop(0.5, "rgba(255,255,255,.08)")
  shine.addColorStop(1, "rgba(255,255,255,0)")
  g.fillStyle = shine
  g.fill()
  g.strokeStyle = rgba(deep, 0.3)
  g.lineWidth = 0.9
  g.beginPath()
  g.moveTo(0, L * 0.9)
  g.quadraticCurveTo(W * 0.35, 0, -W * 0.05, -L * 0.85)
  g.stroke()
  g.restore()
}

// فراشة بألوان مائية شفافة (مثل الصورة): جناحين علويين كبيرين وسفليين أصغر، عروق رفيعة،
// بقع فاتحة وغامقة متراكبة، شوارب، وهج ناعم بلونها، ولمعات تتلألأ.
const drawButterfly = (g: CanvasRenderingContext2D, p: Petal, col: RGB, time: number) => {
  const S = p.s
  const seed = p.seed || 0
  const flap = 0.3 + 0.7 * Math.abs(Math.cos(p.flip))
  const dark = mix(col, [10, 20, 70], 0.5)
  const light = mix(col, WHITE, 0.6)
  const mid = col

  g.save()
  g.translate(p.x, p.y)
  g.rotate(p.rot)

  // هالة ناعمة بلون الفراشة
  const aura = g.createRadialGradient(0, 0, 1, 0, 0, S * 3.4)
  aura.addColorStop(0, rgba(col, 0.34))
  aura.addColorStop(0.5, rgba(col, 0.12))
  aura.addColorStop(1, rgba(col, 0))
  g.fillStyle = aura
  g.beginPath()
  g.arc(0, 0, S * 3.4, 0, 6.3)
  g.fill()

  const upper = () => {
    g.beginPath()
    g.moveTo(0, -S * 0.05)
    g.bezierCurveTo(S * 0.15, -S * 1.0, S * 0.85, -S * 2.05, S * 1.6, -S * 1.65)
    g.bezierCurveTo(S * 2.15, -S * 1.3, S * 1.8, -S * 0.3, S * 0.5, S * 0.12)
    g.closePath()
  }
  const lower = () => {
    g.beginPath()
    g.moveTo(0, S * 0.08)
    g.bezierCurveTo(S * 0.95, S * 0.0, S * 1.6, S * 0.5, S * 1.2, S * 1.15)
    g.bezierCurveTo(S * 0.85, S * 1.65, S * 0.2, S * 1.2, 0, S * 0.45)
    g.closePath()
  }

  const wing = (side: 1 | -1) => {
    g.save()
    g.scale(side * flap, 1)
    for (const [path, ex, ey] of [[upper, S * 1.7, -S * 1.2], [lower, S * 1.1, S * 0.8]] as const) {
      g.save()
      g.shadowColor = rgba(col, 0.85)
      g.shadowBlur = S * 1.1
      path()
      const gr = g.createLinearGradient(0, 0, ex, ey)
      gr.addColorStop(0, rgba(dark, 0.92))
      gr.addColorStop(0.45, rgba(mid, 0.72))
      gr.addColorStop(1, rgba(light, 0.5))
      g.fillStyle = gr
      g.fill()
      g.restore()
      // بقع مائية داخل الجناح
      g.save()
      path()
      g.clip()
      for (let i = 0; i < 3; i++) {
        const bx = ex * (0.25 + 0.5 * ((seed * (i + 3) * 7.3) % 1))
        const by = ey * (0.25 + 0.55 * ((seed * (i + 5) * 3.7) % 1))
        const rr = S * (0.55 + 0.3 * i)
        const bl = g.createRadialGradient(bx, by, 1, bx, by, rr)
        const c2 = i % 2 ? light : dark
        bl.addColorStop(0, rgba(c2, i % 2 ? 0.45 : 0.4))
        bl.addColorStop(1, rgba(c2, 0))
        g.fillStyle = bl
        g.fillRect(-S * 3, -S * 3, S * 6, S * 6)
      }
      // عروق رفيعة
      g.strokeStyle = rgba(dark, 0.55)
      g.lineWidth = Math.max(0.5, S * 0.035)
      for (let i = 0; i < 6; i++) {
        const t = i / 5
        g.beginPath()
        g.moveTo(0, 0)
        g.quadraticCurveTo(ex * 0.45, ey * (0.2 + 0.2 * t), ex * (0.55 + 0.45 * t), ey * (0.15 + 0.85 * (1 - t) ** 0.7))
        g.stroke()
      }
      g.restore()
      // حافة
      path()
      g.strokeStyle = rgba(dark, 0.75)
      g.lineWidth = Math.max(0.6, S * 0.045)
      g.stroke()
    }
    g.restore()
  }
  wing(1)
  wing(-1)

  // الجسم والشوارب
  g.shadowColor = "transparent"
  g.fillStyle = rgba(mix(col, [8, 10, 30], 0.75), 0.95)
  g.beginPath()
  g.ellipse(0, S * 0.3, S * 0.085, S * 0.75, 0, 0, 6.3)
  g.fill()
  g.strokeStyle = rgba(mix(col, [8, 10, 30], 0.75), 0.9)
  g.lineWidth = Math.max(0.6, S * 0.04)
  for (const sd of [-1, 1]) {
    g.beginPath()
    g.moveTo(0, -S * 0.4)
    g.quadraticCurveTo(sd * S * 0.25, -S * 1.0, sd * S * 0.7, -S * 1.25)
    g.stroke()
    g.beginPath()
    g.arc(sd * S * 0.7, -S * 1.25, Math.max(0.7, S * 0.05), 0, 6.3)
    g.fillStyle = rgba(mix(col, [8, 10, 30], 0.75), 0.95)
    g.fill()
  }

  // لمعات تتلألأ فوق الأجنحة
  for (let i = 0; i < 3; i++) {
    const tw = Math.sin(time * (2.2 + i * 0.7) + seed * 10 + i * 2)
    if (tw < 0.55) continue
    const a = (tw - 0.55) / 0.45
    const sx = ((i % 2 ? -1 : 1) * S * (0.6 + 0.9 * ((seed * (i + 2) * 5.1) % 1))) * flap
    const sy = -S * (0.3 + 1.1 * ((seed * (i + 4) * 2.9) % 1)) + (i === 2 ? S * 1.3 : 0)
    const r = S * (0.22 + 0.2 * a)
    g.fillStyle = `rgba(255,255,255,${0.85 * a})`
    g.beginPath()
    g.moveTo(sx, sy - r); g.lineTo(sx + r * 0.22, sy - r * 0.22); g.lineTo(sx + r, sy)
    g.lineTo(sx + r * 0.22, sy + r * 0.22); g.lineTo(sx, sy + r); g.lineTo(sx - r * 0.22, sy + r * 0.22)
    g.lineTo(sx - r, sy); g.lineTo(sx - r * 0.22, sy - r * 0.22)
    g.closePath()
    g.fill()
  }
  g.restore()
}

const SPECS: Record<PetalKind, Spec> = {
  classic: { n: 26, size: [10, 18], vy: [32, 70], amp: [14, 40], vr: [-0.9, 0.9], vf: [0.9, 2.2], draw: drawClassic },
  blossom: { n: 80, size: [3.5, 8], vy: [28, 85], amp: [10, 46], vr: [-2.2, 2.2], vf: [1.5, 4], draw: drawBlossom },
  crimson: { n: 18, size: [9, 15], vy: [30, 70], amp: [10, 34], vr: [-1.1, 1.1], vf: [0.7, 1.9], draw: drawCrimson },
  glossy: { n: 14, size: [16, 27], vy: [28, 62], amp: [16, 44], vr: [-0.9, 0.9], vf: [0.7, 1.7], draw: drawGlossy },
  butterfly: { n: 12, size: [13, 22], vy: [14, 34], amp: [30, 80], vr: [-0.35, 0.35], vf: [3.2, 5.2], draw: drawButterfly },
}

export function PetalsOverlay({
  colors,
  speed,
  kind = "classic",
  visible = true,
}: {
  colors: string[]
  speed: number
  kind?: PetalKind
  visible?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const cfg = useRef({ colors, speed })
  cfg.current = { colors, speed }

  useEffect(() => {
    const cv = ref.current!
    const g = cv.getContext("2d")!
    const spec = SPECS[kind] || SPECS.classic
    const isBF = kind === "butterfly"
    let w = 0, h = 0, raf = 0, last = performance.now()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const fit = () => {
      const r = cv.getBoundingClientRect()
      w = r.width; h = r.height
      cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr))
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(cv)

    const rnd = (a: number, b: number) => a + Math.random() * (b - a)
    const mk = (spread: boolean): Petal => ({
      x: rnd(0, w || 400),
      y: spread ? (isBF ? rnd(0, h || 800) : -rnd(0, (h || 800) * 1.1)) : -rnd(20, 80),
      s: rnd(spec.size[0], spec.size[1]),
      vy: rnd(spec.vy[0], spec.vy[1]),
      amp: rnd(spec.amp[0], spec.amp[1]),
      ph: rnd(0, 6.28),
      fq: rnd(0.6, 1.5),
      rot: rnd(0, 6.28),
      vr: rnd(spec.vr[0], spec.vr[1]),
      flip: rnd(0, 6.28),
      vf: rnd(spec.vf[0], spec.vf[1]),
      c: Math.floor(rnd(0, 1000)),
      wd: rnd(0.9, 1.2),
      tone: rnd(-0.12, 0.14),
      vx: rnd(-18, 18),
    })
    const petals: Petal[] = Array.from({ length: spec.n }, () => mk(true))
    // ===== ترتيب الفراشات: شبكة متدرّجة تغطي الشاشة، وتدخل من فوق ومن الجوانب =====
    let slots: { x: number; y: number }[] = []
    const layout = () => {
      const n = spec.n
      const cols = w < 520 ? 3 : Math.max(3, Math.round(w / 170))
      const rows = Math.ceil(n / cols)
      slots = []
      for (let i = 0; i < n; i++) {
        const r = Math.floor(i / cols), c = i % cols
        const off = r % 2 ? 0.5 : 0
        slots.push({
          x: ((c + 0.5 + off * 0.5 - 0.12) / cols) * w + rnd(-12, 12),
          y: ((r + 0.55) / rows) * h * 0.92 + rnd(-14, 14),
        })
      }
    }
    const spawnBF = (p: Petal, slot: number, delay: number) => {
      const edge = Math.random()
      if (edge < 0.55) { p.x = rnd(0, w); p.y = -rnd(50, 110) }
      else if (edge < 0.78) { p.x = -rnd(50, 110); p.y = rnd(0, h * 0.7) }
      else { p.x = w + rnd(50, 110); p.y = rnd(0, h * 0.7) }
      p.slot = slot
      p.tx = slots[slot]?.x ?? w / 2
      p.ty = slots[slot]?.y ?? h / 2
      p.st = 0
      p.t = -delay
      p.svx = (p.tx - p.x) * 0.12
      p.svy = (p.ty - p.y) * 0.12
      p.vy = rnd(9, 20) // مدة بقائها ترفرف بمكانها (ثواني)
    }
    if (isBF) {
      layout()
      const order = slots.map((_, i) => i).sort(() => Math.random() - 0.5)
      petals.forEach((p, i) => {
        p.seed = Math.random()
        p.rot = 0
        spawnBF(p, order[i % order.length], rnd(0, 7))
      })
      const onResize = () => layout()
      ro.disconnect()
      const ro2 = new ResizeObserver(() => { fit(); layout() })
      ro2.observe(cv)
      ;(cv as any).__ro2 = ro2
      void onResize
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const k = cfg.current.speed / 100
      const cols = cfg.current.colors.map(parseHex)
      g.clearRect(0, 0, w, h)
      for (const p of petals) {
        if (isBF) {
          const dtk = dt * k
          p.t = (p.t || 0) + dtk
          p.ph += p.fq * dtk
          p.flip += p.vf * dtk * (p.st === 1 ? 1 : 1.6)
          if ((p.t || 0) < 0) continue // لسا ما بدأت تدخل (دخول متدرّج)
          const sd = p.seed || 0
          let ax = 0, ay = 0
          if (p.st === 0 || p.st === 1) {
            const hov = p.st === 1
            const tx = (p.tx || 0) + (hov ? Math.sin(p.t * 0.7 + sd * 9) * 20 : 0)
            const ty = (p.ty || 0) + (hov ? Math.sin(p.t * 1.1 + sd * 5) * 14 : 0)
            const kS = hov ? 2.2 : 1.1
            ax = (tx - p.x) * kS - (p.svx || 0) * (hov ? 2.2 : 1.7)
            ay = (ty - p.y) * kS - (p.svy || 0) * (hov ? 2.2 : 1.7)
            if (p.st === 0 && Math.hypot((p.tx || 0) - p.x, (p.ty || 0) - p.y) < 14) { p.st = 1; p.t = 0; p.slot = p.slot }
            if (p.st === 1 && p.t > (p.vy || 12)) { p.st = 2; p.t = 0 } // بعد فترة تغادر
          } else {
            // تطلع من أقرب جهة (فوق أو جنب) بنعومة
            const dirx = p.x < w / 2 ? -1 : 1
            const up = p.y < h * 0.45
            ax = up ? (p.x - w / 2) * 0.1 : dirx * 90
            ay = up ? -95 : -25
            ax -= (p.svx || 0) * 0.4
            ay -= (p.svy || 0) * 0.4
            if (p.y < -90 || p.x < -90 || p.x > w + 90) {
              // ترجع تدخل بمكان جديد
              const used = new Set(petals.filter((q) => q !== p).map((q) => q.slot))
              const free = slots.map((_, i) => i).filter((i) => !used.has(i))
              const si = free.length ? free[Math.floor(Math.random() * free.length)] : Math.floor(Math.random() * slots.length)
              spawnBF(p, si, 0)
              continue
            }
          }
          p.svx = (p.svx || 0) + ax * dtk
          p.svy = (p.svy || 0) + ay * dtk
          const sp = Math.hypot(p.svx, p.svy)
          const max = 150
          if (sp > max) { p.svx = (p.svx! / sp) * max; p.svy = (p.svy! / sp) * max }
          p.x += p.svx! * dtk
          p.y += p.svy! * dtk
          // دايماً رأسها لفوق وتميل حسب اتجاه الطيران
          const want = Math.max(-0.65, Math.min(0.65, p.svx! / 90)) + Math.sin(p.ph * 0.9) * 0.06
          p.rot += (want - p.rot) * Math.min(1, dt * 4)
          spec.draw(g, p, cols[p.c % cols.length], now / 1000)
          continue
        }
        p.y += p.vy * k * dt
        p.ph += p.fq * k * dt
        p.rot += p.vr * k * dt
        p.flip += p.vf * k * dt
        if (p.y - p.s * 1.4 > h) Object.assign(p, mk(false), { x: rnd(0, w) })
        if (p.y > -p.s * 1.4) spec.draw(g, p, cols[p.c % cols.length], now / 1000)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); (cv as any).__ro2?.disconnect() }
  }, [kind])

  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 55, opacity: visible ? 1 : 0, transition: "opacity .7s ease" }}
    />
  )
}
