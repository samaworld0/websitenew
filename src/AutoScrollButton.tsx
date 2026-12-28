import { useEffect, useRef, useState } from "react"

// زر تمرير تلقائي للضيوف: يمرّر الدعوة لحاله بسرعة يتحكم فيها الضيف.
// يتفعّل من الأدمن: textStyles["auto-scroll"] = { hidden: true, speedPx }.
export default function AutoScrollButton({ defaultSpeed = 40 }: { defaultSpeed?: number }) {
  const [on, setOn] = useState(false)
  const [speed, setSpeed] = useState(defaultSpeed)
  const speedRef = useRef(speed)
  speedRef.current = speed

  useEffect(() => {
    if (!on) return
    const el = document.querySelector<HTMLElement>(".royal-scroll, .glass-scroll")
    if (!el) { setOn(false); return }
    let raf = 0
    let last = performance.now()
    let pos = el.scrollTop
    const stop = () => setOn(false)
    const tick = (t: number) => {
      const dt = Math.min(0.1, (t - last) / 1000)
      last = t
      pos += speedRef.current * dt
      el.scrollTop = pos
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) { setOn(false); return }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    el.addEventListener("touchstart", stop, { passive: true })
    el.addEventListener("wheel", stop, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener("touchstart", stop)
      el.removeEventListener("wheel", stop)
    }
  }, [on])

  return (
    <div dir="rtl" style={{ position: "fixed", left: 12, bottom: 96, zIndex: 60, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
      {on && (
        <div style={{ background: "rgba(30,20,15,.72)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", color: "#fff", borderRadius: 16, padding: "8px 12px", display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
          <span>🐢</span>
          <input type="range" min={10} max={200} step={5} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} style={{ width: 110, accentColor: "#D4AF37" }} />
          <span>🐇</span>
        </div>
      )}
      <button
        type="button"
        aria-label={on ? "إيقاف التمرير التلقائي" : "تمرير تلقائي"}
        onClick={() => setOn((v) => !v)}
        style={{ width: 44, height: 44, borderRadius: "50%", border: "1px solid rgba(255,255,255,.55)", background: "rgba(30,20,15,.62)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", color: "#fff", fontSize: 18, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,.3)" }}
      >
        {on ? "⏸" : "⏬"}
      </button>
    </div>
  )
}
