import { useEffect, useRef, useState } from "react"
import type { Invitation } from "./types"
import { supabase } from "./backend"
import { EditableBackground, EditableButton, EditableText, useEditMode } from "./LiveEditor"

// قسم «تهاني وتبريكات» آخر الدعوة: بطاقات تهاني جاهزة، ضغطة وحدة ترسلها واتساب لرقم العروسين
// (textStyles["contact-phone"].text) أو تنسخها. تدخل بأنيميشن لما الضيف ينزل للقسم وتروح لما يصعد.
const WISHES = [
  "ألف مبروك 🤍💗🎊",
  "مبروك للعروسين 💐",
  "ألف مبروك وبالرفاء والبنين",
  "الله يتمم لكم على خير ويبارك لكم",
  "🙌 Congratulations",
  "So happy for you both 🤍",
  "Best wishes ✨",
  "الف الف مبروك !",
]

// القسم مطفي افتراضياً؛ يتفعّل من تعديل البيانات (textStyles["wishes-section"].hidden === true)
export const isWishesOn = (inv: Pick<Invitation, "textStyles">) => !!(inv.textStyles?.["wishes-section"] as any)?.hidden

// يُستدعى بعد تأكيد الحضور: لو الضيف كتب تبريك (وحضوره «نعم») نحفظه ويطلع بالقسم
export async function postWish(inv: Invitation, name: string, message: string) {
  try {
    await supabase.rpc("add_wish", { p_invitation_id: inv.id as any, p_name: name, p_message: message })
    window.dispatchEvent(new Event("wish-added"))
  } catch {
    /* التبريك ما يوقف تأكيد الحضور */
  }
}

type GuestWish = { id: string; name: string; message: string }

export function WishesSection({ inv }: { inv: Invitation }) {
  const { editable, styles } = useEditMode()
  const ref = useRef<HTMLDivElement | null>(null)
  const [shown, setShown] = useState(false)
  const [toast, setToast] = useState("")
  const phone = ((inv.textStyles?.["contact-phone"] as any)?.text || "").replace(/[^\d+]/g, "")

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") { setShown(true); return }
    // يدخل لما القسم يبان، ويرجع يختفي لما يطلع من الشاشة (صعود أو نزول)
    const io = new IntersectionObserver(([e]) => setShown(e.isIntersecting), { threshold: 0.12 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const [guest, setGuest] = useState<GuestWish[]>([])
  useEffect(() => {
    let off = false
    const load = async () => {
      const { data } = await supabase
        .from("invitation_wishes")
        .select("id,name,message")
        .eq("invitation_id", inv.id as any)
        .order("created_at", { ascending: false })
        .limit(60)
      if (!off && data) setGuest(data as GuestWish[])
    }
    load()
    window.addEventListener("wish-added", load)
    return () => { off = true; window.removeEventListener("wish-added", load) }
  }, [inv.id])
  const removeWish = async (id: string) => {
    if (!window.confirm("حذف هذا التبريك من الدعوة؟")) return
    const { error } = await supabase.from("invitation_wishes").delete().eq("id", id)
    if (!error) setGuest((g) => g.filter((x) => x.id !== id))
  }

  const show = shown || editable
  const send = async (txt: string) => {
    if (editable) return
    if (phone) {
      window.open(`https://wa.me/${phone.replace(/^\+/, "").replace(/^00/, "")}?text=${encodeURIComponent(txt)}`, "_blank")
      return
    }
    try { await navigator.clipboard.writeText(txt); setToast("تم نسخ التهنئة ✓") } catch { setToast(txt) }
    setTimeout(() => setToast(""), 2200)
  }
  const ease = "cubic-bezier(.22,.61,.36,1)"
  const anim = (i: number, from: "up" | "side" = "up"): React.CSSProperties => ({
    opacity: show ? 1 : 0,
    transform: show ? "none" : from === "up" ? "translateY(34px) scale(.96)" : `translateX(${i % 2 ? 40 : -40}px)`,
    filter: show ? "none" : "blur(4px)",
    transition: `opacity .8s ${ease} ${show ? 0.12 * i : 0}s, transform .9s ${ease} ${show ? 0.12 * i : 0}s, filter .8s ${ease} ${show ? 0.12 * i : 0}s`,
  })

  return (
    <EditableBackground id="bg-wishes-section" className="relative overflow-hidden py-20 px-6" style={{ backgroundColor: "#F7F0E4" }}>
      <div ref={ref} className="mx-auto flex w-full max-w-[380px] flex-col items-center text-center">
        <div style={{ ...anim(0), color: "#B8862F", fontSize: 22, letterSpacing: 8 }} aria-hidden>✦ ❀ ✦</div>
        <div style={anim(1)}>
          <EditableText id="wishes-title" as="h2" className="mt-3 text-4xl" style={{ fontFamily: "Amiri, serif", color: "#4A3B2C" }}>
            تهاني وتبريكات
          </EditableText>
        </div>
        <div style={{ ...anim(2), width: 90, height: 1, margin: "16px 0", background: "linear-gradient(90deg,transparent,#B8862F,transparent)" }} aria-hidden />
        <div style={anim(2)}>
          <EditableText id="wishes-sub" as="p" className="mb-8 text-[15px] leading-7" style={{ color: "#8C7A6B" }}>
            شاركينا فرحتنا بكلمة طيبة، اضغطي على التهنئة وترسل للعروسين
          </EditableText>
        </div>
        <div className="flex w-full flex-col gap-3.5">
          {WISHES.map((t, i) => {
            if (styles[`wish-${i + 1}`]?.hidden && !editable) return null
            return (
              <div key={i} style={anim(i + 3, "side")}>
                <EditableButton
                  id="bg-wish-card"
                  onClick={() => send(styles[`wish-${i + 1}`]?.text || t)}
                  className="relative w-full rounded-2xl px-5 py-4 text-[16px] active:scale-[.98]"
                  style={{
                    backgroundColor: "#FFFDF8",
                    color: "#4A3B2C",
                    border: "1px solid rgba(184,134,47,.45)",
                    boxShadow: "0 10px 26px rgba(120,90,40,.10), inset 0 0 0 4px #FFFDF8, inset 0 0 0 5px rgba(184,134,47,.18)",
                    transition: "transform .25s",
                  }}
                >
                  <EditableText id={`wish-${i + 1}`} as="span">{t}</EditableText>
                </EditableButton>
              </div>
            )
          })}
        </div>
        {(guest.length > 0 || editable) && (
          <div className="mt-12 flex w-full flex-col items-center">
            <div style={{ ...anim(WISHES.length + 3), color: "#B8862F", fontSize: 18, letterSpacing: 6 }} aria-hidden>✦</div>
            <div style={anim(WISHES.length + 3)}>
              <EditableText id="wishes-guests-title" as="h3" className="mt-2 text-2xl" style={{ fontFamily: "Amiri, serif", color: "#4A3B2C" }}>
                كلمات أحبتنا
              </EditableText>
            </div>
            {guest.length === 0 && (
              <p className="mt-4 text-xs" style={{ color: "#b0a090" }}>(تظهر هنا تبريكات الضيوف اللي يكتبونها بتأكيد الحضور)</p>
            )}
            <div className="mt-6 flex w-full flex-col gap-4">
              {guest.map((g, i) => (
                <div key={g.id} style={anim(WISHES.length + 4 + Math.min(i, 6), "side")}>
                  <div
                    className="relative rounded-2xl px-5 py-4 text-right"
                    style={{ background: "#FFFDF8", border: "1px solid rgba(184,134,47,.35)", boxShadow: "0 8px 22px rgba(120,90,40,.08)" }}
                  >
                    <span aria-hidden style={{ position: "absolute", top: 4, left: 14, fontSize: 38, lineHeight: 1, color: "rgba(184,134,47,.35)", fontFamily: "serif" }}>”</span>
                    <p className="text-[15px] leading-7" style={{ color: "#4A3B2C", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{g.message}</p>
                    <p className="mt-2 text-sm font-bold" style={{ color: "#B8862F" }}>— {g.name}</p>
                    {editable && (
                      <button type="button" onClick={() => removeWish(g.id)} style={{ position: "absolute", top: 6, right: 8, fontSize: 11, color: "#c0392b", border: "1px solid #c0392b", borderRadius: 999, padding: "1px 8px", background: "#fff" }}>
                        حذف
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <div style={{ ...anim(WISHES.length + 3), marginTop: 36, color: "#B8862F", fontSize: 18, letterSpacing: 6 }} aria-hidden>✿ ✿ ✿</div>
      </div>
      <div
        className="fixed left-1/2 -translate-x-1/2 rounded-full px-5 py-2 text-sm"
        style={{ bottom: 100, background: "rgba(40,30,25,.88)", color: "#fff", opacity: toast ? 1 : 0, transition: "opacity .4s", pointerEvents: "none", zIndex: 60 }}
      >
        {toast}
      </div>
    </EditableBackground>
  )
}
