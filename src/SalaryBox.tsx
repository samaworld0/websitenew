import { useEffect, useState } from "react"
import { supabase } from "./backend"

const STATUS = [
  { key: "delivered", label: "✅ تم التسليم", color: "#3B8C6E" },
  { key: "waiting", label: "⏳ انتظار", color: "#B8862F" },
  { key: "inshallah", label: "🤲 إلى أن يفرجها الله", color: "#5b2bb5" },
]

// خانة راتب عبدالله: بس حالة، ما تأثر على الحصالة ولا الحسابات
export default function SalaryBox() {
  const [row, setRow] = useState<{ status: string; updated_at: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  useEffect(() => {
    supabase.from("salary_status").select("status,updated_at").eq("person", "abdullah").maybeSingle().then(({ data, error }) => {
      if (error) setErr("تعذّر تحميل الراتب: " + error.message)
      else setRow(data)
    })
  }, [])

  const save = async (status: string) => {
    setBusy(true)
    setErr("")
    const next = { status, updated_at: new Date().toISOString() }
    const { error } = await supabase.from("salary_status").upsert({ person: "abdullah", ...next })
    setBusy(false)
    if (error) return setErr("تعذّر الحفظ: " + error.message)
    setRow(next)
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
      {row && <p className="text-xs text-[#8a7561] mt-2">آخر تغيير: {new Date(row.updated_at).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" })}</p>}
      {err && <p className="text-sm text-red-600 font-bold mt-2">{err}</p>}
    </div>
  )
}
