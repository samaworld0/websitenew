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
  { id: "butterfly", label: "🦋 فراشات", colors: ["#ffffff", "#e6eeff", "#cfe0ff"] },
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
}

type Spec = {
  n: number
  size: [number, number]
  vy: [number, number]
  amp: [number, number]
  vr: [number, number]
  vf: [number, number]
  draw: (g: CanvasRenderingContext2D, p: Petal, col: RGB) => void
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

// فراشة: جناحين علوي وسفلي يرفرفون (scaleX)، جسم صغير، وهج ناعم بلون الفراشة
const drawButterfly = (g: CanvasRenderingContext2D, p: Petal, col: RGB) => {
  const flap = 0.28 + 0.72 * Math.abs(Math.cos(p.flip))
  const S = p.s
  const edge = mix(col, [30, 30, 50], 0.35)
  g.save()
  g.translate(p.x + Math.sin(p.ph) * p.amp, p.y)
  g.rotate(p.rot)
  g.shadowColor = rgba(col, 0.9)
  g.shadowBlur = S * 0.9
  const wing = (side: 1 | -1) => {
    g.save()
    g.scale(side * flap, 1)
    // جناح علوي
    g.beginPath()
    g.moveTo(0, -S * 0.1)
    g.bezierCurveTo(S * 0.6, -S * 1.2, S * 1.5, -S * 1.0, S * 1.25, -S * 0.15)
    g.bezierCurveTo(S * 1.1, S * 0.2, S * 0.4, S * 0.15, 0, S * 0.05)
    g.closePath()
    let gr = g.createRadialGradient(S * 0.3, -S * 0.1, 1, S * 0.7, -S * 0.4, S * 1.4)
    gr.addColorStop(0, rgba(col, 0.95))
    gr.addColorStop(1, rgba(edge, 0.55))
    g.fillStyle = gr
    g.fill()
    // جناح سفلي
    g.beginPath()
    g.moveTo(0, S * 0.05)
    g.bezierCurveTo(S * 0.8, S * 0.15, S * 1.0, S * 0.95, S * 0.45, S * 1.0)
    g.bezierCurveTo(S * 0.15, S * 1.0, 0, S * 0.5, 0, S * 0.05)
    g.closePath()
    gr = g.createRadialGradient(S * 0.3, S * 0.4, 1, S * 0.4, S * 0.5, S * 0.9)
    gr.addColorStop(0, rgba(col, 0.9))
    gr.addColorStop(1, rgba(edge, 0.5))
    g.fillStyle = gr
    g.fill()
    g.restore()
  }
  wing(1)
  wing(-1)
  g.shadowColor = "transparent"
  g.fillStyle = rgba(mix(col, [20, 20, 30], 0.6), 0.9)
  g.beginPath()
  g.ellipse(0, S * 0.15, S * 0.09, S * 0.55, 0, 0, 6.3)
  g.fill()
  g.restore()
}

const SPECS: Record<PetalKind, Spec> = {
  classic: { n: 26, size: [10, 18], vy: [32, 70], amp: [14, 40], vr: [-0.9, 0.9], vf: [0.9, 2.2], draw: drawClassic },
  blossom: { n: 80, size: [3.5, 8], vy: [28, 85], amp: [10, 46], vr: [-2.2, 2.2], vf: [1.5, 4], draw: drawBlossom },
  crimson: { n: 18, size: [9, 15], vy: [30, 70], amp: [10, 34], vr: [-1.1, 1.1], vf: [0.7, 1.9], draw: drawCrimson },
  glossy: { n: 14, size: [16, 27], vy: [28, 62], amp: [16, 44], vr: [-0.9, 0.9], vf: [0.7, 1.7], draw: drawGlossy },
  butterfly: { n: 9, size: [9, 17], vy: [14, 34], amp: [30, 80], vr: [-0.35, 0.35], vf: [7, 11], draw: drawButterfly },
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
    if (isBF) petals.forEach((p) => (p.rot = rnd(-0.5, 0.5)))

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const k = cfg.current.speed / 100
      const cols = cfg.current.colors.map(parseHex)
      g.clearRect(0, 0, w, h)
      for (const p of petals) {
        if (isBF) {
          // الفراشة تتمايل وتطير بمسار متعرّج، ونزولها بطيء
          p.ph += p.fq * k * dt
          p.y += (p.vy + Math.sin(p.ph * 1.7) * 26) * k * dt
          p.x += p.vx * k * dt
          p.rot = Math.sin(p.ph * 0.9) * 0.45
          p.flip += p.vf * k * dt
          if (p.y > h + 60 || p.x < -80 || p.x > w + 80) Object.assign(p, mk(false), { x: rnd(0, w) })
          if (p.y > -40) spec.draw(g, p, cols[p.c % cols.length])
          continue
        }
        p.y += p.vy * k * dt
        p.ph += p.fq * k * dt
        p.rot += p.vr * k * dt
        p.flip += p.vf * k * dt
        if (p.y - p.s * 1.4 > h) Object.assign(p, mk(false), { x: rnd(0, w) })
        if (p.y > -p.s * 1.4) spec.draw(g, p, cols[p.c % cols.length])
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [kind])

  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 55, opacity: visible ? 1 : 0, transition: "opacity .7s ease" }}
    />
  )
}
