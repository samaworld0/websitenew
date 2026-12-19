import { useEffect, useRef, useState } from "react"
import type { Invitation } from "./types"
import { setOpenPhase } from "./PetalsOverlay"

// الفتح بالفيونكا: الشاشة مغلّفة بشريطين متقاطعين وبالنص فيونكا. الضيف يسحب الشاشة بإصبعه:
// أول السحب تنفك الفيونكا (تنفتح العقدة والأذرع وتنزل الأطراف)، وبعدها الشاشة تنشق من النص نصين
// وتكشف الدعوة. لو ترك الإصبع قبل نص الطريق ترجع الفيونكا مكانها.
// الإعدادات بـ textStyles["bow-fx"]: color (لون الشريط)، imageUrl (خلفية؛ فاضي = خلفية الدعوة)، text (نص التلميح).
export function BowOpeningOverlay({ inv }: { inv: Invitation }) {
  const st: any = inv.textStyles?.["bow-fx"] || {}
  const color: string = st.color || "#D7A86E"
  const bg: string = (st.imageUrl || "").trim() || inv.heroBg || ""
  const hint: string = st.text || "اسحبي الشاشة لفتح الدعوة"

  const [p, setP] = useState(0) // تقدّم الفتح 0..1
  const [phase, setPhase] = useState<"idle" | "drag" | "opening" | "closing" | "done">("idle")
  const startRef = useRef<{ x: number; y: number; t: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setOpenPhase("overlay", phase === "idle" || phase === "drag" || phase === "closing" ? "start" : phase === "opening" ? "video" : null)
    return () => setOpenPhase("overlay", null)
  }, [phase])

  useEffect(() => {
    if (phase !== "opening") return
    const t = setTimeout(() => setPhase("done"), 1500)
    return () => clearTimeout(t)
  }, [phase])
  useEffect(() => {
    if (phase !== "closing") return
    const t = setTimeout(() => setPhase("idle"), 450)
    return () => clearTimeout(t)
  }, [phase])

  if (phase === "done") return null

  const dist = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect()
    const W = r?.width || 360, H = r?.height || 700
    const s = startRef.current!
    // أي اتجاه سحب يحسب: نقيس المسافة ونقارنها بنص عرض الشاشة تقريباً
    return Math.min(1, Math.hypot(e.clientX - s.x, e.clientY - s.y) / Math.min(W * 0.55, H * 0.4))
  }
  const down = (e: React.PointerEvent) => {
    if (phase !== "idle") return
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    startRef.current = { x: e.clientX, y: e.clientY, t: Date.now() }
    setPhase("drag")
  }
  const move = (e: React.PointerEvent) => {
    if (phase !== "drag" || !startRef.current) return
    setP(dist(e))
  }
  const up = (e: React.PointerEvent) => {
    if (phase !== "drag" || !startRef.current) return
    const d = dist(e)
    const fast = Date.now() - startRef.current.t < 350 && d > 0.2 // سحبة سريعة قصيرة تكفي
    startRef.current = null
    if (d >= 0.4 || fast) {
      setP(1)
      setPhase("opening")
    } else {
      setP(0)
      setPhase("closing")
    }
  }

  const animated = phase === "opening" || phase === "closing"
  const trans = animated ? "all .7s cubic-bezier(.22,.61,.36,1)" : "none"
  // 0..0.45: تنفك الفيونكا. 0.3..1: الشاشة تنشق
  const untie = Math.min(1, p / 0.45)
  const split = Math.max(0, (p - 0.3) / 0.7)
  const sheen = "linear-gradient(90deg, rgba(0,0,0,.28), rgba(255,255,255,.38) 28%, rgba(0,0,0,0) 52%, rgba(255,255,255,.16) 72%, rgba(0,0,0,.25))"
  const sheenH = "linear-gradient(180deg, rgba(0,0,0,.28), rgba(255,255,255,.38) 28%, rgba(0,0,0,0) 52%, rgba(255,255,255,.16) 72%, rgba(0,0,0,.25))"
  const BAND = 64 // عرض الشريط px

  const half = (side: "left" | "right") => (
    <div
      className="absolute top-0 bottom-0 overflow-hidden"
      style={{
        [side]: 0,
        width: "50%",
        transform: `translate3d(${(side === "left" ? -1 : 1) * split * 101}%,0,0)`,
        transition: trans,
        boxShadow: split > 0.02 ? (side === "left" ? "8px 0 36px rgba(0,0,0,.28)" : "-8px 0 36px rgba(0,0,0,.28)") : "none",
        willChange: "transform",
      }}
    >
      <div
        style={{
          position: "absolute", top: 0, bottom: 0, width: "200%", [side]: 0,
          background: bg ? `url("${bg}") center/cover` : "linear-gradient(160deg,#f3e6d6,#e3c9b0 55%,#cfae92)",
        }}
      />
      <div className="absolute inset-0" style={{ background: "rgba(255,246,236,.16)" }} />
      {/* الشريط الأفقي (يمر عبر النصين) */}
      <div style={{ position: "absolute", left: 0, right: 0, top: "50%", height: BAND, marginTop: -BAND / 2, backgroundColor: color, backgroundImage: sheenH, boxShadow: "0 6px 14px rgba(0,0,0,.25)" }} />
      {/* نص الشريط العمودي عند حافة النص */}
      <div style={{ position: "absolute", top: 0, bottom: 0, [side === "left" ? "right" : "left"]: 0, width: BAND / 2, backgroundColor: color, backgroundImage: sheen, backgroundSize: `${BAND}px 100%`, backgroundRepeat: "no-repeat", backgroundPosition: side === "left" ? "left" : "right" }} />
    </div>
  )

  // الفيونكا: SVG مركزي. الأذرع تتباعد وتخف، العقدة تصغر، الأطراف تنزل
  const loopStyle = (dir: -1 | 1): React.CSSProperties => ({
    transformOrigin: "150px 100px",
    transform: `translate(${dir * untie * 70}px, ${untie * 10}px) rotate(${dir * untie * 28}deg) scale(${1 + untie * 0.25})`,
    opacity: 1 - untie * 0.95,
    transition: trans,
  })
  const tailStyle = (dir: -1 | 1): React.CSSProperties => ({
    transformOrigin: "150px 112px",
    transform: `translate(${dir * untie * 40}px, ${untie * 260}px) rotate(${dir * untie * 40}deg)`,
    opacity: 1 - untie * 0.9,
    transition: trans,
  })

  return (
    <div
      ref={box}
      className="absolute inset-0 z-[60] overflow-hidden select-none"
      style={{ direction: "ltr", touchAction: "none", cursor: phase === "idle" ? "grab" : "grabbing", fontFamily: "Tajawal, sans-serif" }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <style>{`
        @keyframes bowHint{0%,100%{transform:translateX(0);opacity:.95}50%{transform:translateX(-14px);opacity:.6}}
        @keyframes bowSway{0%,100%{transform:rotate(-1.5deg)}50%{transform:rotate(1.5deg)}}
      `}</style>
      {half("left")}
      {half("right")}
      {/* الفيونكا بالنص */}
      <div
        className="absolute left-1/2 top-1/2"
        style={{ width: 300, height: 240, marginLeft: -150, marginTop: -120, pointerEvents: "none", animation: phase === "idle" ? "bowSway 3s ease-in-out infinite" : "none", filter: "drop-shadow(0 10px 14px rgba(0,0,0,.35))" }}
      >
        <svg viewBox="0 0 300 240" width="300" height="240">
          <defs>
            <linearGradient id="bowG" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity=".55" />
              <stop offset=".45" stopColor="#fff" stopOpacity="0" />
              <stop offset="1" stopColor="#000" stopOpacity=".32" />
            </linearGradient>
          </defs>
          <g style={tailStyle(-1)}>
            <path d="M146 112 L96 226 L126 214 L140 234 L160 124 Z" fill={color} />
            <path d="M146 112 L96 226 L126 214 L140 234 L160 124 Z" fill="url(#bowG)" />
          </g>
          <g style={tailStyle(1)}>
            <path d="M154 112 L204 226 L174 214 L160 234 L140 124 Z" fill={color} />
            <path d="M154 112 L204 226 L174 214 L160 234 L140 124 Z" fill="url(#bowG)" />
          </g>
          <g style={loopStyle(-1)}>
            <path d="M146 100 C100 20 18 40 24 100 C28 150 100 170 146 112 Z" fill={color} />
            <path d="M146 100 C100 20 18 40 24 100 C28 150 100 170 146 112 Z" fill="url(#bowG)" />
            <path d="M138 100 C104 52 56 58 54 100 C54 128 100 136 138 108 Z" fill="#000" fillOpacity=".18" />
          </g>
          <g style={loopStyle(1)}>
            <path d="M154 100 C200 20 282 40 276 100 C272 150 200 170 154 112 Z" fill={color} />
            <path d="M154 100 C200 20 282 40 276 100 C272 150 200 170 154 112 Z" fill="url(#bowG)" />
            <path d="M162 100 C196 52 244 58 246 100 C246 128 200 136 162 108 Z" fill="#000" fillOpacity=".18" />
          </g>
          <g style={{ transformOrigin: "150px 106px", transform: `scale(${1 - untie})`, opacity: 1 - untie, transition: trans }}>
            <rect x="128" y="86" width="44" height="40" rx="14" fill={color} />
            <rect x="128" y="86" width="44" height="40" rx="14" fill="url(#bowG)" />
          </g>
        </svg>
      </div>
      {/* التلميح */}
      <div
        className="absolute left-0 right-0 text-center"
        style={{ bottom: "9%", color: "#fff", textShadow: "0 2px 10px rgba(0,0,0,.65)", opacity: phase === "idle" ? 1 : 0, transition: "opacity .3s", pointerEvents: "none" }}
      >
        <div style={{ fontSize: 22, fontWeight: 700, direction: "rtl" }}>{hint}</div>
        <div style={{ fontSize: 30, marginTop: 6, animation: "bowHint 1.6s ease-in-out infinite", display: "inline-block" }}>👈</div>
      </div>
    </div>
  )
}
