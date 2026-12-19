import { useEffect, useRef, useState } from "react"
import type { Invitation } from "./types"
import { setOpenPhase } from "./PetalsOverlay"

// الفتح بالفيونكا: صورة فيونكا واقعية (public/bow/*.png مقسّمة لأجزاء) فوق خلفية الدعوة.
// الضيف يسحب الشاشة: الفيونكا تنفك حسب السحب (الأذرع تتباعد، العقدة تذوب، الأطراف تنزل)، وبعد ما تنفتح
// الشاشة تتلاشى بهدوء وتنتهي. لو ترك الإصبع قبل ما يكفي ترجع الفيونكا مكانها.
// الإعدادات بـ textStyles["bow-fx"]: hue (تدوير لون الفيونكا بالدرجات)، imageUrl (خلفية؛ فاضي = خلفية الدعوة)، text (نص التلميح).
export function BowOpeningOverlay({ inv }: { inv: Invitation }) {
  const st: any = inv.textStyles?.["bow-fx"] || {}
  const hue: number = Number(st.hue) || 0
  const bg: string = (st.imageUrl || "").trim() || inv.heroBg || ""
  const hint: string = st.text || "اسحبي الشاشة لفتح الدعوة"

  const [p, setP] = useState(0) // تقدّم الفتح 0..1
  const [phase, setPhase] = useState<"idle" | "drag" | "opening" | "closing" | "done">("idle")
  const startRef = useRef<{ x: number; y: number; t: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const bowRef = useRef<HTMLDivElement>(null)
  const tailL = useRef<HTMLDivElement>(null)
  const tailR = useRef<HTMLDivElement>(null)
  const drag = useRef({ dx: 0, dy: 0, active: false }) // موضع الإصبع بالنسبة لبداية السحب

  useEffect(() => {
    setOpenPhase("overlay", phase === "idle" || phase === "drag" || phase === "closing" ? "start" : phase === "opening" ? "video" : null)
    return () => setOpenPhase("overlay", null)
  }, [phase])

  useEffect(() => {
    if (phase !== "opening") return
    const t = setTimeout(() => setPhase("done"), 1100)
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
      if (tailL.current) tailL.current.style.transform = `rotate(${(sp.l.a * 0.5).toFixed(2)}deg)`
      if (tailR.current) tailR.current.style.transform = `rotate(${(sp.r.a * 0.5).toFixed(2)}deg)`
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

  const opening = phase === "opening"
  const closing = phase === "closing"
  const animated = opening || closing
  const trans = animated ? "transform .7s cubic-bezier(.22,.61,.36,1), opacity .7s ease" : "none"
  const u = Math.min(1, p / 0.7) // تقدّم فك الفيونكا
  const ORG = "47.75% 15.7%" // موضع العقدة داخل الصورة
  const part = (name: string, extra: React.CSSProperties) => (
    <img
      src={`/bow/${name}.png`}
      alt=""
      draggable={false}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", transformOrigin: ORG, transition: trans, willChange: "transform, opacity", ...extra }}
    />
  )
  // الحركة: كل الأجزاء تنسحب للداخل باتجاه العقدة (مثل شدّ الفيونكا) وبعدها تختفي
  const late = Math.max(0, (u - 0.8) / 0.2)
  // الأذرع (فوق) تتجمع وتنشد للعقدة، والطرف الطويل يستمر يطول مع السحب وينزل لين يطلع من الشاشة
  const wing = (dir: -1 | 1) =>
    part(dir === -1 ? "wingL" : "wingR", {
      transform: `scale(${1 - u * 0.92}, ${1 - u * 0.75}) rotate(${-dir * u * 14}deg)`,
      opacity: 1 - late,
    })
  // الطرف الطويل مقسوم لقطعتين: القطعة العلوية المستقيمة تتمدد مع السحب، والسفلية تنزل بنفس المقدار (بدون تشويه الشكل)
  const SL = Math.max(0, 1 + u * 2.6) // معامل التمدد
  const TOPY = "18.8%" // بداية القطعة العلوية
  const SHIFT = (SL - 1) * 26.7 // % من الارتفاع
  const thin = 1 - u * 0.3
  const tailLong = (
    <>
      {part("tailRbot", { transform: `translateY(${SHIFT}%) scaleX(${thin})`, transformOrigin: "47.75% 0%" })}
      {part("tailRtop", { transform: `scale(${thin}, ${SL})`, transformOrigin: `47.75% ${TOPY}` })}
    </>
  )
  // الطرف القصير ينسحب فوق مع الأذرع باتجاه العقدة
  const tailShort = part("tailL", {
    transform: `scale(${1 - u * 0.85}, ${1 - u * 0.95}) rotate(${u * 8}deg)`,
    opacity: 1 - late,
  })

  return (
    <div
      ref={box}
      className="absolute inset-0 z-[60] overflow-hidden select-none"
      style={{
        direction: "ltr", touchAction: "none", cursor: phase === "idle" ? "grab" : "grabbing", fontFamily: "Tajawal, sans-serif",
        opacity: opening ? 0 : 1, transition: opening ? "opacity .9s ease .15s" : "none",
        background: bg ? `url("${bg}") center/cover` : "linear-gradient(160deg,#f3e6d6,#e3c9b0 55%,#cfae92)",
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <style>{`
        @keyframes bowHint{0%,100%{transform:translateX(0);opacity:.95}50%{transform:translateX(-14px);opacity:.6}}
      `}</style>
      <div className="absolute inset-0" style={{ background: "rgba(255,246,236,.14)", pointerEvents: "none" }} />
      {/* الفيونكا فقط */}
      <div
        ref={bowRef}
        className="absolute left-1/2"
        style={{
          top: "45%", height: "72%", maxHeight: 740, aspectRatio: "469 / 949", transform: "translate(-50%,-50%)", pointerEvents: "none",
          filter: `${hue ? `hue-rotate(${hue}deg) ` : ""}drop-shadow(0 10px 14px rgba(0,0,0,.35))`,
        }}
      >
        <div ref={tailL} style={{ position: "absolute", inset: 0, transformOrigin: ORG }}>{tailShort}</div>
        <div ref={tailR} style={{ position: "absolute", inset: 0, transformOrigin: ORG }}>{tailLong}</div>
        {wing(-1)}
        {wing(1)}
        {part("knot", { transform: `translateY(${u * 3}%) scale(${1 + Math.sin(Math.min(1, u * 2) * Math.PI) * 0.12 - u * 0.4})`, opacity: 1 })}
      </div>
      {/* التلميح */}
      <div
        className="absolute left-0 right-0 text-center"
        style={{ bottom: "6%", color: "#fff", textShadow: "0 2px 10px rgba(0,0,0,.65)", opacity: phase === "idle" ? 1 : 0, transition: "opacity .3s", pointerEvents: "none" }}
      >
        <div style={{ fontSize: 22, fontWeight: 700, direction: "rtl" }}>{hint}</div>
        <div style={{ fontSize: 30, marginTop: 6, animation: "bowHint 1.6s ease-in-out infinite", display: "inline-block" }}>👈</div>
      </div>
    </div>
  )
}
