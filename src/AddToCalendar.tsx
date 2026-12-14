import type { Invitation } from "./types"
import { EditableText, useEditMode } from "./LiveEditor"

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

export function AddToCalendarButton({ inv }: { inv: Invitation }) {
  const { editable } = useEditMode()
  if (!isAddCalendarOn(inv)) return null
  const ok = !!inv.eventDateTime && !isNaN(new Date(inv.eventDateTime).getTime())
  if (!ok && !editable) return null
  return (
    <div className="mt-8 flex justify-center">
      <button
        type="button"
        className="px-6 py-3 rounded-full font-bold border-2 border-[var(--gold)] bg-white/90 text-[#4A3B2C] shadow-sm active:scale-95 transition"
        onClick={(e) => {
          if (editable) { e.preventDefault(); return }
          saveEventToCalendar(inv)
        }}
      >
        <EditableText id="add-calendar-label">📅 احفظ الموعد بالتقويم</EditableText>
      </button>
    </div>
  )
}
