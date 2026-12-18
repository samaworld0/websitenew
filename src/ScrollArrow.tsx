import type { Invitation } from "./types"
import { useEditMode } from "./LiveEditor"

// سهم «مرر للأسفل» بالقسم الأول: شيفرون رفيع (يتلوّن ويتكبّر من التصميم المباشر)، أو صورة PNG مخصصة
// ترفعينها من تعديل البيانات (textStyles["scroll-arrow-img"] = { imageUrl, size }). ينزل ويصعد بحركة مستمرة.
export function ScrollArrow({ inv }: { inv: Pick<Invitation, "textStyles"> }) {
  const { editable, styles, selectedId, setSelectedId } = useEditMode()
  const st: any = styles["scroll-arrow"] || {}
  const img: any = (styles["scroll-arrow-img"] || inv.textStyles?.["scroll-arrow-img"] || {}) as any
  const url = typeof img.imageUrl === "string" ? img.imageUrl.trim() : ""
  if (!editable && (st.hidden || st.deleted)) return null
  const size = Number(img.size) > 0 ? Number(img.size) : 44
  const chev = Number(st.size) > 0 ? Number(st.size) : 30
  const selected = editable && selectedId === "scroll-arrow"
  return (
    <span
      data-editable-id={editable ? "scroll-arrow" : undefined}
      onClick={editable ? (e) => { e.stopPropagation(); setSelectedId("scroll-arrow") } : undefined}
      style={{
        display: "inline-flex",
        color: st.color || "var(--gold)",
        animation: "scrollArrowBob 1.8s ease-in-out infinite",
        cursor: editable ? "pointer" : undefined,
        outline: selected ? "1.5px dashed #B8862F" : "none",
        outlineOffset: 4,
        ...(editable && st.hidden ? { opacity: 0.3 } : null),
      }}
    >
      <style>{`@keyframes scrollArrowBob{0%,100%{transform:translateY(-4px)}50%{transform:translateY(12px)}}`}</style>
      {url ? (
        <img src={url} alt="" draggable={false} style={{ width: size, height: "auto", display: "block", pointerEvents: "none" }} />
      ) : (
        <svg width={chev} height={chev * 0.6} viewBox="0 0 30 18" fill="none" aria-hidden>
          <path d="M3 3 L15 15 L27 3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  )
}
