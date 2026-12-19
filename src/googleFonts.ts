// تحميل خطوط Google العربية المستعملة بالتعديل المبسط (فقط لو الدعوة تستعمل واحد منها)
const FAMILIES = ["Amiri", "Aref Ruqaa", "El Messiri", "Cairo", "Tajawal", "Reem Kufi", "Noto Naskh Arabic", "Lemonada"]
export const GOOGLE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?" + FAMILIES.map((f) => "family=" + f.replace(/ /g, "+") + ":wght@400;700").join("&") + "&display=swap"

export function ensureGoogleFonts() {
  if (typeof document === "undefined" || document.getElementById("g-fonts-simple")) return
  const l = document.createElement("link")
  l.id = "g-fonts-simple"
  l.rel = "stylesheet"
  l.href = GOOGLE_FONTS_HREF
  document.head.appendChild(l)
}

export function usesGoogleFont(styles: Record<string, any> | undefined): boolean {
  if (!styles) return false
  return Object.values(styles).some((s: any) => typeof s?.font === "string" && FAMILIES.some((f) => s.font.includes(f)))
}
