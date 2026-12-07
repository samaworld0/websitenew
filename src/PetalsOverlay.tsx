import { useEffect, useRef } from "react"
import type { Invitation } from "./types"

// ورق ورد ينزل من فوق الدعوة — تشغيل/إيقاف + ألوان + سرعة من تعديل البيانات.
// يتخزن بـ textStyles["petals-fx"]: hidden=true يعني مفعّل، text = الألوان مفصولة بفاصلة،
// size = السرعة بالمئة (100 = عادي). ما يحتاج تغيير بقاعدة البيانات.
export const PETAL_DEFAULT_COLORS = ["#e8607a", "#f28aa0", "#c9304f", "#f7b6c2"]

export function petalsConfig(inv: Pick<Invitation, "textStyles">) {
  const st: any = inv.textStyles?.["petals-fx"] || {}
  const colors = String(st.text || "")
    .split(",")
    .map((c) => c.trim())
    .filter((c) => /^#[0-9a-f]{3,8}$/i.test(c))
  return {
    on: !!st.hidden,
    colors: colors.length ? colors : PETAL_DEFAULT_COLORS,
    speed: Math.max(10, Math.min(400, Number(st.size) || 100)),
  }
}

type Petal = {
  x: number; y: number; s: number; vy: number; amp: number; ph: number; fq: number
  rot: number; vr: number; flip: number; vf: number; c: number
}

export function PetalsOverlay({ colors, speed }: { colors: string[]; speed: number }) {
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
      s: rnd(9, 19),
      vy: rnd(38, 85),
      amp: rnd(14, 40),
      ph: rnd(0, 6.28),
      fq: rnd(0.6, 1.5),
      rot: rnd(0, 6.28),
      vr: rnd(-1.2, 1.2),
      flip: rnd(0, 6.28),
      vf: rnd(1.2, 3),
      c: Math.floor(rnd(0, 1000)),
    })
    const N = 26
    const petals: Petal[] = Array.from({ length: N }, () => mk(true))

    const draw = (p: Petal, col: string) => {
      const sx = Math.cos(p.flip)
      g.save()
      g.translate(p.x + Math.sin(p.ph) * p.amp, p.y)
      g.rotate(p.rot)
      g.scale(Math.max(0.18, Math.abs(sx)), 1)
      const L = p.s
      const W = p.s * 0.62
      g.beginPath()
      g.moveTo(0, -L)
      g.bezierCurveTo(W * 1.25, -L * 0.55, W * 1.1, L * 0.6, 0, L)
      g.bezierCurveTo(-W * 1.1, L * 0.6, -W * 1.25, -L * 0.55, 0, -L)
      g.closePath()
      g.globalAlpha = sx >= 0 ? 0.92 : 0.78
      g.fillStyle = col
      g.fill()
      // نعومة: عرق خفيف بنص الورقة
      g.globalAlpha = 0.22
      g.strokeStyle = "#fff"
      g.lineWidth = 0.8
      g.beginPath()
      g.moveTo(0, -L * 0.8)
      g.quadraticCurveTo(W * 0.15, 0, 0, L * 0.8)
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
        if (p.y - p.s > h) Object.assign(p, mk(false), { x: rnd(0, w) })
        if (p.y > -p.s) draw(p, cols[p.c % cols.length])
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
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 55 }}
    />
  )
}
