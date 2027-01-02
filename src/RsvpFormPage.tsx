import LinkStopped from "./LinkStopped"
import { useEffect, useState } from "react"
import { ColorInput } from "./ColorInput"
import type { Invitation } from "./types"
import { loadInvitations, saveInvitationMerged, submitRSVP, uploadMedia, supabase, createSheetForInvitation, syncFormResponsesToSheet, loadSiteSettings } from "./backend"
import { isQrEnabled, registerRsvpQr, RsvpQrCard, siteBase, createGuestViewLink, revokeGuestViewLink, AttendancePanel } from "./rsvpQr"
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
  let o: any = {}
  try {
    const t = (inv.textStyles?.["rsvp-form"] as any)?.text
    o = t ? JSON.parse(t) : {}
  } catch {
    o = {}
  }
  return normalizeRsvpCfg(o)
}

export function normalizeRsvpCfg(o: any): RsvpFormCfg {
  const D = RSVP_FORM_DEFAULTS
  if (!o || typeof o !== "object") o = {}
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
  submitFn,
}: {
  inv: Invitation
  cfg: RsvpFormCfg
  preview?: boolean
  // نموذج مستقل (بدون دعوة): يرجّع نص الخطأ أو null لو نجح
  submitFn?: (v: { name: string; attendance: string; companions: number; note: string }) => Promise<{ err?: string; qrId?: string; name?: string } | null>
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
      if (submitFn) {
        const res = await submitFn({ name, attendance, companions, note })
        if (res?.err) {
          setErr(res.err)
          return
        }
        if (res?.name) setName(res.name)
        if (res?.qrId) setQrId(res.qrId)
        setDone(true)
        return
      }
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
        minHeight: preview ? "100%" : "100vh",
        boxSizing: "border-box",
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
  if (inv?.textStyles?.["link-off"]?.hidden) return <LinkStopped />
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
  link: linkProp,
  saveFn,
  standalone,
}: {
  inv: Invitation
  onClose: () => void
  onSaved: () => void
  link?: string
  saveFn?: (cfg: RsvpFormCfg) => Promise<boolean>
  standalone?: boolean
}) {
  const [cfg, setCfg] = useState<RsvpFormCfg>(() => rsvpFormConfig(inv))
  const [tab, setTab] = useState<"edit" | "view">("edit")
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState("")
  const [up, setUp] = useState("")
  const link = linkProp || rsvpFormLink(inv)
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
    const ok = saveFn
      ? await saveFn(cfg)
      : (
          await saveInvitationMerged(inv, {
            ...inv,
            textStyles: { ...prev, "rsvp-form": { ...(prev["rsvp-form"] || {}), text: JSON.stringify(cfg) } },
          })
        ).success
    setSaving(false)
    if (!ok) {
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
      <ColorInput  value={cfg[k]} onChange={(e) => set(k, e.target.value)} className="w-9 h-9 rounded cursor-pointer border border-[#e4d8bd]" />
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
                {standalone
                  ? "الردود تنحفظ وتشوفينها من زر «الردود»، وتنرسل للشيت لو أنشأتي له شيت، والباركود تفعّلينه من قائمة النماذج."
                  : isQrEnabled(inv)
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
      <RsvpStandaloneSection />
      <div className="pt-6 border-t border-[#efe6d3]">
        <h2 className="text-base font-bold">🧾 نماذج الدعوات</h2>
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

// ---------------------------------------------------------------------------
// نماذج مستقلة (غير مرتبطة بأي دعوة): جدول rsvp_forms + rsvp_form_responses
// الرابط: ?form=ID
// ---------------------------------------------------------------------------
const FAKE_INV = { id: -1, title: "", groom: "", bride: "", textStyles: {} } as unknown as Invitation
export const standaloneFormLink = (id: string) => `${siteBase()}/?form=${id}`

export function RsvpStandalonePage({ formId }: { formId: string }) {
  const [state, setState] = useState<"load" | "none" | "ok">("load")
  const [cfg, setCfg] = useState<RsvpFormCfg>(RSVP_FORM_DEFAULTS)
  const [sheetId, setSheetId] = useState("")
  const [shadow, setShadow] = useState<Invitation | null>(null)
  useEffect(() => {
    supabase
      .from("rsvp_forms")
      .select("config,sheet_id,shadow_id")
      .eq("id", formId)
      .maybeSingle()
      .then(async ({ data, error }) => {
        if (error || !data) return setState("none")
        const c = normalizeRsvpCfg(data.config)
        setCfg(c)
        setSheetId((data as any).sheet_id || "")
        // باركود الحضور: صف دعوة داخلي (ظل) يشغّل نفس نظام الباركود
        const sid = (data as any).shadow_id
        if (sid) {
          const sh = await supabase.from("invitations").select("*").eq("id", sid).maybeSingle()
          if (sh.data && isQrEnabled(sh.data as Invitation)) setShadow(sh.data as Invitation)
        }
        document.title = c.title || "تأكيد الحضور"
        setState("ok")
      })
  }, [formId])
  const center = { minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#fefcf8", color: "#8a7561" } as const
  if (state === "load") return <div style={center} dir="rtl">...جارٍ التحميل</div>
  if (state === "none") return <div style={center} dir="rtl">تعذّر العثور على النموذج</div>
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <RsvpFormView
        inv={shadow || FAKE_INV}
        cfg={cfg}
        submitFn={async (v) => {
          let qrId = ""
          if (shadow && v.attendance === "نعم") {
            const r = await registerRsvpQr(shadow, v.name, v.attendance, v.companions, v.note)
            if (r.full) return { err: "عذراً، اكتمل العدد المحدد ولا يمكن تأكيد الحضور." }
            if (r.dup) return { err: "سبق وسجّلت حضورك من هذا الجهاز، ولا يمكن إنشاء باركود ثاني." }
            // سجّل قبل من نفس الجهاز: نرجّع له باركوده بدون تسجيل مكرر
            if (r.existing && r.id) return { qrId: r.id, name: r.name }
            if (!r.id) return { err: "تعذّر تسجيل الحضور، حاول مرة ثانية." }
            qrId = r.id
          }
          const { error } = await supabase.rpc("submit_form_response", {
            p_form_id: formId,
            p_name: v.name,
            p_attendance: v.attendance,
            p_companions: v.companions,
            p_message: v.note,
          })
          if (error && !qrId) return { err: "تعذّر إرسال الرد، حاول مرة ثانية." }
          if (sheetId) void submitRSVP({ sheetId, name: v.name, attendance: v.attendance, companions: v.companions, message: v.note })
          return { qrId }
        }}
      />
    </div>
  )
}

type FormRow = { id: string; name: string; config: any; created_at: string; sheet_id?: string | null; sheet_url?: string | null; shadow_id?: number | null }
type RespRow = { id: string; name: string; attendance: string; companions: number; message: string; created_at: string }

function ResponsesModal({ form, onClose }: { form: FormRow; onClose: () => void }) {
  const [rows, setRows] = useState<RespRow[] | null>(null)
  const load = () =>
    supabase
      .from("rsvp_form_responses")
      .select("id,name,attendance,companions,message,created_at")
      .eq("form_id", form.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => setRows((data as RespRow[]) || []))
  useEffect(() => {
    load()
  }, [])
  const yes = (rows || []).filter((r) => r.attendance === "نعم")
  const people = yes.reduce((a, r) => a + 1 + (r.companions || 0), 0)
  const del = async (id: string) => {
    if (!window.confirm("حذف هذا الرد؟")) return
    await supabase.from("rsvp_form_responses").delete().eq("id", id)
    load()
  }
  const csv = () => {
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`
    const lines = [["الاسم", "الحضور", "المرافقين", "الرسالة", "الوقت"].map(q).join(",")].concat(
      (rows || []).map((r) => [r.name, r.attendance, r.companions, r.message, new Date(r.created_at).toLocaleString("ar")].map(q).join(",")),
    )
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `${form.name || "rsvp"}.csv`
    a.click()
  }
  return (
    <div className="fixed inset-0 z-[300] bg-black/50 flex items-stretch justify-center" dir="rtl">
      <div className="bg-[#fbf8f1] w-full max-w-3xl m-0 md:m-4 md:rounded-3xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#efe6d3] bg-white">
          <h2 className="font-bold text-[#4A2B32]">📋 ردود: {form.name || "بدون اسم"}</h2>
          <button onClick={onClose} className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#e4d8bd]">
            إغلاق ✕
          </button>
        </div>
        <div className="p-4 overflow-y-auto space-y-3">
          {rows === null ? (
            <p className="text-sm text-[#8a7561]">...جارٍ التحميل</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#6b5a48]">
                <span className="px-3 py-1.5 rounded-full bg-white border border-[#efe6d3]">الردود: {rows.length}</span>
                <span className="px-3 py-1.5 rounded-full bg-white border border-[#efe6d3]">سيحضرون: {yes.length}</span>
                <span className="px-3 py-1.5 rounded-full bg-white border border-[#efe6d3]">مع المرافقين: {people} شخص</span>
                <span className="px-3 py-1.5 rounded-full bg-white border border-[#efe6d3]">اعتذروا: {rows.length - yes.length}</span>
                <button onClick={csv} disabled={rows.length === 0} className="mr-auto px-3 py-1.5 rounded-full bg-[#4A2B32] text-white disabled:opacity-40">
                  ⬇️ تنزيل Excel (CSV)
                </button>
              </div>
              {rows.length === 0 && <p className="text-sm text-[#8a7561] text-center py-8">ما وصل أي رد للحين</p>}
              {rows.map((r) => (
                <div key={r.id} className="bg-white rounded-2xl border border-[#efe6d3] px-4 py-3 flex items-start gap-3">
                  <div className="flex-1">
                    <p className="text-sm font-bold text-[#2C1810]">
                      {r.name} <span className={r.attendance === "نعم" ? "text-[#1a7f4b]" : "text-red-600"}>· {r.attendance === "نعم" ? "حضور" : "اعتذار"}</span>
                      {r.attendance === "نعم" && r.companions > 0 ? <span className="text-[#8a7561]"> · مع {r.companions} مرافق</span> : null}
                    </p>
                    {r.message && <p className="text-xs text-[#6b5a48] mt-1">{r.message}</p>}
                    <p className="text-[11px] text-[#a99880] mt-1">{new Date(r.created_at).toLocaleString("ar")}</p>
                  </div>
                  <button onClick={() => del(r.id)} className="text-xs text-red-500">
                    🗑
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export function RsvpStandaloneSection() {
  const [forms, setForms] = useState<FormRow[] | null>(null)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [edit, setEdit] = useState<FormRow | null>(null)
  const [resp, setResp] = useState<FormRow | null>(null)
  const [copied, setCopied] = useState("")
  const [err, setErr] = useState("")
  const load = async () => {
    const f = await supabase.from("rsvp_forms").select("id,name,config,created_at,sheet_id,sheet_url,shadow_id").order("created_at", { ascending: false })
    if (f.error) {
      setErr("تعذّر تحميل النماذج")
      setForms([])
      return
    }
    setForms((f.data as FormRow[]) || [])
    const ids = ((f.data as FormRow[]) || []).map((x) => x.shadow_id).filter(Boolean) as number[]
    const sm: Record<string, Invitation> = {}
    if (ids.length) {
      const sh = await supabase.from("invitations").select("*").in("id", ids)
      for (const row of (sh.data as Invitation[]) || []) {
        const owner = ((f.data as FormRow[]) || []).find((x) => x.shadow_id === row.id)
        if (owner) sm[owner.id] = row
      }
    }
    setShadows(sm)
    const r = await supabase.from("rsvp_form_responses").select("form_id")
    const c: Record<string, number> = {}
    for (const x of (r.data as { form_id: string }[]) || []) c[x.form_id] = (c[x.form_id] || 0) + 1
    setCounts(c)
  }
  useEffect(() => {
    load()
  }, [])
  const create = async (tpl?: RsvpTemplate) => {
    const name = window.prompt("اسم النموذج (لك أنتِ فقط، مثال: عرس فلان):")
    if (name === null) return
    const { data, error } = await supabase.from("rsvp_forms").insert({ name: name.trim() || "نموذج جديد", config: tpl ? tpl.cfg : RSVP_FORM_DEFAULTS }).select("id,name,config,created_at,sheet_id,sheet_url,shadow_id").single()
    if (error || !data) {
      setErr("تعذّر إنشاء النموذج")
      return
    }
    setErr("")
    await load()
    setEdit(data as FormRow)
  }
  const [busySheet, setBusySheet] = useState("")
  const [shadows, setShadows] = useState<Record<string, Invitation>>({})
  const [attFor, setAttFor] = useState<Invitation | null>(null)
  const makeSheet = async (f: FormRow) => {
    setBusySheet(f.id)
    setErr("")
    const r = await createSheetForInvitation({ title: f.name || "نموذج حضور" })
    if (!r.success || !r.sheetId) {
      setBusySheet("")
      setErr(r.error || "تعذّر إنشاء الشيت، حاولي مرة ثانية")
      return
    }
    const url = r.sheetUrl || `https://docs.google.com/spreadsheets/d/${r.sheetId}/edit`
    const { error } = await supabase.from("rsvp_forms").update({ sheet_id: r.sheetId, sheet_url: url }).eq("id", f.id)
    if (error) {
      setBusySheet("")
      setErr("انعمل الشيت بس تعذّر ربطه بالنموذج: " + url)
      return
    }
    // نرسل الردود الموجودة أصلاً للشيت الجديد
    await syncFormResponsesToSheet({ formId: f.id, sheetId: r.sheetId })
    setBusySheet("")
    load()
  }
  const syncSheet = async (f: FormRow) => {
    if (!f.sheet_id) return
    setBusySheet(f.id)
    setErr("")
    const r = await syncFormResponsesToSheet({ formId: f.id, sheetId: f.sheet_id })
    setBusySheet("")
    setErr(r.success ? `✅ تمت المزامنة: أُضيف ${r.added ?? 0} من ${r.total ?? 0} رد` : r.error || "تعذّرت المزامنة")
  }
  const rename = async (f: FormRow) => {
    const name = window.prompt("الاسم الجديد:", f.name)
    if (name === null) return
    const nn = name.trim() || f.name
    await supabase.from("rsvp_forms").update({ name: nn }).eq("id", f.id)
    if (f.shadow_id) await supabase.from("invitations").update({ title: nn }).eq("id", f.shadow_id)
    load()
  }
  const del = async (f: FormRow) => {
    if (!window.confirm(`حذف النموذج «${f.name}» وكل ردوده${f.shadow_id ? " وباركوداته" : ""} نهائياً؟ الرابط راح يوقف.`)) return
    await supabase.from("rsvp_forms").delete().eq("id", f.id)
    if (f.shadow_id) await supabase.from("invitations").delete().eq("id", f.shadow_id)
    load()
  }
  // باركود الحضور لنموذج مستقل: يستخدم نفس نظام الدعوات عن طريق صف دعوة داخلي مخفي (ما يظهر بقوائم الدعوات)
  const qrOf = (f: FormRow) => !!shadows[f.id]?.textStyles?.["qr-checkin"]?.hidden
  const toggleQr = async (f: FormRow) => {
    setErr("")
    const sh = shadows[f.id]
    if (!sh) {
      const nid = await supabase.rpc("next_form_shadow_id")
      if (nid.error || !nid.data) return setErr("تعذّر تفعيل الباركود")
      const ins = await supabase.from("invitations").insert({
        id: nid.data,
        title: f.name,
        textStyles: { "rsvp-form-shadow": { hidden: true }, "qr-checkin": { hidden: true } },
      })
      if (ins.error) return setErr("تعذّر تفعيل الباركود: " + ins.error.message)
      const up = await supabase.from("rsvp_forms").update({ shadow_id: nid.data }).eq("id", f.id)
      if (up.error) return setErr("تعذّر ربط الباركود بالنموذج")
    } else {
      const st: any = sh.textStyles || {}
      const on = !!st["qr-checkin"]?.hidden
      const up = await supabase.from("invitations").update({ textStyles: { ...st, "qr-checkin": { ...(st["qr-checkin"] || {}), hidden: !on } } }).eq("id", sh.id)
      if (up.error) return setErr("تعذّر تغيير حالة الباركود")
    }
    load()
  }
  const setQrMax = async (f: FormRow, raw: string) => {
    const sh = shadows[f.id]
    if (!sh) return
    const st: any = sh.textStyles || {}
    const v = raw === "" ? undefined : Math.max(1, Math.min(3000, Number(raw)))
    await supabase.from("invitations").update({ textStyles: { ...st, "qr-checkin": { ...(st["qr-checkin"] || {}), max: v } } }).eq("id", sh.id)
    load()
  }
  const showLink = async (title: string, make: () => Promise<string>) => {
    try {
      const link = await make()
      try {
        await navigator.clipboard.writeText(link)
        window.alert(`${title}\nتم النسخ ✓\n\n${link}`)
      } catch {
        window.prompt(title, link)
      }
    } catch (e: any) {
      window.alert("تعذّر إنشاء الرابط: " + e.message)
    }
  }
  const copy = async (f: FormRow) => {
    const l = standaloneFormLink(f.id)
    try {
      await navigator.clipboard.writeText(l)
      setCopied(f.id)
      setTimeout(() => setCopied(""), 1800)
    } catch {
      window.prompt("انسخي الرابط:", l)
    }
  }
  return (
    <>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-base font-bold">🧾 نماذج حضور مستقلة</h2>
          <p className="text-xs text-[#8a7561] mt-1">نموذج جديد ما له علاقة بأي دعوة: تصمّمينه، تاخذين رابطه، وتشوفين ردوده هنا.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => create()} className="px-5 py-2.5 rounded-full text-sm font-bold bg-[#D4AF37] text-[#2C1810]">
            ➕ نموذج جديد
          </button>
          {RSVP_TEMPLATES.map((t) => (
            <button key={t.id} onClick={() => create(t)} className="px-4 py-2.5 rounded-full text-xs font-bold border border-[#e4d8bd] bg-white" title="ينشئ نموذج جديد بألوان هذا القالب">
              ➕ من قالب «{t.name}»
            </button>
          ))}
        </div>
      </div>
      {err && <p className={`text-xs ${err.startsWith("✅") ? "text-[#1a7f4b]" : "text-red-600"}`}>{err}</p>}
      <div className="space-y-2">
        {forms === null && <p className="text-sm text-[#8a7561]">...جارٍ التحميل</p>}
        {forms?.length === 0 && !err && <p className="text-sm text-[#8a7561] text-center py-6">ما عندك نماذج مستقلة بعد — اضغطي «نموذج جديد»</p>}
        {forms?.map((f) => (
          <div key={f.id} className="flex flex-wrap items-center gap-2 bg-white rounded-2xl border border-[#efe6d3] px-4 py-3">
            <div className="flex-1 min-w-[160px]">
              <p className="text-sm font-bold text-[#2C1810]">{f.name || "بدون اسم"}</p>
              <p className="text-[11px] text-[#8a7561]">الردود: {counts[f.id] || 0}</p>
            </div>
            <button onClick={() => setEdit(f)} className="px-3 py-1.5 rounded-full text-xs font-bold bg-[#4A2B32] text-white">
              🎨 تصميم
            </button>
            <button onClick={() => copy(f)} className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#25D366]/40 bg-[#eafaf1] text-[#1a7f4b]">
              {copied === f.id ? "✅ تم النسخ" : "نسخ الرابط"}
            </button>
            <button onClick={() => setResp(f)} className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#D4AF37]/50 bg-[#fdf6e3] text-[#8a6a1f]">
              📋 الردود
            </button>
            {f.sheet_id ? (
              <>
                <a href={f.sheet_url || `https://docs.google.com/spreadsheets/d/${f.sheet_id}/edit`} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#1a7f4b]/40 bg-[#eafaf1] text-[#1a7f4b]">
                  📊 الشيت
                </a>
                <button onClick={() => syncSheet(f)} disabled={busySheet === f.id} className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#e4d8bd] bg-white disabled:opacity-50" title="يرسل الردود المحفوظة للشيت (بدون تكرار)">
                  {busySheet === f.id ? "..." : "🔄 مزامنة"}
                </button>
              </>
            ) : (
              <button onClick={() => makeSheet(f)} disabled={busySheet === f.id} className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#1a7f4b]/40 bg-white text-[#1a7f4b] disabled:opacity-50">
                {busySheet === f.id ? "جارٍ الإنشاء..." : "📊 إنشاء شيت"}
              </button>
            )}
            <a href={standaloneFormLink(f.id)} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#e4d8bd] bg-white">
              فتح
            </a>
            <button onClick={() => rename(f)} className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#e4d8bd] bg-white">
              ✏️ الاسم
            </button>
            <button onClick={() => del(f)} className="px-3 py-1.5 rounded-full text-xs font-bold border border-red-200 text-red-600">
              🗑
            </button>
            <div className="w-full flex flex-wrap items-center gap-2 pt-2 mt-1 border-t border-[#efe6d3]">
              <button
                onClick={() => toggleQr(f)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border ${qrOf(f) ? "bg-[#4A2B32] text-white border-[#4A2B32]" : "bg-white text-[#6b5a48] border-[#e4d8bd]"}`}
                title="لما الضيف يأكد حضوره يطلع له باركود يبرزه عند الاستقبال"
              >
                {qrOf(f) ? "🔲 الباركود: شغّال" : "🔲 تفعيل الباركود"}
              </button>
              {qrOf(f) && shadows[f.id] && (
                <>
                  <label className="flex items-center gap-1 text-[11px] text-[#6b5a48]">
                    أقصى عدد
                    <input
                      type="number"
                      min={1}
                      max={3000}
                      placeholder="بدون حد"
                      defaultValue={(shadows[f.id].textStyles?.["qr-checkin"] as any)?.max ?? ""}
                      onBlur={(e) => setQrMax(f, e.target.value)}
                      className="w-20 rounded-lg border border-[#e5d9c3] px-2 py-1 text-xs"
                    />
                  </label>
                  <button className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#e4d8bd] bg-white" onClick={() => setAttFor(shadows[f.id])}>
                    👥 الحضور
                  </button>
                  <button
                    className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#e4d8bd] bg-white"
                    onClick={() => showLink("رابط جدول العميل (عرض وتعطيل باركود وتعديل المرافقين)", () => createGuestViewLink(shadows[f.id]))}
                  >
                    📋 رابط الجدول للعميل
                  </button>
                  <button
                    className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#e4d8bd] bg-white text-[#6b5a48]"
                    onClick={async () => {
                      if (window.confirm("إيقاف رابط الجدول للعميل؟ (يتوقف نهائياً، وتقدرين تسوين رابط جديد)")) {
                        await revokeGuestViewLink(shadows[f.id])
                        window.alert("تم الإيقاف")
                      }
                    }}
                  >
                    ⛔ إيقاف رابط العميل
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      {edit && (
        <RsvpFormEditor
          key={edit.id}
          inv={{ ...FAKE_INV, textStyles: { "rsvp-form": { text: JSON.stringify(edit.config) }, ...(qrOf(edit) ? { "qr-checkin": { hidden: true } } : {}) } } as Invitation}
          link={standaloneFormLink(edit.id)}
          standalone
          onClose={() => setEdit(null)}
          onSaved={load}
          saveFn={async (cfg) => {
            const { error } = await supabase.from("rsvp_forms").update({ config: cfg }).eq("id", edit.id)
            return !error
          }}
        />
      )}
      {resp && <ResponsesModal form={resp} onClose={() => setResp(null)} />}
      {attFor && <AttendancePanel inv={attFor} onClose={() => setAttFor(null)} />}
    </>
  )
}

// ---------------------------------------------------------------------------
// قوالب جاهزة للبيع (تظهر في الواجهة الرئيسية) + صفحة معاينة عامة ?formdemo=ID
// الأسعار هنا (بالدولار) — غيّريها من هالمصفوفة.
// ---------------------------------------------------------------------------
export interface RsvpTemplate {
  id: string
  name: string
  price: string
  cfg: RsvpFormCfg
}
export const RSVP_TEMPLATES: RsvpTemplate[] = [
  {
    id: "pistachio",
    name: "فستقي",
    price: "1.99",
    cfg: { ...RSVP_FORM_DEFAULTS, pageBg: "#EEF3E2", cardBg: "#FBFDF5", textColor: "#3B4A2F", accent: "#93C572", btnText: "#243319", font: "Tajawal", radius: 24 },
  },
  {
    id: "onion",
    name: "بصلي",
    price: "2.49",
    cfg: { ...RSVP_FORM_DEFAULTS, pageBg: "#F5EAF0", cardBg: "#FFFBFD", textColor: "#4A2E3F", accent: "#A5668B", btnText: "#ffffff", font: "Almarai", radius: 28 },
  },
  {
    id: "softyellow",
    name: "أصفر هادئ",
    price: "2.99",
    cfg: { ...RSVP_FORM_DEFAULTS, pageBg: "#FFF8E1", cardBg: "#FFFEF7", textColor: "#4A3F1F", accent: "#F2C94C", btnText: "#3B2F0B", font: "Cairo", radius: 20 },
  },
]
const buyLink = (number: string, t: RsvpTemplate) =>
  `https://wa.me/${number}?text=${encodeURIComponent(`مرحباً سما، أبغى نموذج تأكيد حضور «${t.name}» ($${t.price})`)}`
export const demoFormLink = (id: string) => `${siteBase()}/?formdemo=${id}`

// معاينة عامة: نفس النموذج بدون حفظ أي شي (الضغط على إرسال يعرض رسالة الشكر فقط)
export function RsvpDemoPage({ id }: { id: string }) {
  const t = RSVP_TEMPLATES.find((x) => x.id === id)
  const [whatsapp, setWhatsapp] = useState("")
  useEffect(() => {
    loadSiteSettings().then((st) => setWhatsapp(st.whatsappNumberSaudi))
  }, [])
  useEffect(() => {
    document.title = t ? `نموذج تأكيد حضور — ${t.name}` : "نموذج تأكيد حضور"
  }, [t])
  if (!t)
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#fefcf8", color: "#8a7561" }} dir="rtl">
        تعذّر العثور على النموذج
      </div>
    )
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <div dir="rtl" style={{ background: "#2C1810", color: "#fff", padding: "10px 14px", display: "flex", gap: 10, alignItems: "center", justifyContent: "center", flexWrap: "wrap", fontSize: 14 }}>
        <span>نموذج تجريبي «{t.name}» — للمعاينة فقط، ما يتم حفظ أي رد.</span>
        <a href={buyLink(whatsapp, t)} target="_blank" rel="noopener noreferrer" style={{ background: "#25D366", color: "#fff", fontWeight: 700, padding: "6px 14px", borderRadius: 999, textDecoration: "none" }}>
          احصلي عليه <bdi dir="ltr">${t.price}</bdi>
        </a>
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <RsvpFormView inv={FAKE_INV} cfg={t.cfg} preview />
      </div>
    </div>
  )
}

// قسم الواجهة الرئيسية: عرض القوالب + السعر + رابط المعاينة + شراء عبر الواتساب
export function RsvpFormsShowcase({ whatsapp }: { whatsapp: string }) {
  const [copied, setCopied] = useState("")
  const copy = async (t: RsvpTemplate) => {
    const l = demoFormLink(t.id)
    try {
      await navigator.clipboard.writeText(l)
      setCopied(t.id)
      setTimeout(() => setCopied(""), 1800)
    } catch {
      window.prompt("انسخي الرابط:", l)
    }
  }
  return (
    <section id="rsvp-forms" dir="rtl" className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-20">
      <div className="text-center mb-8 sm:mb-12">
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-3" style={{ fontFamily: "Amiri, serif" }}>
          نماذج تأكيد الحضور
        </h2>
        <p className="text-sm sm:text-base text-[#8a7561]">نموذج جاهز بتصميم أنيق تحطينه في دعوتك وتستقبلين ردود ضيوفك، بسعر يبدأ من <bdi dir="ltr">$1.99</bdi></p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {RSVP_TEMPLATES.map((t) => (
          <div key={t.id} className="rounded-3xl bg-white border border-[#efe6d3] shadow-sm overflow-hidden flex flex-col">
            <a href={demoFormLink(t.id)} target="_blank" rel="noopener noreferrer" className="block relative overflow-hidden" style={{ height: 330, background: t.cfg.pageBg }} aria-label={`معاينة نموذج ${t.name}`}>
              <div style={{ width: 400, transform: "scale(0.62)", transformOrigin: "top center", position: "absolute", top: 0, left: "50%", marginLeft: -200, pointerEvents: "none" }}>
                <RsvpFormView inv={FAKE_INV} cfg={t.cfg} preview />
              </div>
            </a>
            <div className="p-4 flex flex-col gap-3 flex-1">
              <div className="flex items-baseline justify-between">
                <h3 className="font-bold text-lg text-[#2C1810]">{t.name}</h3>
                <bdi dir="ltr" className="font-bold text-[#8a6a1f]">${t.price}</bdi>
              </div>
              <div className="flex flex-wrap gap-2 mt-auto">
                <a href={buyLink(whatsapp, t)} target="_blank" rel="noopener noreferrer" className="flex-1 text-center whitespace-nowrap px-3 py-2 rounded-full text-sm font-bold bg-[#25D366] text-white">
                  اطلبيه الآن
                </a>
                <a href={demoFormLink(t.id)} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap px-3 py-2 rounded-full text-sm font-bold border border-[#e4d8bd] bg-white">
                  معاينة
                </a>
                <button onClick={() => copy(t)} className="whitespace-nowrap px-3 py-2 rounded-full text-sm font-bold border border-[#e4d8bd] bg-white">
                  {copied === t.id ? "✅ تم النسخ" : "نسخ الرابط"}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
