import { useEffect, useRef } from "react"
import { useOpenPhase } from "./PetalsOverlay"

// تمرير تلقائي: بعد ما تنفتح الدعوة تبدأ تنزل لحالها بالسرعة اللي تحددها صاحبة الدعوة
// من الأدمن (textStyles["auto-scroll"] = { hidden: true, speedPx }). بدون أزرار للضيف.
// إذا لمس الضيف الشاشة أو حرّك العجلة يتوقف، ويكمل تلقائياً بعد 4 ثواني من السكون.
export default function AutoScroll({ speed = 40 }: { speed?: number }) {
  const phase = useOpenPhase()
  const speedRef = useRef(speed)
  speedRef.current = speed

  useEffect(() => {
    if (phase !== "open") return
    let raf = 0
    let resume = 0
    let paused = false
    let last = 0
    let pos = 0
    let el: HTMLElement | null = null
    let cancelled = false

    const tick = (t: number) => {
      if (cancelled || !el) return
      if (paused) { raf = requestAnimationFrame(tick); return }
      const dt = Math.min(0.1, (t - last) / 1000)
      last = t
      pos += speedRef.current * dt
      el.scrollTop = pos
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2 && pos > el.scrollTop + 4) {
        return // وصلنا النهاية
      }
      raf = requestAnimationFrame(tick)
    }
    const pause = () => {
      paused = true
      window.clearTimeout(resume)
      resume = window.setTimeout(() => {
        if (!el) return
        pos = el.scrollTop
        last = performance.now()
        paused = false
      }, 4000)
    }
    const start = window.setTimeout(() => {
      el = document.querySelector<HTMLElement>(".royal-scroll, .glass-scroll")
      if (!el) return
      pos = el.scrollTop
      last = performance.now()
      el.addEventListener("touchstart", pause, { passive: true })
      el.addEventListener("touchmove", pause, { passive: true })
      el.addEventListener("wheel", pause, { passive: true })
      raf = requestAnimationFrame(tick)
    }, 1800)

    return () => {
      cancelled = true
      window.clearTimeout(start)
      window.clearTimeout(resume)
      cancelAnimationFrame(raf)
      if (el) {
        el.removeEventListener("touchstart", pause)
        el.removeEventListener("touchmove", pause)
        el.removeEventListener("wheel", pause)
      }
    }
  }, [phase])

  return null
}
