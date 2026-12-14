import type { Invitation } from "./types"

// طرق الفتح — مستقلة عن القالب. تنخزن بـ textStyles["open-style"].text.
// أي قالب (حالي أو مستقبلي) يمر عبر InvitationFullView يقدر ياخذ أي طريقة فتح:
// لو الطريقة المختارة غير فتح القالب الأصلي، تنركّب كطبقة فوق القالب وهو يبدأ مفتوح.
export type OpenStyle = "door1" | "door2" | "door3" | "glass" | "envelope" | "none"

export const OPEN_STYLE_OPTIONS: { id: OpenStyle; label: string }[] = [
  { id: "door1", label: "🚪 باب — شكل القالب 1" },
  { id: "door2", label: "🚪 باب — شكل القالب 2 (دقّات)" },
  { id: "door3", label: "🚪 باب — شكل القالب 3 (دقّات)" },
  { id: "glass", label: "🪟 زجاجي (لوقو ثم تنشق الشاشة نصين)" },
  { id: "envelope", label: "💌 ظرف يُفتح (جواه كرت PNG أو فاضي)" },
  { id: "none", label: "⏭ بدون فتح (تبدأ الدعوة مباشرة)" },
]

// الفتح الأصلي لكل قالب. أي قالب جديد غير معروف = بدون فتح خاص.
export function nativeOpenStyle(templateType?: string): OpenStyle {
  switch (templateType) {
    case "wisal": return "door1"
    case "wisal2": return "door2"
    case "wisal3": return "door3"
    case "wisal4":
    case "wisal5": return "glass"
    default: return "none"
  }
}

export function effectiveOpenStyle(inv: Pick<Invitation, "templateType" | "textStyles">): OpenStyle {
  const v = (inv.textStyles?.["open-style"] as any)?.text
  if (v === "door1" || v === "door2" || v === "door3" || v === "glass" || v === "envelope" || v === "none") return v
  return nativeOpenStyle(inv.templateType)
}

// "بدون صوت": الدعوة بدون موسيقى (ما يشتغل صوت، ويختفي زر الصوت وتنبيه "اضغط لتشغيل الصوت").
export function isMusicOff(inv: Pick<Invitation, "textStyles">): boolean {
  return !!(inv.textStyles?.["music-off"] as any)?.hidden
}
