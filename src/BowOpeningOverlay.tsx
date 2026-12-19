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
  const bowRef = useRef<HTMLDivElement>(null)
  const tailL = useRef<SVGGElement>(null)
  const tailR = useRef<SVGGElement>(null)
  const drag = useRef({ dx: 0, dy: 0, active: false }) // موضع الإصبع بالنسبة لبداية السحب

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

  // تفاعل الفيونكا: الأطراف تتأرجح بنابض عكس اتجاه الإصبع، والفيونكا كلها تميل وتتبع الإصبع شوي
  useEffect(() => {
    if (phase === "done" || phase === "opening") return
    let raf = 0
    const sp = { l: { a: 0, v: 0 }, r: { a: 0, v: 0 }, x: 0, y: 0, rot: 0 }
    const t0 = performance.now()
    const tick = (now: number) => {
      const { dx, dy, active } = drag.current
      const sway = Math.sin((now - t0) / 650) * (active ? 0.5 : 2.2)
      const tgtL = Math.max(-40, Math.min(40, -dx * 0.22)) + sway
      const tgtR = Math.max(-40, Math.min(40, -dx * 0.22)) - sway * 0.8
      for (const [k, tg] of [["l", tgtL], ["r", tgtR]] as const) {
        const o = sp[k]
        o.v += (tg - o.a) * 0.09
        o.v *= 0.9
        o.a += o.v
      }
      tailL.current?.setAttribute("transform", `rotate(${sp.l.a.toFixed(2)} 200 165)`)
      tailR.current?.setAttribute("transform", `rotate(${sp.r.a.toFixed(2)} 200 165)`)
      const tx = active ? Math.max(-26, Math.min(26, dx * 0.18)) : 0
      const ty = active ? Math.max(-26, Math.min(26, dy * 0.18)) : 0
      const tr = active ? Math.max(-10, Math.min(10, dx * 0.04)) : 0
      sp.x += (tx - sp.x) * 0.2; sp.y += (ty - sp.y) * 0.2; sp.rot += (tr - sp.rot) * 0.2
      if (bowRef.current) bowRef.current.style.transform = `translate(-50%,-50%) translate(${sp.x.toFixed(1)}px, ${sp.y.toFixed(1)}px) rotate(${sp.rot.toFixed(2)}deg)`
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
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
    drag.current = { dx: 0, dy: 0, active: true }
    setPhase("drag")
  }
  const move = (e: React.PointerEvent) => {
    if (phase !== "drag" || !startRef.current) return
    drag.current.dx = e.clientX - startRef.current.x
    drag.current.dy = e.clientY - startRef.current.y
    setP(dist(e))
  }
  const up = (e: React.PointerEvent) => {
    if (phase !== "drag" || !startRef.current) return
    const d = dist(e)
    const fast = Date.now() - startRef.current.t < 350 && d > 0.2 // سحبة سريعة قصيرة تكفي
    startRef.current = null
    drag.current = { dx: 0, dy: 0, active: false }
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

  // الفيونكا: SVG مركزي (بدون أي قص بالحواف). الأذرع تتباعد وتخف، العقدة تصغر، الأطراف تنزل
  const loopStyle = (dir: -1 | 1): React.CSSProperties => ({
    transformOrigin: "200px 150px",
    transformBox: "view-box" as any,
    transform: `translate(${dir * untie * 90}px, ${untie * 24}px) rotate(${dir * untie * 32}deg) scale(${1 + untie * 0.2}, ${1 - untie * 0.45})`,
    opacity: 1 - untie * 0.97,
    transition: trans,
  })
  const tailStyle = (dir: -1 | 1): React.CSSProperties => ({
    transformOrigin: "200px 165px",
    transformBox: "view-box" as any,
    transform: `translate(${dir * untie * 60}px, ${untie * 380}px) rotate(${dir * untie * 55}deg)`,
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
      `}</style>
      {half("left")}
      {half("right")}
      {/* الفيونكا بالنص (واقعية: ساتان بلمعة وطيّات وظلال، وتتفاعل مع الإصبع) */}
      <div
        ref={bowRef}
        className="absolute left-1/2 top-1/2"
        style={{ width: "min(92vw, 440px)", aspectRatio: "400 / 320", transform: "translate(-50%,-50%)", pointerEvents: "none", overflow: "visible" }}
      >
        <svg viewBox="0 0 400 320" width="100%" height="100%" style={{ overflow: "visible" }}>
          <defs>
            <linearGradient id="bwSheen" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#000" stopOpacity=".42" />
              <stop offset=".22" stopColor="#fff" stopOpacity=".55" />
              <stop offset=".42" stopColor="#fff" stopOpacity="0" />
              <stop offset=".7" stopColor="#fff" stopOpacity=".3" />
              <stop offset="1" stopColor="#000" stopOpacity=".38" />
            </linearGradient>
            <linearGradient id="bwSheenV" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity=".5" />
              <stop offset=".35" stopColor="#fff" stopOpacity="0" />
              <stop offset="1" stopColor="#000" stopOpacity=".4" />
            </linearGradient>
            <radialGradient id="bwKnot" cx=".35" cy=".3" r=".9">
              <stop offset="0" stopColor="#fff" stopOpacity=".6" />
              <stop offset=".5" stopColor="#fff" stopOpacity="0" />
              <stop offset="1" stopColor="#000" stopOpacity=".45" />
            </radialGradient>
            <filter id="bwShadow" x="-30%" y="-30%" width="160%" height="170%">
              <feDropShadow dx="0" dy="9" stdDeviation="7" floodColor="#000" floodOpacity=".4" />
            </filter>
            <filter id="bwSoft"><feGaussianBlur stdDeviation="2.2" /></filter>
          </defs>
          <g filter="url(#bwShadow)">
            {/* الأطراف (خلف) */}
            {([-1, 1] as const).map((dir) => (
              <g key={"t" + dir} style={tailStyle(dir)}>
                <g ref={dir === -1 ? tailL : tailR}>
                  <g transform={dir === 1 ? "translate(400,0) scale(-1,1)" : undefined}>
                    <path d="M186 162 C172 205 146 240 118 292 L144 281 L160 312 C182 258 208 220 216 164 Z" fill={color} />
                    <path d="M186 162 C172 205 146 240 118 292 L144 281 L160 312 C182 258 208 220 216 164 Z" fill="url(#bwSheen)" />
                    <path d="M186 162 C172 205 146 240 118 292 L144 281 L160 312 C182 258 208 220 216 164 Z" fill="url(#bwSheenV)" opacity=".55" />
                    <path d="M196 170 C184 214 160 250 138 292" stroke="#fff" strokeOpacity=".35" strokeWidth="2.5" fill="none" filter="url(#bwSoft)" />
                    <path d="M205 172 C196 214 176 246 154 298" stroke="#000" strokeOpacity=".18" strokeWidth="2" fill="none" />
                  </g>
                </g>
              </g>
            ))}
            {/* الأذرع */}
            {([-1, 1] as const).map((dir) => (
              <g key={"l" + dir} style={loopStyle(dir)}>
                <g transform={dir === 1 ? "translate(400,0) scale(-1,1)" : undefined}>
                  <path
                    fillRule="evenodd"
                    d="M190 146 C168 70 70 30 30 88 C-4 140 56 222 192 168 Z M176 146 C158 96 92 72 64 104 C44 130 92 184 176 158 Z"
                    fill={color}
                  />
                  <path
                    fillRule="evenodd"
                    d="M190 146 C168 70 70 30 30 88 C-4 140 56 222 192 168 Z M176 146 C158 96 92 72 64 104 C44 130 92 184 176 158 Z"
                    fill="url(#bwSheen)"
                  />
                  {/* الوجه الداخلي للشريط (أغمق) */}
                  <path d="M176 146 C158 96 92 72 64 104 C44 130 92 184 176 158" fill="none" stroke="#000" strokeOpacity=".28" strokeWidth="6" strokeLinejoin="round" />
                  {/* لمعة الساتان */}
                  <path d="M170 130 C146 80 84 52 46 96" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="5" strokeLinecap="round" filter="url(#bwSoft)" />
                  <path d="M60 150 C96 190 140 184 176 168" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="4" strokeLinecap="round" filter="url(#bwSoft)" />
                  {/* طيّات قرب العقدة */}
                  <path d="M182 140 C160 120 140 108 118 104" stroke="#000" strokeOpacity=".22" strokeWidth="1.6" fill="none" />
                  <path d="M184 150 C160 144 138 140 112 150" stroke="#000" strokeOpacity=".2" strokeWidth="1.6" fill="none" />
                  <path d="M182 160 C160 168 140 176 118 176" stroke="#000" strokeOpacity=".22" strokeWidth="1.6" fill="none" />
                </g>
              </g>
            ))}
            {/* العقدة */}
            <g style={{ transformOrigin: "200px 152px", transformBox: "view-box" as any, transform: `scale(${1 - untie})`, opacity: 1 - untie, transition: trans }}>
              <path d="M174 126 C186 120 214 120 226 126 C232 142 232 162 226 178 C214 184 186 184 174 178 C168 162 168 142 174 126 Z" fill={color} />
              <path d="M174 126 C186 120 214 120 226 126 C232 142 232 162 226 178 C214 184 186 184 174 178 C168 162 168 142 174 126 Z" fill="url(#bwKnot)" />
              <path d="M186 124 C182 146 182 160 186 180 M200 122 C198 146 198 162 200 182 M214 124 C218 146 218 160 214 180" stroke="#000" strokeOpacity=".2" strokeWidth="1.5" fill="none" />
              <path d="M180 132 C192 128 208 128 220 132" stroke="#fff" strokeOpacity=".5" strokeWidth="3" strokeLinecap="round" fill="none" filter="url(#bwSoft)" />
            </g>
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
