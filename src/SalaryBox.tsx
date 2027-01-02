import { useEffect, useState } from "react"
import { supabase } from "./backend"

const STATUS = [
  { key: "delivered", label: "✅ تم التسليم", color: "#3B8C6E" },
  { key: "waiting", label: "⏳ انتظار", color: "#B8862F" },
  { key: "inshallah", label: "🤲 إلى أن يفرجها الله", color: "#5b2bb5" },
]

// خانة راتب عبدالله: بس حالة، ما تأثر على الحصالة ولا الحسابات
export default function SalaryBox() {
  const [row, setRow] = useState<{ status: string | null; updated_at: string; owed: number | null } | null>(null)
  const [owed, setOwed] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  useEffect(() => {
    supabase.from("salary_status").select("status,updated_at,owed").eq("person", "abdullah").maybeSingle().then(({ data, error }) => {
      if (error) setErr("تعذّر تحميل الراتب: " + error.message)
      else {
        setRow(data)
        setOwed(data?.owed != null ? String(Number(data.owed)) : "")
      }
    })
  }, [])

  const save = async (status: string) => {
    setBusy(true)
    setErr("")
    const next = { status, updated_at: new Date().toISOString() }
    const { error } = await supabase.from("salary_status").upsert({ person: "abdullah", ...next })
    setBusy(false)
    if (error) return setErr("تعذّر الحفظ: " + error.message)
    setRow({ ...next, owed: row?.owed ?? null })
  }

  // المبلغ المتبقي: ينحفظ لحاله بدون ما يغيّر الحالة
  const saveOwed = async () => {
    const n = owed.trim() === "" ? null : Number(owed)
    if (n !== null && !(n >= 0)) return setErr("اكتبي مبلغ صحيح")
    setBusy(true)
    setErr("")
    const updated_at = new Date().toISOString()
    const { error } = await supabase.from("salary_status").upsert({ person: "abdullah", owed: n, updated_at })
    setBusy(false)
    if (error) return setErr("تعذّر الحفظ: " + error.message)
    setRow({ status: row?.status ?? null, owed: n, updated_at })
  }

  const current = STATUS.find((s) => s.key === row?.status)

  return (
    <div className="mt-5 rounded-2xl border border-[#D4AF37] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">💵 الراتب — عبدالله</h3>
        <b className="text-sm" style={{ color: current?.color || "#8a7561" }}>{current?.label || "ما تحدد بعد"}</b>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        {STATUS.map((s) => (
          <button
            key={s.key}
            type="button"
            disabled={busy}
            onClick={() => save(s.key)}
            className="px-4 py-2 rounded-full text-sm font-bold border disabled:opacity-50"
            style={row?.status === s.key ? { background: s.color, borderColor: s.color, color: "#fff" } : { borderColor: s.color, color: s.color }}
          >
            {s.label}
          </button>
        ))}
      </div>
      <form
        className="flex flex-wrap items-center gap-2 mt-3 border-t border-dashed border-[#e5d9c3] pt-3"
        onSubmit={(e) => {
          e.preventDefault()
          saveOwed()
        }}
      >
        <input type="number" inputMode="decimal" min={0} step="any" value={owed} onChange={(e) => setOwed(e.target.value)} placeholder="الرقم" className="w-28 rounded-xl border border-[#e5d9c3] px-3 py-2" />
        <span className="text-sm font-bold">ريال المتبقية في ذمة المدير الملعون</span>
        <button type="submit" disabled={busy} className="px-4 py-2 rounded-full text-sm font-bold text-white disabled:opacity-50" style={{ background: "#B5473A" }}>
          حفظ
        </button>
      </form>
      {row?.owed != null && (
        <p className="text-lg font-bold mt-2 text-center" style={{ color: "#B5473A" }}>
          {Number(row.owed)} ريال المتبقية في ذمة المدير الملعون
        </p>
      )}
      {row && <p className="text-xs text-[#8a7561] mt-2">آخر تغيير: {new Date(row.updated_at).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" })}</p>}
      {err && <p className="text-sm text-red-600 font-bold mt-2">{err}</p>}
    </div>
  )
}
