import { useEffect, useRef, useSyncExternalStore } from "react"
import type { Invitation } from "./types"

// ورق ورد ينزل من فوق الدعوة — تشغيل/إيقاف + ألوان + سرعة + المراحل اللي يظهر فيها.
// يتخزن بـ textStyles["petals-fx"]: hidden=true يعني مفعّل، text = الألوان مفصولة بفاصلة،
// size = السرعة بالمئة (100 = عادي)، stages = المراحل (start/video/hero/rest). ما يحتاج تغيير بقاعدة البيانات.
export const PETAL_DEFAULT_COLORS = ["#b3123b", "#e8467c", "#f07aa0", "#f8b4c8", "#d9456b"]

export type PetalStage = "start" | "video" | "hero" | "rest"
export const PETAL_STAGES: { id: PetalStage; label: string }[] = [
  { id: "start", label: "شاشة «اضغط لفتح الدعوة»" },
  { id: "video", label: "فيديو الفتح" },
  { id: "hero", label: "القسم الأول" },
  { id: "rest", label: "باقي الدعوة" },
]

export function petalsConfig(inv: Pick<Invitation, "textStyles">) {
  const st: any = inv.textStyles?.["petals-fx"] || {}
  const colors = String(st.text || "")
    .split(",")
    .map((c) => c.trim())
    .filter((c) => /^#[0-9a-f]{3,8}$/i.test(c))
  const stages: PetalStage[] = Array.isArray(st.stages)
    ? st.stages.filter((x: any) => PETAL_STAGES.some((o) => o.id === x))
    : PETAL_STAGES.map((o) => o.id) // الافتراضي: كل المراحل
  return {
    on: !!st.hidden,
    colors: colors.length ? colors : PETAL_DEFAULT_COLORS,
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

type Petal = {
  x: number; y: number; s: number; vy: number; amp: number; ph: number; fq: number
  rot: number; vr: number; flip: number; vf: number; c: number; wd: number; tone: number
}


type RGB = [number, number, number]
function parseHex(h: string): RGB {
  let x = h.replace("#", "")
  if (x.length === 3 || x.length === 4) x = x.split("").map((c) => c + c).join("")
  const n = parseInt(x.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const rgba = (c: RGB, a: number) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`

export function PetalsOverlay({ colors, speed, visible = true }: { colors: string[]; speed: number; visible?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const cfg = useRef({ colors, speed })
  cfg.current = { colors, speed }

  useEffect(() => {
    const cv = ref.current!
    const g = cv.getContext("2d")!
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
      y: spread ? -rnd(0, (h || 800) * 1.1) : -rnd(20, 80),
      s: rnd(10, 18),
      vy: rnd(32, 70),
      amp: rnd(14, 40),
      ph: rnd(0, 6.28),
      fq: rnd(0.6, 1.5),
      rot: rnd(0, 6.28),
      vr: rnd(-0.9, 0.9),
      flip: rnd(0, 6.28),
      vf: rnd(0.9, 2.2),
      c: Math.floor(rnd(0, 1000)),
      wd: rnd(0.9, 1.2),
      tone: rnd(-0.12, 0.14),
    })
    const N = 26
    const petals: Petal[] = Array.from({ length: N }, () => mk(true))

    // ورقة وردة حقيقية: عريضة ومدوّرة من فوق مع شق صغير، وتضيق ناحية القاعدة،
    // بتدرّج لون (القاعدة أغمق والحافة أفتح) ولمعة وعروق خفيفة وظل ناعم.
    const draw = (p: Petal, col: string) => {
      const cs = Math.cos(p.flip)
      const face = Math.abs(cs)
      const L = p.s * 1.15
      const W = p.s * 1.05 * p.wd
      const base0 = parseHex(col)
      const base = p.tone >= 0 ? mix(base0, [255, 255, 255], p.tone) : mix(base0, [40, 0, 12], -p.tone)
      const dark = mix(base, [60, 0, 20], 0.38)
      const light = mix(base, [255, 255, 255], 0.38)
      // لما تنقلب الورقة الوجه الخلفي أفتح/أشف شوي، ويغمق لما تميل عن الضوء
      const back = cs < 0
      g.save()
      g.translate(p.x + Math.sin(p.ph) * p.amp, p.y)
      g.rotate(p.rot + Math.sin(p.ph * 0.7) * 0.25)
      g.scale(Math.max(0.22, face), 1)
      g.shadowColor = "rgba(60,10,25,.22)"
      g.shadowBlur = 5
      g.shadowOffsetY = 2
      // الشكل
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
      // لمعة ناعمة على جنب
      const sheen = g.createRadialGradient(-W * 0.35, -L * 0.3, 1, -W * 0.35, -L * 0.3, W * 0.9)
      sheen.addColorStop(0, "rgba(255,255,255,.38)")
      sheen.addColorStop(1, "rgba(255,255,255,0)")
      g.fillStyle = sheen
      g.fill()
      // عروق خفيفة من القاعدة
      g.strokeStyle = rgba(dark, 0.22)
      g.lineWidth = 0.7
      for (const dx of [-0.38, 0, 0.38]) {
        g.beginPath()
        g.moveTo(0, L * 0.92)
        g.quadraticCurveTo(W * dx * 0.5, 0, W * dx * 0.7, -L * 0.7)
        g.stroke()
      }
      // حافة ملتفّة فاتحة عند الطرف العلوي (مثل ورق الجوري)
      g.strokeStyle = rgba(light, 0.55)
      g.lineWidth = 1.6
      g.beginPath()
      g.moveTo(-W * 0.9, -L * 0.5)
      g.bezierCurveTo(-W * 0.75, -L * 0.92, -W * 0.2, -L * 0.98, -W * 0.05, -L * 0.82)
      g.moveTo(W * 0.05, -L * 0.82)
      g.bezierCurveTo(W * 0.2, -L * 0.98, W * 0.75, -L * 0.92, W * 0.9, -L * 0.5)
      g.stroke()
      // حافة رقيقة أفتح
      g.strokeStyle = rgba(light, 0.35)
      g.lineWidth = 0.8
      g.stroke()
      g.restore()
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const k = cfg.current.speed / 100
      const cols = cfg.current.colors
      g.clearRect(0, 0, w, h)
      for (const p of petals) {
        p.y += p.vy * k * dt
        p.ph += p.fq * k * dt
        p.rot += p.vr * k * dt
        p.flip += p.vf * k * dt
        if (p.y - p.s * 1.3 > h) Object.assign(p, mk(false), { x: rnd(0, w) })
        if (p.y > -p.s * 1.3) draw(p, cols[p.c % cols.length])
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [])

  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 55, opacity: visible ? 1 : 0, transition: "opacity .7s ease" }}
    />
  )
}
