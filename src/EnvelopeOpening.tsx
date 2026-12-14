import { useEffect, useState } from "react"
import type { Invitation } from "./types"
import { setOpenPhase } from "./PetalsOverlay"

// الفتح بالظرف (طبقة فوق أي قالب): ظرف يُفتح بالضغط، وجواه كرت (صورة PNG) أو فاضي، وبعدها ندخل للدعوة.
// الإعدادات بـ textStyles["envelope-fx"]:
//   imageUrl  = صورة الظرف المقفل (PNG)، فاضي = ظرف مرسوم بالكود
//   openUrl   = صورة الظرف المفتوح (يفضّل داخله شفاف) — تنعرض بعد الضغط
//   insideUrl = صورة PNG تطلع من داخل الظرف (كرت)، فاضي = فاضي من الداخل وتنكشف الدعوة
//   bgUrl     = خلفية خلف الظرف، فاضي = خلفية الدعوة الأولى مموّهة
//   color     = لون الظرف المرسوم
export function envelopeConfig(inv: Pick<Invitation, "textStyles">) {
  const st: any = inv.textStyles?.["envelope-fx"] || {}
  const s = (v: any) => (typeof v === "string" ? v.trim() : "")
  return {
    closed: s(st.imageUrl),
    open: s(st.openUrl),
    inside: s(st.insideUrl),
    bg: s(st.bgUrl),
    color: /^#[0-9a-f]{6}$/i.test(s(st.color)) ? s(st.color) : "#f1cfcf",
  }
}

type Phase = "closed" | "opening" | "rising" | "entering" | "done"
const EASE = "cubic-bezier(.22,.8,.25,1)"

export function EnvelopeOpeningOverlay({ inv }: { inv: Invitation }) {
  const cfg = envelopeConfig(inv)
  const [phase, setPhase] = useState<Phase>("closed")
  useEffect(() => {
    setOpenPhase("overlay", phase === "closed" ? "start" : phase === "done" ? null : "video")
    return () => setOpenPhase("overlay", null)
  }, [phase])
  useEffect(() => {
    const next: Partial<Record<Phase, [Phase, number]>> = {
      opening: ["rising", cfg.closed && !cfg.open ? 100 : 950],
      rising: ["entering", cfg.inside ? 1500 : 500],
      entering: ["done", 1500],
    }
    const n = next[phase]
    if (!n) return
    const t = setTimeout(() => setPhase(n[0]), n[1])
    return () => clearTimeout(t)
  }, [phase, cfg.closed, cfg.open, cfg.inside])
  const [flapTop, setFlapTop] = useState(true)
  useEffect(() => {
    if (phase !== "opening") return
    const t = setTimeout(() => setFlapTop(false), 380)
    return () => clearTimeout(t)
  }, [phase])
  if (phase === "done") return null

  const opened = phase !== "closed"
  const risen = phase === "rising" || phase === "entering"
  const entering = phase === "entering"
  const bg = cfg.bg || inv.heroBg || ""
  const pieces: { clip: string; shade: number }[] = [
    { clip: "polygon(0 0, 50% 58%, 0 100%)", shade: 0.97 },
    { clip: "polygon(100% 0, 100% 100%, 50% 58%)", shade: 0.97 },
    { clip: "polygon(0 100%, 100% 100%, 50% 58%)", shade: 1.04 },
  ]
  const tint = (b: number) => ({ background: cfg.color, filter: `brightness(${b})` })
  const card = cfg.inside ? (
    <img
      src={cfg.inside}
      alt=""
      draggable={false}
      style={{
        position: "absolute", left: "7%", width: "86%", top: "4%", height: "88%", objectFit: "cover", borderRadius: 6,
        boxShadow: "0 6px 20px rgba(0,0,0,.22)",
        transform: risen ? "translate3d(0,-58%,0) scale(1.03)" : "translate3d(0,0,0)",
        transition: `transform 1.3s ${EASE}`, zIndex: 1,
      }}
    />
  ) : null

  return (
    <div
      className="absolute inset-0 z-[60] overflow-hidden"
      style={{ pointerEvents: phase === "closed" ? "auto" : "none", direction: "ltr", fontFamily: "Tajawal, sans-serif" }}
      onClick={() => phase === "closed" && setPhase("opening")}
    >
      <div
        className="absolute inset-0"
        style={{
          background: bg ? `center/cover url("${bg}")` : "linear-gradient(160deg,#f8ece7,#e9d3cf)",
          filter: bg ? "blur(6px) saturate(1.05)" : "none",
          transform: bg ? "scale(1.05)" : "none",
          opacity: entering ? 0 : 1,
          transition: "opacity 1.2s ease-in-out",
        }}
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ perspective: 1300 }}>
        <div
          style={{
            width: "min(88vw, 440px)",
            position: "relative",
            transformOrigin: "50% 40%",
            transform: entering ? "scale(7)" : "scale(1)",
            opacity: entering ? 0 : 1,
            transition: `transform 1.5s cubic-bezier(.55,.05,.85,.4), opacity 1.1s ease-in 0.35s`,
            filter: "drop-shadow(0 18px 28px rgba(60,30,30,.35))",
            willChange: "transform",
          }}
        >
          {cfg.closed ? (
            <div style={{ position: "relative" }}>
              {card && <div style={{ position: "absolute", inset: 0 }}>{card}</div>}
              <img src={cfg.closed} alt="" draggable={false} style={{ width: "100%", display: "block", position: "relative", zIndex: 2, opacity: opened && cfg.open ? 0 : 1, transition: "opacity .5s", transform: opened && !cfg.open ? "scale(1.04)" : "none" }} />
              {cfg.open && (
                <img src={cfg.open} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", zIndex: 2, opacity: opened ? 1 : 0, transition: "opacity .5s" }} />
              )}
            </div>
          ) : (
            <div style={{ position: "relative", width: "100%", aspectRatio: "1.45 / 1" }}>
              {card}
              {/* غطاء الظرف: يدور على حافته العلوية */}
              <div
                style={{
                  position: "absolute", inset: 0, transformOrigin: "50% 0%", transformStyle: "preserve-3d",
                  transform: opened ? "rotateX(-180deg)" : "rotateX(0deg)",
                  transition: `transform .9s ${EASE}`, zIndex: flapTop ? 5 : 0,
                }}
              >
                <div style={{ position: "absolute", inset: 0, clipPath: "polygon(0 0, 100% 0, 50% 58%)", backfaceVisibility: "hidden", ...tint(1.02) }} />
                <div style={{ position: "absolute", inset: 0, clipPath: "polygon(0 0, 100% 0, 50% 58%)", backfaceVisibility: "hidden", transform: "rotateY(180deg)", background: "#fffaf6" }} />
              </div>
              {pieces.map((p, i) => (
                <div key={i} style={{ position: "absolute", inset: 0, clipPath: p.clip, zIndex: 2, ...tint(p.shade) }} />
              ))}
              {/* ختم الشمع */}
              <div
                style={{
                  position: "absolute", left: "50%", top: "58%", width: 58, height: 58, marginLeft: -29, marginTop: -29,
                  borderRadius: "50%", zIndex: 6, display: "flex", alignItems: "center", justifyContent: "center",
                  background: "radial-gradient(circle at 35% 30%, #e7c4c0, #b98279 70%)", boxShadow: "0 3px 8px rgba(80,30,30,.35)",
                  color: "#fff7f2", fontSize: 16, fontWeight: 700, opacity: opened ? 0 : 1, transition: "opacity .3s",
                }}
              >
                {(inv.groom || "").trim().charAt(0)}{(inv.bride || "").trim().charAt(0)}
              </div>
            </div>
          )}
        </div>
        <div
          className="text-center"
          style={{ marginTop: 28, color: "#6b4a47", fontSize: 15, fontWeight: 700, letterSpacing: ".04em", opacity: phase === "closed" ? 0.85 : 0, transition: "opacity .4s", direction: "rtl" }}
        >
          اضغط لفتح الدعوة
        </div>
      </div>
    </div>
  )
}
