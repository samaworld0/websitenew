import type { Invitation } from "./types"
import { EditableBackground, EditableButton, EditableText, useEditMode } from "./LiveEditor"

// زر "احفظ الموعد بالتقويم" تحت العداد التنازلي. يتفعّل من تعديل البيانات (textStyles["add-calendar"].hidden = مفعّل).
// يبني ملف .ics من موعد المناسبة (eventDateTime) والقاعة والخريطة، ويفتح تطبيق التقويم بالجوال.
export function isAddCalendarOn(inv: Pick<Invitation, "textStyles">) {
  return !!(inv.textStyles?.["add-calendar"] as any)?.hidden
}

export function saveEventToCalendar(inv: Invitation) {
  const d = inv.eventDateTime ? new Date(inv.eventDateTime) : null
  if (!d || isNaN(d.getTime())) return false
  const pad = (n: number) => String(n).padStart(2, "0")
  const f = (x: Date) => `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}T${pad(x.getHours())}${pad(x.getMinutes())}00`
  const esc = (t: string) => t.replace(/([,;\\])/g, "\\$1").replace(/\r?\n/g, "\\n")
  const names = [inv.groom, inv.bride].filter(Boolean).join(" & ")
  const summary = names ? `حفل زفاف ${names}` : inv.title || "دعوة"
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//samainvite//AR",
    "BEGIN:VEVENT",
    `UID:${inv.id}-${d.getTime()}@samainvite.com`,
    `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(d)}`,
    `DTEND:${f(new Date(d.getTime() + 4 * 36e5))}`,
    `SUMMARY:${esc(summary)}`,
    `LOCATION:${esc([inv.venue, inv.city].filter(Boolean).join(" - "))}`,
    inv.mapUrl ? `DESCRIPTION:${esc(inv.mapUrl)}` : "",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean).join("\r\n")
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }))
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  if (ios) {
    window.location.href = url // سفاري يفتح شاشة "إضافة للتقويم"
  } else {
    const a = document.createElement("a")
    a.href = url
    a.download = "invitation.ics"
    document.body.appendChild(a)
    a.click()
    setTimeout(() => a.remove(), 4000)
  }
  setTimeout(() => URL.revokeObjectURL(url), 15000)
  return true
}

const AR_MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"]
const AR_DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]
const AR_HOURS = ["الثانية عشرة", "الواحدة", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة", "الحادية عشرة"]

function timePhrase(d: Date) {
  const h = d.getHours(), m = d.getMinutes()
  const period = h < 4 ? "ليلاً" : h < 12 ? "صباحاً" : h < 15 ? "ظهراً" : h < 18 ? "عصراً" : "مساءً"
  const mins = m === 0 ? "" : m === 15 ? " والربع" : m === 30 ? " والنصف" : ` و${m} دقيقة`
  return `الساعة ${AR_HOURS[h % 12]}${mins} ${period}`
}

function googleCalendarUrl(inv: Invitation, d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0")
  const f = (x: Date) => `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}T${pad(x.getHours())}${pad(x.getMinutes())}00`
  const names = [inv.groom, inv.bride].filter(Boolean).join(" & ")
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: names ? `حفل زفاف ${names}` : inv.title || "دعوة",
    dates: `${f(d)}/${f(new Date(d.getTime() + 4 * 36e5))}`,
    location: [inv.venue, inv.city].filter(Boolean).join(" - "),
    details: inv.mapUrl || "",
  })
  return `https://calendar.google.com/calendar/render?${q.toString()}`
}

// قسم «احفظ الموعد»: بطاقة تقويم (شهر/يوم/ساعة) + زرين: تقويم جوجل وتقويم آيفون (.ics).
// يتفعّل من تعديل البيانات (textStyles["add-calendar"].hidden)، وكل نص/لون/خلفية فيه يتعدل من التصميم المباشر.
export function SaveTheDateSection({ inv }: { inv: Invitation }) {
  const { editable, styles, selectedId, setSelectedId } = useEditMode()
  const fl: any = styles["savedate-flowers"] || {}
  const flowersSel = editable && selectedId === "bg-savedate-flowers"
  let d = inv.eventDateTime ? new Date(inv.eventDateTime) : null
  let sample = false
  if (!d || isNaN(d.getTime())) {
    if (!editable) return null
    sample = true
    d = new Date(Date.now() + 30 * 864e5) // تاريخ تجريبي يبان بالتصميم المباشر فقط
    d.setHours(20, 0, 0, 0)
  }
  const flowers = [
    { t: "✿", top: "12%", left: "8%", s: 16 }, { t: "❀", top: "34%", right: "10%", s: 20 },
    { t: "✿", top: "70%", left: "12%", s: 22 }, { t: "❀", top: "84%", right: "16%", s: 18 },
    { t: "✿", top: "6%", right: "20%", s: 12 },
  ]
  return (
    <EditableBackground id="bg-savedate-section" className="relative py-16 px-6 flex flex-col items-center overflow-hidden" style={{ backgroundColor: "#F7F0E4" }}>
      {(editable || !fl.hidden) &&
        flowers.map((f, i) => (
          <span
            key={i}
            aria-hidden={!editable}
            data-editable-id={editable && i === 0 ? "bg-savedate-flowers" : undefined}
            onClick={editable ? (e) => { e.stopPropagation(); setSelectedId("bg-savedate-flowers") } : undefined}
            style={{
              position: "absolute", top: f.top, left: (f as any).left, right: (f as any).right,
              fontSize: f.s * ((fl.size || 100) / 100),
              color: i % 2 ? fl.color2 || "#E6D7A6" : fl.color || "#CDB2DD",
              opacity: (fl.opacity ?? 70) / 100,
              pointerEvents: editable ? "auto" : "none", cursor: editable ? "pointer" : undefined,
              outline: flowersSel ? "1.5px dashed #B8862F" : "none", outlineOffset: 2,
              ...(editable && fl.hidden ? { filter: "grayscale(1)", opacity: 0.25 } : null),
            }}
          >
            {f.t}
          </span>
        ))}
      {sample && (
        <div style={{ marginBottom: 14, padding: "6px 12px", borderRadius: 10, border: "1px dashed #c0392b", background: "#fff4f2", color: "#c0392b", fontSize: 12, fontWeight: 700, textAlign: "center" }}>
          ⚠️ تاريخ تجريبي (هذا التنبيه يظهر هنا فقط): حددي «موعد المناسبة» بتعديل البيانات وإلا ما يظهر القسم بالرابط الحقيقي
        </div>
      )}
      <h4 className="text-center mb-6" style={{ fontFamily: '"Aref Ruqaa", Amiri, serif', fontSize: 32, color: "#A57BBE" }}>
        <EditableText id="savedate-title">احفظ الموعد ✿</EditableText>
      </h4>
      <EditableBackground
        id="bg-savedate-card"
        className="relative w-full text-center"
        style={{ maxWidth: 320, borderRadius: 28, backgroundColor: "#FDF9F1", border: "1px solid #E4D8C6", boxShadow: "0 8px 24px rgba(90,60,40,.10)", overflow: "visible" }}
      >
        <EditableBackground id="bg-savedate-ring" position="absolute" style={{ top: -8, left: "33%", width: 12, height: 22, borderRadius: 8, backgroundColor: "#D9CCE0", zIndex: 2 }} />
        <EditableBackground id="bg-savedate-ring" position="absolute" style={{ top: -8, right: "33%", width: 12, height: 22, borderRadius: 8, backgroundColor: "#D9CCE0", zIndex: 2 }} />
        <EditableBackground
          id="bg-savedate-head"
          className="py-5 text-white font-bold"
          style={{ borderRadius: "28px 28px 0 0", backgroundImage: "linear-gradient(135deg,#A87FBF,#7E5694)", fontSize: 20 }}
        >
          <EditableText linked id="savedate-month">{`${AR_MONTHS[d.getMonth()]} ${d.getFullYear()}`}</EditableText>
        </EditableBackground>
        <div className="px-5 pt-6 pb-6">
          <div style={{ color: "#8B7A62", fontWeight: 700, fontSize: 19 }}>
            <EditableText linked id="savedate-weekday">{AR_DAYS[d.getDay()]}</EditableText>
          </div>
          <div style={{ color: "#A87FBF", fontSize: 96, lineHeight: 1.1, margin: "12px 0 6px", fontFamily: "Amiri, serif" }}>
            <EditableText linked id="savedate-day">{String(d.getDate())}</EditableText>
          </div>
          <div style={{ color: "#3A2C1E", fontWeight: 700, fontSize: 18 }}>
            <EditableText linked id="savedate-time">{timePhrase(d)}</EditableText>
          </div>
          <div style={{ borderTop: "1px dashed #D9D0C2", margin: "22px 0 16px" }} />
          <div style={{ color: "#8B7A62", fontSize: 14, fontWeight: 600, marginBottom: 14 }}>
            <EditableText id="savedate-note">📲 أضِف الموعد إلى تقويم هاتفك بضغطة</EditableText>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <EditableButton
              id="savedate-btn-google"
              className="px-5 py-2 rounded-full font-bold text-sm"
              style={{ color: "#A57BBE", border: "1px solid currentColor", background: "transparent" }}
              onClick={() => window.open(googleCalendarUrl(inv, d!), "_blank", "noopener")}
            >
              <EditableText id="savedate-btn-google-text">تقويم جوجل</EditableText>
            </EditableButton>
            <EditableButton
              id="savedate-btn-ios"
              className="px-5 py-2 rounded-full font-bold text-sm"
              style={{ color: "#A57BBE", border: "1px solid currentColor", background: "transparent" }}
              onClick={() => saveEventToCalendar(inv)}
            >
              <EditableText id="savedate-btn-ios-text">تقويم آيفون</EditableText>
            </EditableButton>
          </div>
        </div>
      </EditableBackground>
    </EditableBackground>
  )
}
