import { useRef, useState } from "react"
import { Invitation, TextStyle, CustomFont } from "./types"
import { saveInvitationMerged } from "./backend"
import { EditPanel, BackgroundsMenu } from "./LiveEditor"
import { useDesignBridge, RemoteEditProvider } from "./DesignFrame"

// عمود قاعدة البيانات المطلوب لحفظ تخصيصات التصميم — لو ناقص نعرض
// تنبيه وتعليمات إضافته بدل ما تختفي التخصيصات بصمت.
const ADD_TEXT_STYLES_COLUMN_SQL = `alter table public.invitations
  add column if not exists "textStyles" jsonb;`

// نافذة "تعديل التصميم مباشر" — تفتح نفس المعاينة الحقيقية اللي يشوفها
// الضيف (InvitationFullView) بوضع تعديل مفعّل، مع شريط علوي للحفظ/الإغلاق.
// كل التعديلات تتجمع بكائن inv.textStyles وتنحفظ بزر "حفظ" عبر saveInvitation
// (نفس دالة حفظ الدعوة العادية، بدون أي Backend أو Cache إضافي).
export default function DesignPanel({
  invitation,
  onClose,
  onSaved,
  customFonts = [],
}: {
  invitation: Invitation
  onClose: () => void
  onSaved: () => void
  // خطوط مخصصة محفوظة بإعدادات الموقع (SiteSettings.customFonts) —
  // تُعرض بقائمة اختيار الخط جنب الخطوط الجاهزة.
  customFonts?: CustomFont[]
}) {
  // الدعوة تنعرض داخل iframe بعرض جوال حقيقي، واللوحات هنا برّا الدعوة
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const { styles, sections, value } = useDesignBridge(iframeRef, invitation, customFonts)
  const [frameWidth, setFrameWidth] = useState<number>(390)
  const [showGhosts, setShowGhosts] = useState(false)
  const WIDTHS: { w: number; label: string }[] = [
    { w: 360, label: "صغير 360" },
    { w: 390, label: "عادي 390" },
    { w: 430, label: "كبير 430" },
    { w: 0, label: "عرض كامل" },
  ]
  // النسخة اللي بدأنا منها — نحدّثها بعد كل حفظ ناجح (شوف saveInvitationMerged)
  const baseRef = useRef<Invitation>(invitation)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [missingColumnSql, setMissingColumnSql] = useState<string | null>(null)

  const handleSave = async () => {
    setSaving(true)
    setMissingColumnSql(null)
    const ours = { ...invitation, textStyles: styles }
    const result = await saveInvitationMerged(baseRef.current, ours)
    if (result.success) baseRef.current = ours
    setSaving(false)

    if (!result.success) {
      console.error("فشل حفظ التصميم:", result.error)
      return
    }
    if (!result.savedTextStyles) {
      // عمود textStyles غير موجود بعد بقاعدة البيانات — نعرض أمر الـ SQL
      // اللازم إضافته حتى تنحفظ تعديلات التصميم فعلياً بالمرة الجاية.
      setMissingColumnSql(ADD_TEXT_STYLES_COLUMN_SQL)
      return
    }

    setSaved(true)
    onSaved()
    setTimeout(() => setSaved(false), 1800)
  }

  return (
    <div className="fixed inset-0 z-[500] flex flex-col w-full h-full bg-[#0D0706]">
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[530] flex items-center gap-1 bg-black/50 border border-white/15 rounded-full p-1" dir="rtl">
        {WIDTHS.map((o) => (
          <button
            key={o.w}
            onClick={() => setFrameWidth(o.w)}
            className={`px-3 py-1 rounded-full text-[11px] font-bold ${frameWidth === o.w ? "bg-[#B8862F] text-white" : "text-white/70"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <button
        onClick={() => {
          const v = !showGhosts
          setShowGhosts(v)
          iframeRef.current?.contentWindow?.postMessage({ type: "design-call", fn: "setGhosts", args: [v] }, window.location.origin)
        }}
        title="العناصر المطفأة تختفي بالتصميم مثل المعاينة، فعّليه لو تبين ترجعين تشغّلين وحدة منها"
        className={`absolute top-3 left-4 z-[530] px-3 py-1.5 rounded-full text-[11px] font-bold border ${showGhosts ? "bg-[#B8862F] text-white border-[#B8862F]" : "text-white/80 border-white/20 bg-black/50"}`}
      >
        {showGhosts ? "👁 العناصر المطفأة: ظاهرة" : "👁 العناصر المطفأة: مخفية"}
      </button>
      <div className="absolute top-3 z-[530] flex items-center gap-2 inset-inline-end-4">
        <button
          onClick={onClose}
          className="px-3 py-1.5 rounded-full text-[11px] font-bold bg-black/60 text-white border border-white/20"
        >
          إغلاق
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-1.5 rounded-full text-[11px] font-bold bg-[#B8862F] text-white shadow-lg disabled:opacity-60"
        >
          {saving ? "جارِ الحفظ..." : saved ? "✅ تم الحفظ" : "💾 حفظ التصميم"}
        </button>
      </div>

      {missingColumnSql && (
        <div className="absolute top-16 inset-inline-end-4 z-[530] max-w-sm rounded-xl bg-[#2A1B12] border border-[#B8862F] p-4 text-[11px] text-[#F1D989] leading-relaxed">
          <p className="mb-2 font-bold">
            ⚠️ عمود "textStyles" غير موجود بقاعدة البيانات بعد — التعديل
            انحفظ محلياً بس مو بالقاعدة. أضف هذا العمود بمحرر SQL بلوحة
            Supabase ثم احفظ مرة ثانية:
          </p>
          <pre className="whitespace-pre-wrap bg-black/40 rounded-lg p-2 text-[10px] dir-ltr text-left">
            {missingColumnSql}
          </pre>
        </div>
      )}

      {/* إطار الجوال — الدعوة داخله بس، اللوحات برّا */}
      <div className="absolute inset-x-0 bottom-0 top-12 flex justify-center">
        <div
          style={{
            height: "100%",
            width: frameWidth === 0 ? "100%" : frameWidth,
            maxWidth: "100%",
            overflow: "hidden",
            background: "#000",
            borderRadius: frameWidth === 0 ? 0 : 18,
            boxShadow: frameWidth === 0 ? "none" : "0 0 0 1px #3A2A1E, 0 20px 60px rgba(0,0,0,.5)",
          }}
        >
          <iframe
            ref={iframeRef}
            src={`${window.location.pathname}?designframe=1`}
            title="التصميم المباشر"
            allow="autoplay; fullscreen"
            style={{ width: "100%", height: "100%", border: 0, display: "block" }}
          />
        </div>
      </div>

      <RemoteEditProvider value={value}>
        <EditPanel />
        <BackgroundsMenu sections={sections} />
      </RemoteEditProvider>
    </div>
  )
}
