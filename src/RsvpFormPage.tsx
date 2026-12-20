import { useEffect, useState } from "react"
import type { Invitation } from "./types"
import { loadInvitations, saveInvitationMerged, submitRSVP, uploadMedia } from "./backend"
import { isQrEnabled, registerRsvpQr, RsvpQrCard, siteBase } from "./rsvpQr"
import { isWishesOn, postWish } from "./WishesSection"

// نموذج تأكيد حضور مستقل لكل دعوة (رابط ?rsvp=ID) — تصميمه يتحكم فيه الأدمن
// من زر «🧾 نموذج الحضور» على كرت الدعوة. الإعدادات تتخزن بدون أي عمود جديد:
// textStyles["rsvp-form"].text = JSON. تأكيدات الحضور تروح لنفس الجداول
// (rsvps + الشيت + الباركود) مثل نموذج الدعوة بالضبط.

export interface RsvpFormCfg {
  pageBg: string
  pageBgImage: string
  cardBg: string
  textColor: string
  accent: string
  btnText: string
  font: string
  radius: number
  topImage: string
  title: string
  subtitle: string
  nameLabel: string
  namePh: string
  attendLabel: string
  yes: string
  no: string
  compLabel: string
  noteLabel: string
  notePh: string
  submit: string
  success: string
  showComp: boolean
  showNote: boolean
}

export const RSVP_FORM_DEFAULTS: RsvpFormCfg = {
  pageBg: "#FAF7F2",
  pageBgImage: "",
  cardBg: "#ffffff",
  textColor: "#3D312A",
  accent: "#D4AF37",
  btnText: "#2C1810",
  font: "Tajawal",
  radius: 24,
  topImage: "",
  title: "تأكيد الحضور",
  subtitle: "يسعدنا تأكيد حضوركم",
  nameLabel: "الاسم الكريم",
  namePh: "اكتب اسمك",
  attendLabel: "هل ستحضر؟",
  yes: "نعم، سأحضر",
  no: "أعتذر عن الحضور",
  compLabel: "عدد المرافقين",
  noteLabel: "رسالة أو ملاحظة (اختياري)",
  notePh: "اكتب رسالتك هنا",
  submit: "إرسال التأكيد",
  success: "شكراً لك، تم تسجيل ردّك 🤍",
  showComp: true,
  showNote: true,
}

export const RSVP_FORM_FONTS = ["Tajawal", "Cairo", "Almarai", "Amiri", "Aref Ruqaa", "Changa", "El Messiri", "Reem Kufi", "Lemonada", "Harmattan"]

const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : d)
const str = (v: unknown, d: string) => (typeof v === "string" ? v : d)

export function rsvpFormConfig(inv: Pick<Invitation, "textStyles">): RsvpFormCfg {
  const D = RSVP_FORM_DEFAULTS
  let o: any = {}
  try {
    const t = (inv.textStyles?.["rsvp-form"] as any)?.text
    o = t ? JSON.parse(t) : {}
  } catch {
    o = {}
  }
  const r = Number(o.radius)
  return {
    pageBg: hex(o.pageBg, D.pageBg),
    pageBgImage: str(o.pageBgImage, ""),
    cardBg: hex(o.cardBg, D.cardBg),
    textColor: hex(o.textColor, D.textColor),
    accent: hex(o.accent, D.accent),
    btnText: hex(o.btnText, D.btnText),
    font: RSVP_FORM_FONTS.includes(o.font) ? o.font : D.font,
    radius: r >= 0 && r <= 40 ? r : D.radius,
    topImage: str(o.topImage, ""),
    title: str(o.title, D.title),
    subtitle: str(o.subtitle, D.subtitle),
    nameLabel: str(o.nameLabel, D.nameLabel),
    namePh: str(o.namePh, D.namePh),
    attendLabel: str(o.attendLabel, D.attendLabel),
    yes: str(o.yes, D.yes),
    no: str(o.no, D.no),
    compLabel: str(o.compLabel, D.compLabel),
    noteLabel: str(o.noteLabel, D.noteLabel),
    notePh: str(o.notePh, D.notePh),
    submit: str(o.submit, D.submit),
    success: str(o.success, D.success),
    showComp: o.showComp !== false,
    showNote: o.showNote !== false,
  }
}

function useGoogleFont(font: string) {
  useEffect(() => {
    if (!font) return
    const id = `rsvp-font-${font.replace(/\s+/g, "-")}`
    if (document.getElementById(id)) return
    const l = document.createElement("link")
    l.id = id
    l.rel = "stylesheet"
    l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(/%20/g, "+")}:wght@400;700&display=swap`
    document.head.appendChild(l)
  }, [font])
}

// عرض النموذج نفسه: يُستخدم بالصفحة الفعلية وبالمعاينة داخل المحرر (preview = بدون حفظ حقيقي)
export function RsvpFormView({
  inv,
  cfg,
  preview,
}: {
  inv: Invitation
  cfg: RsvpFormCfg
  preview?: boolean
}) {
  useGoogleFont(cfg.font)
  const [name, setName] = useState("")
  const [attendance, setAttendance] = useState("نعم")
  const [comp, setComp] = useState(0)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [qrId, setQrId] = useState("")
  const [err, setErr] = useState("")

  const noCompanions = !!inv.textStyles?.["rsvp-companions"]?.hidden || !cfg.showComp
  const maxComp = Math.max(0, Math.min(20, (inv.textStyles?.["rsvp-companions"] as any)?.max ?? 20))
  const qrOn = isQrEnabled(inv)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) {
      setErr("اكتب اسمك من فضلك")
      return
    }
    setErr("")
    if (preview) {
      setDone(true)
      return
    }
    setBusy(true)
    try {
      const companions = attendance === "نعم" && !noCompanions ? comp : 0
      if (qrOn && attendance === "نعم") {
        const r = await registerRsvpQr(inv, name, attendance, companions, note)
        if (r.full) {
          setErr("عذراً، اكتمل العدد المحدد ولا يمكن تأكيد الحضور.")
          return
        }
        if (r.dup) {
          setErr("سبق وسجّلت حضورك من هذا الجهاز، ولا يمكن إنشاء باركود ثاني.")
          return
        }
        if (r.existing && r.id) {
          if (r.name) setName(r.name)
          setQrId(r.id)
          setDone(true)
          return
        }
        if (r.id) setQrId(r.id)
        else {
          setErr("تعذّر تسجيل الحضور، حاول مرة ثانية.")
          return
        }
      }
      if (inv.sheetId) {
        const res = await submitRSVP({ sheetId: inv.sheetId, name, attendance, companions, message: note })
        if (!res.success) console.error("فشل إرسال تأكيد الحضور للشيت")
      }
      if (isWishesOn(inv) && attendance === "نعم" && note.trim()) void postWish(inv, name, note)
      setDone(true)
    } finally {
      setBusy(false)
    }
  }

  const ff = `"${cfg.font}", Tahoma, sans-serif`
  const field: React.CSSProperties = {
    width: "100%",
    padding: "12px 14px",
    borderRadius: Math.min(cfg.radius, 16),
    border: `1.5px solid ${cfg.accent}66`,
    background: "#ffffff",
    color: "#2b2b2b",
    fontFamily: ff,
    fontSize: 16,
    outline: "none",
  }
  const label: React.CSSProperties = { display: "block", fontWeight: 700, marginBottom: 8, fontSize: 15 }

  return (
    <div
      dir="rtl"
      style={{
        minHeight: "100%",
        background: cfg.pageBgImage ? `${cfg.pageBg} url(${cfg.pageBgImage}) center/cover no-repeat` : cfg.pageBg,
        color: cfg.textColor,
        fontFamily: ff,
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-start",
        padding: "28px 16px",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 440,
          background: cfg.cardBg,
          borderRadius: cfg.radius,
          boxShadow: "0 10px 40px rgba(0,0,0,.12)",
          border: `1.5px solid ${cfg.accent}55`,
          overflow: "hidden",
        }}
      >
        {cfg.topImage && <img src={cfg.topImage} alt="" style={{ width: "100%", display: "block", maxHeight: 240, objectFit: "cover" }} />}
        <div style={{ padding: "26px 22px 28px" }}>
          <h1 style={{ fontSize: 26, fontWeight: 700, textAlign: "center", margin: 0 }}>{cfg.title}</h1>
          {cfg.subtitle && <p style={{ textAlign: "center", opacity: 0.75, margin: "8px 0 0", fontSize: 15 }}>{cfg.subtitle}</p>}
          <div style={{ width: 54, height: 3, background: cfg.accent, borderRadius: 3, margin: "16px auto 22px" }} />

          {done ? (
            <div style={{ textAlign: "center" }}>
              <p style={{ fontSize: 18, fontWeight: 700, margin: "6px 0 18px", lineHeight: 1.8 }}>{cfg.success}</p>
              {qrId ? (
                <RsvpQrCard inv={inv} qrId={qrId} name={name} />
              ) : qrOn && preview && attendance === "نعم" ? (
                <p style={{ opacity: 0.6, fontSize: 13 }}>(هنا يظهر باركود الضيف بعد التأكيد)</p>
              ) : null}
            </div>
          ) : (
            <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div>
                <label style={label}>{cfg.nameLabel}</label>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder={cfg.namePh} style={field} maxLength={80} />
              </div>

              <div>
                <label style={label}>{cfg.attendLabel}</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  {[
                    { v: "نعم", t: cfg.yes },
                    { v: "لا", t: cfg.no },
                  ].map((o) => {
                    const on = attendance === o.v
                    return (
                      <button
                        key={o.v}
                        type="button"
                        onClick={() => setAttendance(o.v)}
                        style={{
                          padding: "12px 8px",
                          borderRadius: Math.min(cfg.radius, 16),
                          fontFamily: ff,
                          fontSize: 15,
                          fontWeight: 700,
                          cursor: "pointer",
                          border: `2px solid ${cfg.accent}`,
                          background: on ? cfg.accent : "transparent",
                          color: on ? cfg.btnText : cfg.textColor,
                        }}
                      >
                        {o.t}
                      </button>
                    )
                  })}
                </div>
              </div>

              {attendance === "نعم" && !noCompanions && (
                <div>
                  <label style={label}>{cfg.compLabel}</label>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18 }}>
                    <button
                      type="button"
                      onClick={() => setComp((c) => Math.max(0, c - 1))}
                      style={{ width: 44, height: 44, borderRadius: 999, border: `2px solid ${cfg.accent}`, background: "transparent", color: cfg.textColor, fontSize: 22, cursor: "pointer" }}
                    >
                      −
                    </button>
                    <span style={{ fontSize: 24, fontWeight: 700, minWidth: 36, textAlign: "center" }}>{comp}</span>
                    <button
                      type="button"
                      onClick={() => setComp((c) => Math.min(maxComp, c + 1))}
                      style={{ width: 44, height: 44, borderRadius: 999, border: `2px solid ${cfg.accent}`, background: "transparent", color: cfg.textColor, fontSize: 22, cursor: "pointer" }}
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              {cfg.showNote && (
                <div>
                  <label style={label}>{cfg.noteLabel}</label>
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={cfg.notePh} rows={3} maxLength={500} style={{ ...field, resize: "none" }} />
                </div>
              )}

              {err && <p style={{ color: "#c0392b", textAlign: "center", fontSize: 14, margin: 0 }}>{err}</p>}

              <button
                type="submit"
                disabled={busy}
                style={{
                  padding: "14px",
                  borderRadius: 999,
                  border: "none",
                  background: cfg.accent,
                  color: cfg.btnText,
                  fontFamily: ff,
                  fontWeight: 700,
                  fontSize: 17,
                  cursor: "pointer",
                  opacity: busy ? 0.6 : 1,
                }}
              >
                {busy ? "..." : cfg.submit}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

// الصفحة الفعلية للضيوف: ?rsvp=ID
export function RsvpFormPage({ id }: { id: string }) {
  const [inv, setInv] = useState<Invitation | null | undefined>(undefined)
  useEffect(() => {
    loadInvitations().then((list) => setInv(list ? list.find((i) => String(i.id) === id) || null : null))
  }, [id])
  useEffect(() => {
    document.title = "تأكيد الحضور"
  }, [])
  if (inv === undefined)
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#fefcf8", color: "#8a7561" }} dir="rtl">
        ...جارٍ التحميل
      </div>
    )
  if (!inv)
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#fefcf8", color: "#8a7561" }} dir="rtl">
        تعذّر العثور على الدعوة
      </div>
    )
  const cfg = rsvpFormConfig(inv)
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <RsvpFormView inv={inv} cfg={cfg} />
    </div>
  )
}

export const rsvpFormLink = (inv: Pick<Invitation, "id">) => `${siteBase()}/?rsvp=${inv.id}`

// ---------------------------------------------------------------------------
// محرر الأدمن (نافذة)
// ---------------------------------------------------------------------------
export function RsvpFormEditor({
  inv,
  onClose,
  onSaved,
}: {
  inv: Invitation
  onClose: () => void
  onSaved: () => void
}) {
  const [cfg, setCfg] = useState<RsvpFormCfg>(() => rsvpFormConfig(inv))
  const [tab, setTab] = useState<"edit" | "view">("edit")
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState("")
  const [up, setUp] = useState("")
  const link = rsvpFormLink(inv)
  const set = <K extends keyof RsvpFormCfg>(k: K, v: RsvpFormCfg[K]) => setCfg((c) => ({ ...c, [k]: v }))

  const pick = async (k: "pageBgImage" | "topImage", f: File | undefined) => {
    if (!f) return
    setUp(k)
    const r = await uploadMedia(f, "rsvp-form")
    setUp("")
    if (r.success && r.url) set(k, r.url)
    else setMsg("تعذّر رفع الصورة")
  }

  const save = async () => {
    setSaving(true)
    setMsg("")
    const prev = inv.textStyles || {}
    const r = await saveInvitationMerged(inv, {
      ...inv,
      textStyles: { ...prev, "rsvp-form": { ...(prev["rsvp-form"] || {}), text: JSON.stringify(cfg) } },
    })
    setSaving(false)
    if (!r.success) {
      setMsg("تعذّر الحفظ، حاول مرة ثانية")
      return
    }
    setMsg("✅ تم الحفظ")
    onSaved()
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setMsg("✅ تم نسخ الرابط")
    } catch {
      window.prompt("انسخي الرابط:", link)
    }
  }

  const box = "rounded-2xl border border-[#efe6d3] bg-white p-4 space-y-3"
  const lbl = "block text-xs font-bold text-[#6b5a48] mb-1"
  const inp = "w-full px-3 py-2 rounded-xl border border-[#e4d8bd] text-sm bg-white"
  const color = (k: "pageBg" | "cardBg" | "textColor" | "accent" | "btnText", t: string) => (
    <label className="flex items-center gap-2 text-xs font-bold text-[#6b5a48]">
      <input type="color" value={cfg[k]} onChange={(e) => set(k, e.target.value)} className="w-9 h-9 rounded cursor-pointer border border-[#e4d8bd]" />
      {t}
    </label>
  )
  const text = (k: keyof RsvpFormCfg, t: string) => (
    <div>
      <label className={lbl}>{t}</label>
      <input className={inp} value={String(cfg[k])} onChange={(e) => set(k, e.target.value as never)} />
    </div>
  )
  const image = (k: "pageBgImage" | "topImage", t: string) => (
    <div>
      <label className={lbl}>{t}</label>
      <div className="flex items-center gap-2">
        <label className="px-3 py-2 rounded-xl text-xs font-bold bg-[#4A2B32] text-white cursor-pointer">
          {up === k ? "جارٍ الرفع..." : cfg[k] ? "تغيير الصورة" : "رفع صورة"}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(k, e.target.files?.[0])} />
        </label>
        {cfg[k] && (
          <button type="button" onClick={() => set(k, "")} className="px-3 py-2 rounded-xl text-xs font-bold border border-red-200 text-red-600">
            إزالة
          </button>
        )}
      </div>
    </div>
  )

  return (
    <div className="fixed inset-0 z-[300] bg-black/50 flex items-stretch justify-center" dir="rtl">
      <div className="bg-[#fbf8f1] w-full max-w-6xl m-0 md:m-4 md:rounded-3xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#efe6d3] bg-white">
          <h2 className="font-bold text-[#4A2B32]">🧾 نموذج تأكيد الحضور</h2>
          <button onClick={onClose} className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#e4d8bd]">
            إغلاق ✕
          </button>
        </div>

        <div className="md:hidden flex gap-2 p-2 bg-white border-b border-[#efe6d3]">
          {(["edit", "view"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`flex-1 py-2 rounded-full text-xs font-bold ${tab === t ? "bg-[#4A2B32] text-white" : "bg-[#f3ecd9] text-[#6b5a48]"}`}>
              {t === "edit" ? "التعديل" : "المعاينة"}
            </button>
          ))}
        </div>

        <div className="flex-1 min-h-0 md:grid md:grid-cols-[1fr_440px]">
          <div className={`${tab === "edit" ? "block" : "hidden"} md:block overflow-y-auto p-4 space-y-4`}>
            <div className={box}>
              <p className="text-xs font-bold text-[#6b5a48]">🔗 رابط النموذج (حطيه في كانفا)</p>
              <input readOnly value={link} onFocus={(e) => e.target.select()} className={inp + " text-left"} dir="ltr" />
              <div className="flex gap-2 flex-wrap">
                <button onClick={copy} className="px-3 py-2 rounded-full text-xs font-bold bg-[#25D366] text-white">
                  نسخ الرابط
                </button>
                <a href={link} target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-full text-xs font-bold border border-[#e4d8bd] bg-white">
                  فتح الصفحة
                </a>
              </div>
              <p className="text-[11px] text-[#8a7561] leading-relaxed">الرابط يشتغل بعد ما تضغطين «حفظ التصميم». أي تعديل لاحق ينعكس على نفس الرابط.</p>
            </div>

            <div className={box}>
              <p className="text-sm font-bold text-[#4A2B32]">🎨 الألوان والشكل</p>
              <div className="grid grid-cols-2 gap-3">
                {color("pageBg", "لون الخلفية")}
                {color("cardBg", "لون البطاقة")}
                {color("textColor", "لون الكتابة")}
                {color("accent", "لون الأزرار والإطار")}
                {color("btnText", "لون كتابة الزر")}
              </div>
              <div>
                <label className={lbl}>استدارة الزوايا ({cfg.radius})</label>
                <input type="range" min={0} max={40} value={cfg.radius} onChange={(e) => set("radius", Number(e.target.value))} className="w-full" />
              </div>
              <div>
                <label className={lbl}>الخط</label>
                <select className={inp} value={cfg.font} onChange={(e) => set("font", e.target.value)}>
                  {RSVP_FORM_FONTS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              {image("pageBgImage", "صورة خلفية الصفحة (اختياري)")}
              {image("topImage", "صورة أعلى البطاقة (اختياري)")}
            </div>

            <div className={box}>
              <p className="text-sm font-bold text-[#4A2B32]">✍️ النصوص</p>
              {text("title", "العنوان")}
              {text("subtitle", "السطر تحت العنوان")}
              {text("nameLabel", "عنوان حقل الاسم")}
              {text("namePh", "النص داخل حقل الاسم")}
              {text("attendLabel", "سؤال الحضور")}
              {text("yes", "زر الحضور")}
              {text("no", "زر الاعتذار")}
              {text("compLabel", "عنوان عدد المرافقين")}
              {text("noteLabel", "عنوان الملاحظة")}
              {text("notePh", "النص داخل خانة الملاحظة")}
              {text("submit", "نص زر الإرسال")}
              {text("success", "رسالة النجاح")}
            </div>

            <div className={box}>
              <p className="text-sm font-bold text-[#4A2B32]">⚙️ الخيارات</p>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={cfg.showComp} onChange={(e) => set("showComp", e.target.checked)} />
                إظهار خانة عدد المرافقين
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={cfg.showNote} onChange={(e) => set("showNote", e.target.checked)} />
                إظهار خانة الرسالة/الملاحظة
              </label>
              <p className="text-[11px] text-[#8a7561] leading-relaxed">
                {isQrEnabled(inv)
                  ? "الباركود شغّال لهذي الدعوة، يطلع للضيف بعد التأكيد."
                  : "الباركود مو شغّال لهذي الدعوة (تقدرين تشغلينه من تعديل البيانات)."}
              </p>
            </div>

            <div className="flex items-center gap-3 sticky bottom-0 bg-[#fbf8f1] py-3">
              <button onClick={save} disabled={saving} className="px-6 py-3 rounded-full text-sm font-bold bg-[#4A2B32] text-white disabled:opacity-60">
                {saving ? "جارٍ الحفظ..." : "💾 حفظ التصميم"}
              </button>
              {msg && <span className="text-xs font-bold text-[#6b5a48]">{msg}</span>}
            </div>
          </div>

          <div className={`${tab === "view" ? "block" : "hidden"} md:block bg-[#e9e2d0] p-3 overflow-hidden`}>
            <div className="mx-auto h-full max-h-[calc(100vh-130px)] w-full max-w-[400px] rounded-[28px] border-[6px] border-[#2b2b2b] bg-white overflow-y-auto">
              <RsvpFormView inv={inv} cfg={cfg} preview />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// تبويب «نموذج الحضور» في الأدمن: قائمة كل الدعوات، لكل وحدة تصميم نموذجها وأخذ رابطه
export function RsvpFormsPanel({ invitations, onRefresh }: { invitations: Invitation[]; onRefresh: () => void }) {
  const [q, setQ] = useState("")
  const [openId, setOpenId] = useState<number | null>(null)
  const [copied, setCopied] = useState<number | null>(null)
  const label = (i: Invitation) => [i.groom, i.bride].filter(Boolean).join(" & ") || i.title || `دعوة ${i.id}`
  const list = invitations
    .filter((i) => !q.trim() || `${label(i)} ${i.title || ""} ${i.id}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.id - a.id)
  const cur = invitations.find((i) => i.id === openId) || null
  const copy = async (i: Invitation) => {
    const l = rsvpFormLink(i)
    try {
      await navigator.clipboard.writeText(l)
      setCopied(i.id)
      setTimeout(() => setCopied(null), 1800)
    } catch {
      window.prompt("انسخي الرابط:", l)
    }
  }
  return (
    <>
      <div>
        <h2 className="text-base font-bold">🧾 نموذج الحضور</h2>
        <p className="text-xs text-[#8a7561] mt-1">اختاري الدعوة، صمّمي نموذج تأكيد الحضور الخاص فيها، وخذي رابطه لتحطينه في كانفا.</p>
      </div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="ابحثي بالاسم أو الرقم"
        className="w-full px-4 py-2.5 rounded-xl border border-[#e4d8bd] bg-white text-sm"
      />
      <div className="space-y-2">
        {list.map((i) => {
          const designed = !!(i.textStyles?.["rsvp-form"] as any)?.text
          return (
            <div key={i.id} className="flex flex-wrap items-center gap-2 bg-white rounded-2xl border border-[#efe6d3] px-4 py-3">
              <div className="flex-1 min-w-[160px]">
                <p className="text-sm font-bold text-[#2C1810]">{label(i)}</p>
                <p className="text-[11px] text-[#8a7561]">#{i.id} · {designed ? "✅ له تصميم محفوظ" : "تصميم افتراضي"}</p>
              </div>
              <button onClick={() => setOpenId(i.id)} className="px-3 py-1.5 rounded-full text-xs font-bold bg-[#4A2B32] text-white">
                🎨 تصميم النموذج
              </button>
              <button onClick={() => copy(i)} className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#25D366]/40 bg-[#eafaf1] text-[#1a7f4b]">
                {copied === i.id ? "✅ تم النسخ" : "نسخ الرابط"}
              </button>
              <a href={rsvpFormLink(i)} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#e4d8bd] bg-white">
                فتح
              </a>
            </div>
          )
        })}
        {list.length === 0 && <p className="text-sm text-[#8a7561] text-center py-8">لا توجد نتائج</p>}
      </div>
      {cur && <RsvpFormEditor key={cur.id} inv={cur} onClose={() => setOpenId(null)} onSaved={onRefresh} />}
    </>
  )
}
