import type { Invitation } from "./types"
import { useEditMode } from "./LiveEditor"
import { ArrowShapeSvg } from "./arrowShapes"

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
  const travel = Number.isFinite(Number(st.travel)) && st.travel !== undefined && st.travel !== "" ? Number(st.travel) : 16 // مدى النزول بالبكسل
  // مدة النزول والصعود بالثواني (كل واحدة لحالها). للتوافق مع القديم: لو ما انحفظت، نقسم speed القديم (الدورة الكاملة) نصين.
  const legacy = Number(st.speed) > 0 ? Number(st.speed) : 1.8
  const down = Number(st.speedDown) > 0 ? Number(st.speedDown) : legacy / 2
  const up = Number(st.speedUp) > 0 ? Number(st.speedUp) : legacy / 2
  const total = down + up
  const pct = Math.round((down / total) * 1000) / 10
  const animName = `scrollArrowBob_${String(pct).replace(".", "_")}`
  return (
    <span
      data-editable-id={editable ? "scroll-arrow" : undefined}
      onClick={editable ? (e) => { e.stopPropagation(); setSelectedId("scroll-arrow") } : undefined}
      style={{
        display: "inline-flex",
        color: st.color || "var(--gold)",
        position: "relative",
        left: Number(st.x) || 0,
        top: Number(st.y) || 0,
        ["--bob" as any]: `${travel}px`,
        animation: `${animName} ${total}s ease-in-out infinite`,
        cursor: editable ? "pointer" : undefined,
        outline: selected ? "1.5px dashed #B8862F" : "none",
        outlineOffset: 4,
        ...(editable && st.hidden ? { opacity: 0.3 } : null),
      }}
    >
      <style>{`@keyframes ${animName}{0%,100%{transform:translateY(0)}${pct}%{transform:translateY(var(--bob,16px))}}`}</style>
      {url ? (
        <img src={url} alt="" draggable={false} style={{ width: size, height: "auto", display: "block", pointerEvents: "none" }} />
      ) : (
        <ArrowShapeSvg shape={st.shape} width={chev} />
      )}
    </span>
  )
}
