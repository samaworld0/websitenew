import { useEffect, useRef, useState } from "react"
import type { Invitation } from "./types"
import { setOpenPhase } from "./PetalsOverlay"

// الفتح بالظرف (طبقة فوق أي قالب): ظرف عاجي بدانتيل وختم، الضغط يفتح الغطاء وتدخل الكاميرا من نافذة الظرف
// لعالم الفيديو (فيديو المقدمة introVideo) بدون تلاشي. الظرف نفسه صور ثابتة بـ /envelope/.
// الإعدادات بـ textStyles["envelope-fx"]: imageUrl = خلفية خلف الظرف (فاضي = داكنة)، hidden = إخفاء الاسم والتاريخ فوق الفيديو.
// المكوّن (envelopeIntro.js) كتبه مصمم خارجي، نستخدمه كما هو.
const DARK_BG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="810" height="1440"><defs><radialGradient id="g" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#3a2226"/><stop offset="1" stop-color="#0d0708"/></radialGradient></defs><rect width="810" height="1440" fill="url(#g)"/></svg>',
  )

export function EnvelopeIntroOverlay({ inv }: { inv: Invitation }) {
  const ref = useRef<HTMLDivElement>(null)
  const [done, setDone] = useState(false)
  const [fade, setFade] = useState(false)
  const [phase, setPhase] = useState<"closed" | "playing">("closed")
  const st: any = inv.textStyles?.["envelope-fx"] || {}

  useEffect(() => {
    setOpenPhase("overlay", done ? null : phase === "closed" ? "start" : "video")
    return () => setOpenPhase("overlay", null)
  }, [phase, done])

  useEffect(() => {
    let api: any
    let dead = false
    const el = ref.current
    if (!el) return
    // @ts-ignore — مكوّن JS جاهز بدون تعريفات أنواع
    import("./envelopeIntro.js").then(() => {
      if (dead) return
      const E = (window as any).EnvelopeIntro
      if (!E) return
      const names = [inv.groom, inv.bride].filter(Boolean)
      api = E.create({
        container: el,
        assetsBase: "/envelope/",
        background: (st.imageUrl || "").trim() || DARK_BG,
        video: inv.introVideo || "/videos/intro.mp4",
        poster: inv.introPoster || null,
        names: st.hidden ? null : names.length ? names : null,
        date: st.hidden ? null : inv.dateGreg || inv.date || null,
        fontFamily: '"Amiri","Noto Naskh Arabic",serif',
        fit: "cover",
        onStart: () => setPhase("playing"),
        onComplete: () => {
          // آخر لقطة فيديو ملو الشاشة، نخفي الطبقة بنعومة وتبان الدعوة تحتها
          setFade(true)
          setTimeout(() => setDone(true), 900)
        },
      })
    })
    return () => {
      dead = true
      try { api?.destroy() } catch { /* */ }
    }
  }, [])

  if (done) return null
  return (
    <div
      ref={ref}
      className="absolute inset-0 z-[60]"
      style={{ opacity: fade ? 0 : 1, transition: "opacity .9s ease", pointerEvents: fade ? "none" : "auto", background: "#0b0708" }}
    />
  )
}
