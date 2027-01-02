import { useState } from "react"
import { AR_MONTHS } from "./AddToCalendar"

type Row = { id: number; kind: string; amount: number; created_at: string; customer?: string | null }

const DAYS = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"]
const money = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2)} ريال`
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
const sum = (a: Row[]) => Math.round(a.reduce((t, r) => t + r.amount, 0) * 100) / 100

// رزنامة الطلبات: كل الأرقام من آخر تصفير (rows ما تحتوي المصفّر).
// الطلب = أي مبلغ داخل ما عدا الإضافة الفردية (نفس ترقيم السجل).
export default function AccountsCalendar({ rows }: { rows: Row[] }) {
  const now = new Date()
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1))
  const [picked, setPicked] = useState<string | null>(null)

  const orders = rows.filter((r) => r.amount > 0 && r.kind !== "personal")
  const expenses = rows.filter((r) => r.amount < 0)
  const byDay = new Map<string, Row[]>()
  for (const r of orders) {
    const k = dayKey(new Date(r.created_at))
    byDay.set(k, [...(byDay.get(k) || []), r])
  }
  const inMonth = orders.filter((r) => {
    const d = new Date(r.created_at)
    return d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth()
  })
  const today = byDay.get(dayKey(now)) || []
  const best = [...byDay.values()].sort((a, b) => b.length - a.length)[0]
  const first = orders.length ? new Date(Math.min(...orders.map((r) => +new Date(r.created_at)))) : null
  const shortDate = (d: Date) => `${d.getDate()} ${AR_MONTHS[d.getMonth()]}`

  const cells: (number | null)[] = [
    ...Array(month.getDay()).fill(null),
    ...Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, i) => i + 1),
  ]
  const go = (n: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))
    setPicked(null)
  }
  const pickedList = picked ? byDay.get(picked) || [] : []

  const Stat = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
    <div className="rounded-2xl border border-[#e5d9c3] bg-white p-3 text-center">
      <p className="text-xs text-[#8a7561]">{label}</p>
      <p className="text-xl font-bold mt-1" style={{ color: "#8a5f14" }}>{value}</p>
      {hint && <p className="text-[11px] text-[#8a7561] mt-0.5">{hint}</p>}
    </div>
  )

  return (
    <div className="mt-5">
      <h3 className="font-bold mb-2">🗓 رزنامة الطلبات</h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Stat label="الطلبات من آخر تصفير" value={String(orders.length)} hint={first ? `أول طلب ${shortDate(first)}` : undefined} />
        <Stat label="دخل الطلبات" value={money(sum(orders))} />
        <Stat label="الخصومات" value={money(-sum(expenses) || 0)} />
        <Stat label="طلبات اليوم" value={String(today.length)} hint={money(sum(today))} />
        <Stat label="متوسط الطلب" value={money(orders.length ? Math.round((sum(orders) / orders.length) * 100) / 100 : 0)} />
        <Stat label="أكثر يوم" value={best ? `${best.length} طلب` : "—"} hint={best ? shortDate(new Date(best[0].created_at)) : undefined} />
      </div>

      <div className="mt-3 rounded-2xl border border-[#e5d9c3] bg-white p-3">
        <div className="flex items-center justify-between gap-2 mb-2">
          <button type="button" onClick={() => go(-1)} className="px-3 py-1 rounded-full border border-[#e5d9c3] text-sm">السابق</button>
          <div className="text-center">
            <p className="font-bold">{AR_MONTHS[month.getMonth()]} {month.getFullYear()}</p>
            <p className="text-xs text-[#8a7561]">{inMonth.length} طلب — {money(sum(inMonth))}</p>
          </div>
          <button type="button" onClick={() => go(1)} className="px-3 py-1 rounded-full border border-[#e5d9c3] text-sm">التالي</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {DAYS.map((d) => (
            <span key={d} className="text-[10px] text-[#8a7561]">{d}</span>
          ))}
          {cells.map((n, i) => {
            if (!n) return <span key={i} />
            const k = dayKey(new Date(month.getFullYear(), month.getMonth(), n))
            const count = byDay.get(k)?.length || 0
            return (
              <button
                key={i}
                type="button"
                onClick={() => setPicked(picked === k ? null : k)}
                className="rounded-lg py-1 min-h-[46px] flex flex-col items-center border"
                style={{
                  background: count ? "#fbf0d4" : "transparent",
                  borderColor: picked === k ? "#8a5f14" : k === dayKey(now) ? "#D4AF37" : "transparent",
                }}
              >
                <span className="text-xs">{n}</span>
                {count > 0 && <b className="text-sm" style={{ color: "#8a5f14" }}>{count}</b>}
              </button>
            )
          })}
        </div>
        {picked && (
          <ul className="mt-3 border-t border-dashed border-[#e5d9c3] pt-2 text-sm">
            {pickedList.map((r) => (
              <li key={r.id} className="flex justify-between py-1">
                <span>{r.customer || "بدون اسم"}</span>
                <span>{money(r.amount)}</span>
              </li>
            ))}
            {!pickedList.length && <li className="text-center text-[#8a7561]">ما أكو طلبات بهذا اليوم</li>}
          </ul>
        )}
        <p className="text-[11px] text-[#8a7561] mt-2 text-center">الرقم تحت اليوم = عدد الطلبات. اضغطي اليوم حتى تشوفين الأسماء.</p>
      </div>
    </div>
  )
}
