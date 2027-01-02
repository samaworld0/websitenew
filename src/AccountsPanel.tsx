import { useEffect, useState } from "react"
import { supabase } from "./backend"
import AccountsCalendar from "./AccountsCalendar"
import SalaryBox from "./SalaryBox"
import { AR_MONTHS } from "./AddToCalendar"

type Entry = { id: number; kind: "canva" | "website" | "custom" | "supabase_sub" | "canva_sub" | "custom_expense" | "personal" | "personal_expense"; amount: number; created_at: string; customer?: string | null; order_no?: number | null; owner?: "fatima" | "abdullah" | null; cashed_at?: string | null }

const PEOPLE = ["فاطمة", "عبدالله"]
const OWNER_KEY = ["fatima", "abdullah"] as const
const KIND_LABEL: Record<Entry["kind"], string> = { canva: "كانفا", website: "ويب سايت", custom: "مخصص", supabase_sub: "اشتراك Supabase", canva_sub: "اشتراك كانفا", custom_expense: "خصم مخصص", personal: "إضافة فردية", personal_expense: "خصم فردي" }
const money = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2)} ريال`

const SupabaseLogo = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
    <path d="M13.4 22.2c-.6.8-1.9.3-1.9-.7V13h8.6c1.4 0 2.1 1.6 1.2 2.6z" fill="#3ECF8E" />
    <path d="M10.6 1.8c.6-.8 1.9-.3 1.9.7V11H3.9c-1.4 0-2.1-1.6-1.2-2.6z" fill="#249361" />
  </svg>
)
const CanvaLogo = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
    <defs>
      <linearGradient id="cv" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#00C4CC" />
        <stop offset="1" stopColor="#7D2AE8" />
      </linearGradient>
    </defs>
    <circle cx="12" cy="12" r="11" fill="url(#cv)" />
    <path d="M15.6 15.2a4.2 4.2 0 1 1 0-6.4" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
)

// الحسابات: كل ضغطة تسجّل مبلغ ويتقسم نصين بين فاطمة وعبدالله.
export default function AccountsPanel() {
  const [rows, setRows] = useState<Entry[] | null>(null)
  const [custom, setCustom] = useState("")
  const [customExp, setCustomExp] = useState("")
  const [personal, setPersonal] = useState("")
  const [personalExp, setPersonalExp] = useState("")
  const [customer, setCustomer] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [monthSel, setMonthSel] = useState("")
  // آخر دفعة تصفير (حتى نكدر نرجعها)
  const [lastReset, setLastReset] = useState<{ col: "reset_at" | "cashed_at"; at: string } | null>(null)

  const load = async () => {
    const { data, error } = await supabase
      .from("accounts_ledger")
      .select("id,kind,amount,created_at,customer,order_no,owner,cashed_at")
      .is("reset_at", null)
      .order("created_at", { ascending: false })
    if (error) return setErr("تعذّر تحميل الحسابات: " + error.message)
    setRows((data || []).map((r: any) => ({ ...r, amount: Number(r.amount) })))
    const last = await supabase.from("accounts_ledger").select("reset_at").not("reset_at", "is", null).order("reset_at", { ascending: false }).limit(1)
    const cash = await supabase.from("accounts_ledger").select("cashed_at").is("reset_at", null).not("cashed_at", "is", null).order("cashed_at", { ascending: false }).limit(1)
    const a = last.data?.[0]?.reset_at
    const b = cash.data?.[0]?.cashed_at
    // الأحدث من الاثنين: تصفير كامل (reset_at) أو تصفير شهر من الحصالة (cashed_at)
    setLastReset(b && (!a || new Date(b) > new Date(a)) ? { col: "cashed_at", at: b } : a ? { col: "reset_at", at: a } : null)
  }
  useEffect(() => {
    load()
  }, [])

  const add = async (kind: Entry["kind"], amount: number): Promise<boolean> => {
    const expense = amount < 0
    if (!expense && !customer.trim()) return setErr("اكتبي اسم صاحب الطلب أول"), false
    if (!amount) return setErr("اكتبي مبلغ صحيح"), false
    if (expense && !window.confirm(`خصم ${money(-amount)} (${KIND_LABEL[kind]}) من الحصالة؟ يتقسم بين فاطمة وعبدالله.`)) return false
    setBusy(true)
    setErr("")
    const { error } = await supabase
      .from("accounts_ledger")
      .insert({ kind, amount, customer: expense ? null : customer.trim().slice(0, 80) })
    setBusy(false)
    if (error) return setErr("تعذّر الحفظ: " + error.message), false
    if (!expense) setCustomer("")
    await load()
    return true
  }

  // إضافة فردية: تروح كلها لشخص واحد ولا تنقسم على الثنين
  const addPersonal = async (owner: "fatima" | "abdullah"): Promise<boolean> => {
    const amount = Number(personal)
    if (!(amount > 0)) return setErr("اكتبي مبلغ صحيح"), false
    setBusy(true)
    setErr("")
    const { error } = await supabase
      .from("accounts_ledger")
      .insert({ kind: "personal", amount, owner, customer: customer.trim() ? customer.trim().slice(0, 80) : null })
    setBusy(false)
    if (error) return setErr("تعذّر الحفظ: " + error.message), false
    setPersonal("")
    setCustomer("")
    await load()
    return true
  }

  // خصم فردي: ينخصم كامل من حصالة شخص واحد ولا ينقسم
  const addPersonalExpense = async (owner: "fatima" | "abdullah"): Promise<boolean> => {
    const amount = Math.abs(Number(personalExp))
    if (!(amount > 0)) return setErr("اكتبي مبلغ صحيح"), false
    const who = PEOPLE[OWNER_KEY.indexOf(owner)]
    if (!window.confirm(`خصم ${money(amount)} من حصالة ${who} فقط (ما ينقسم)؟`)) return false
    setBusy(true)
    setErr("")
    const { error } = await supabase
      .from("accounts_ledger")
      .insert({ kind: "personal_expense", amount: -amount, owner, customer: null })
    setBusy(false)
    if (error) return setErr("تعذّر الحفظ: " + error.message), false
    setPersonalExp("")
    await load()
    return true
  }

  const remove = async (e: Entry) => {
    if (!window.confirm(`حذف عملية ${e.customer ? e.customer + " — " : ""}${KIND_LABEL[e.kind]} (${money(e.amount)})؟`)) return
    const { error } = await supabase.from("accounts_ledger").delete().eq("id", e.id)
    if (error) return setErr("تعذّر الحذف: " + error.message)
    await load()
  }

  // تصفير كامل: ما نحذف السجل فعلياً، نعلّمه "مُصفَّر" فيختفي ويصير الرصيد صفر
  // (يبقى محفوظ بقاعدة البيانات لو احتجتيه).
  const resetAll = async () => {
    if (!rows?.length) return
    if (!window.confirm(`تصفير الحسابات بالكامل؟ (${rows.length} عملية، المجموع ${money(total)}). يرجع رصيد فاطمة وعبدالله صفر.`)) return
    setBusy(true)
    const { error } = await supabase
      .from("accounts_ledger")
      .update({ reset_at: new Date().toISOString() })
      .is("reset_at", null)
    setBusy(false)
    if (error) return setErr("تعذّر التصفير: " + error.message)
    await load()
  }

  // "سنة-شهر" حسب توقيت الجهاز
  const monthKey = (iso: string) => {
    const d = new Date(iso)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
  }
  const monthLabel = (k: string) => `${AR_MONTHS[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`
  // الباقي بالحصالة: اللي انصفّر شهره يبقى بالرزنامة والسجل بس ما ينحسب بالفلوس
  const live = (rows || []).filter((r) => !r.cashed_at)
  const months = [...new Set(live.map((r) => monthKey(r.created_at)))].sort().reverse()
  const selMonth = months.includes(monthSel) ? monthSel : months[0] || ""

  // تصفير شهر واحد بس: باقي الأشهر تبقى بالحصالة
  const resetMonth = async () => {
    const list = live.filter((r) => monthKey(r.created_at) === selMonth)
    if (!list.length) return
    const sum = list.reduce((a, r) => a + r.amount, 0)
    if (!window.confirm(`تصفير فلوس شهر ${monthLabel(selMonth)} من الحصالة؟ الرزنامة تبقى مثل ما هي. (${list.length} عملية، المجموع ${money(sum)}). تكدرين ترجعينه من زر استرجاع التصفير.`)) return
    setBusy(true)
    setErr("")
    const { error } = await supabase
      .from("accounts_ledger")
      .update({ cashed_at: new Date().toISOString() })
      .in("id", list.map((r) => r.id))
      .is("reset_at", null)
    setBusy(false)
    if (error) return setErr("تعذّر التصفير: " + error.message)
    await load()
  }

  // استرجاع آخر تصفير (كامل أو شهر)
  const undoReset = async () => {
    if (!lastReset) return
    setBusy(true)
    setErr("")
    const { data, error } = await supabase.from("accounts_ledger").select("amount").eq(lastReset.col, lastReset.at)
    const when = new Date(lastReset.at).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" })
    const sum = (data || []).reduce((a: number, r: any) => a + Number(r.amount), 0)
    if (error || !window.confirm(`استرجاع التصفير المسوّى في ${when}؟ (${data.length} عملية، المجموع ${money(sum)})`)) {
      setBusy(false)
      if (error) setErr("تعذّر الاسترجاع: " + error.message)
      return
    }
    const res = await supabase.from("accounts_ledger").update({ [lastReset.col]: null }).eq(lastReset.col, lastReset.at)
    setBusy(false)
    if (res.error) return setErr("تعذّر الاسترجاع: " + res.error.message)
    await load()
  }

  const total = live.reduce((a, r) => a + r.amount, 0)
  // رقم الطلب = ترتيبه بين الطلبات الموجودة قدامج (بدون المصفّرة القديمة): الأقدم #1 والأحدث آخر رقم
  const orderNo = new Map<number, number>()
  ;(rows || [])
    .filter((r) => r.amount > 0 && r.kind !== "personal")
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
    .forEach((r, i) => orderNo.set(r.id, i + 1))
  // المشترك ينقسم نصين، والفردي يروح لصاحبه بس
  const sharedTotal = live.filter((r) => r.kind !== "personal" && r.kind !== "personal_expense").reduce((a, r) => a + r.amount, 0)
  const personalOf = (key: string) => live.filter((r) => (r.kind === "personal" || r.kind === "personal_expense") && r.owner === key).reduce((a, r) => a + r.amount, 0)
  const shareOf = (i: number) => Math.round((sharedTotal / PEOPLE.length + personalOf(OWNER_KEY[i])) * 100) / 100
  const btn = "px-6 py-3 rounded-2xl font-bold text-white disabled:opacity-50"

  return (
    <div className="max-w-2xl mx-auto" dir="rtl">
      <h2 className="text-xl font-bold mb-4" style={{ fontFamily: "Amiri, serif" }}>الحسابات</h2>

      <div className="rounded-2xl border border-[#e5d9c3] bg-white p-5 flex flex-col gap-4">
        <input
          type="text"
          value={customer}
          onChange={(e) => setCustomer(e.target.value)}
          maxLength={80}
          placeholder="اسم صاحب الطلب"
          className="w-full rounded-xl border border-[#e5d9c3] px-4 py-3"
        />
        <div className="flex flex-wrap gap-3">
          <button disabled={busy} onClick={() => add("canva", 40)} className={btn} style={{ background: "#7D2AE8" }}>
            كانفا — 40 ريال
          </button>
          <button disabled={busy} onClick={() => add("website", 60)} className={btn} style={{ background: "#2A6F97" }}>
            ويب سايت — 60 ريال
          </button>
          <button disabled={busy} onClick={() => add("website", 55)} className={btn} style={{ background: "#3B8C6E" }}>
            ويب سايت — 55 ريال
          </button>
        </div>
        <div className="flex flex-wrap gap-3 border-t border-dashed border-[#e5d9c3] pt-4">
          <button disabled={busy} onClick={() => add("supabase_sub", -90)} className={btn + " flex items-center gap-2"} style={{ background: "#1c1c1c" }}>
            <SupabaseLogo /> خصم 90 ريال — اشتراك Supabase
          </button>
          <button disabled={busy} onClick={() => add("canva_sub", -50)} className={btn + " flex items-center gap-2"} style={{ background: "#5b2bb5" }}>
            <CanvaLogo /> خصم 50 ريال — اشتراك كانفا
          </button>
        </div>
        <form
          className="flex flex-wrap items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            const v = Number(custom)
            add("custom", v).then((ok) => ok && setCustom(""))
          }}
        >
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="مبلغ مخصص"
            className="w-40 rounded-xl border border-[#e5d9c3] px-4 py-3"
          />
          <button disabled={busy || !custom} type="submit" className={btn} style={{ background: "#B8862F" }}>
            + مخصص
          </button>
        </form>
        <form
          className="flex flex-wrap items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            const v = Math.abs(Number(customExp))
            add("custom_expense", -v).then((ok) => ok && setCustomExp(""))
          }}
        >
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={customExp}
            onChange={(e) => setCustomExp(e.target.value)}
            placeholder="مبلغ الخصم المخصص"
            className="w-40 rounded-xl border border-[#e5d9c3] px-4 py-3"
          />
          <button disabled={busy || !customExp} type="submit" className={btn} style={{ background: "#B5473A" }}>
            − خصم مخصص
          </button>
        </form>
        <form className="flex flex-wrap items-center gap-3 border-t border-dashed border-[#e5d9c3] pt-4" onSubmit={(e) => e.preventDefault()}>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={personal}
            onChange={(e) => setPersonal(e.target.value)}
            placeholder="مبلغ إضافة فردية"
            className="w-40 rounded-xl border border-[#e5d9c3] px-4 py-3"
          />
          {PEOPLE.map((name, i) => (
            <button key={name} type="button" disabled={busy || !personal} onClick={() => addPersonal(OWNER_KEY[i])} className={btn} style={{ background: i ? "#2A6F97" : "#A8527E" }}>
              + فردي لـ{name}
            </button>
          ))}
          <p className="w-full text-xs text-[#8a7561]">الإضافة الفردية تروح كاملة لشخص واحد بس وما تنقسم. اسم صاحب الطلب فوق اختياري لها.</p>
        </form>
        <form className="flex flex-wrap items-center gap-3 border-t border-dashed border-[#e5d9c3] pt-4" onSubmit={(e) => e.preventDefault()}>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={personalExp}
            onChange={(e) => setPersonalExp(e.target.value)}
            placeholder="مبلغ الخصم الفردي"
            className="w-40 rounded-xl border border-[#e5d9c3] px-4 py-3"
          />
          {PEOPLE.map((name, i) => (
            <button key={name} type="button" disabled={busy || !personalExp} onClick={() => addPersonalExpense(OWNER_KEY[i])} className={btn} style={{ background: i ? "#1f5673" : "#8a3a62" }}>
              − خصم فردي من {name}
            </button>
          ))}
          <p className="w-full text-xs text-[#8a7561]">الخصم الفردي ينخصم كامل من حصالة شخص واحد بس وما ينقسم على الثنين.</p>
        </form>
        {err && <p className="text-sm text-red-600 font-bold">{err}</p>}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4">
        {PEOPLE.map((name, i) => (
          <div key={name} className="rounded-2xl border border-[#D4AF37] bg-[#fbf6ea] p-5 text-center">
            <p className="text-sm text-[#8a7561]">🐷 حصالة</p>
            <p className="text-lg font-bold">{name}</p>
            <p className="text-2xl font-bold mt-2" style={{ color: "#8a5f14" }}>
              {rows ? money(shareOf(i)) : "..."}
            </p>
          </div>
        ))}
      </div>
      <p className="text-center text-sm text-[#8a7561] mt-3">المجموع الكلي: {rows ? money(total) : "..."}</p>
      <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
        {months.length > 0 && (
          <>
            <select value={selMonth} onChange={(e) => setMonthSel(e.target.value)} className="rounded-full border border-[#e5d9c3] bg-white px-3 py-2 text-sm">
              {months.map((m) => (
                <option key={m} value={m}>{monthLabel(m)}</option>
              ))}
            </select>
            <button disabled={busy} onClick={resetMonth} className="px-4 py-2 rounded-full text-sm font-bold border border-red-300 text-red-600 disabled:opacity-40">
              تصفير هذا الشهر
            </button>
          </>
        )}
        {lastReset && (
          <button disabled={busy} onClick={undoReset} className="px-4 py-2 rounded-full text-sm font-bold border border-[#D4AF37] text-[#8a5f14] disabled:opacity-40">
            ↩ استرجاع آخر تصفير
          </button>
        )}
      </div>
      <SalaryBox />
      {rows && (
        <div className="mt-5">
          <h3 className="font-bold mb-2">📊 تصنيف الدعوات</h3>
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "كانفا", color: "#7D2AE8", f: (r: Entry) => r.kind === "canva" },
              { label: "ويب سايت", color: "#2A6F97", f: (r: Entry) => r.kind === "website" },
              { label: "قسم ثاني", color: "#B8862F", f: (r: Entry) => r.amount > 0 && r.kind !== "canva" && r.kind !== "website" },
            ].map((c) => {
              const list = rows.filter((r) => r.amount > 0 && c.f(r))
              return (
                <div key={c.label} className="rounded-2xl border bg-white p-4 text-center" style={{ borderColor: c.color }}>
                  <p className="text-sm font-bold" style={{ color: c.color }}>{c.label}</p>
                  <p className="text-3xl font-bold mt-1">{list.length}</p>
                  <p className="text-xs text-[#8a7561] mt-1">{money(list.reduce((a, r) => a + r.amount, 0))}</p>
                </div>
              )
            })}
          </div>
          <p className="text-xs text-[#8a7561] mt-2 text-center">«قسم ثاني» = المبالغ المخصصة والإضافات الفردية. الخصومات ما تنحسب. الأرقام تتصفّر مع تصفير الحسابات.</p>
        </div>
      )}
      {rows && <AccountsCalendar rows={rows} />}
      <div className="text-center mt-3">
        <button
          disabled={busy || !rows?.length}
          onClick={resetAll}
          className="px-5 py-2 rounded-full text-sm font-bold border border-red-300 text-red-600 disabled:opacity-40"
        >
          🔄 تصفير الحسابات بالكامل
        </button>
      </div>

      <h3 className="font-bold mt-6 mb-2">السجل</h3>
      <ul className="rounded-2xl border border-[#e5d9c3] bg-white divide-y">
        {rows?.map((r) => (
          <li key={r.id} className="p-3 flex items-center justify-between gap-3 text-sm">
            <span>
              {r.customer && (
                <b className="block text-base">
                  {orderNo.has(r.id) && <span className="text-[#B8862F] font-bold">#{orderNo.get(r.id)} </span>}
                  {r.customer}
                </b>
              )}
              <b>{KIND_LABEL[r.kind]}</b> — {r.amount < 0 ? "خصم " + money(-r.amount) : money(r.amount)}
              <span className="text-[#8a7561]">
                {r.kind === "personal" || r.kind === "personal_expense"
                  ? ` (${r.amount < 0 ? "من حصالة" : "لـ"}${PEOPLE[OWNER_KEY.indexOf(r.owner as any)] || "؟"} فقط — ما تنقسم)`
                  : ` (${r.amount < 0 ? "على كل واحد" : "لكل واحد"} ${money(Math.abs(r.amount) / PEOPLE.length)})`}
              </span>
              <span className="block text-xs text-[#8a7561]">
                {new Date(r.created_at).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" })}
                {r.cashed_at && " — مصفّر من الحصالة"}
              </span>
            </span>
            <button onClick={() => remove(r)} className="text-xs text-red-600 border border-red-200 rounded-full px-3 py-1">
              حذف
            </button>
          </li>
        ))}
        {rows?.length === 0 && <li className="p-4 text-center text-[#8a7561]">ما أكو عمليات بعد</li>}
      </ul>
    </div>
  )
}
