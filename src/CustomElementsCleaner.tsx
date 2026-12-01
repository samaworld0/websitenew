import { useState } from "react"
import { loadInvitations, saveInvitationMerged, supabase } from "./backend"
import type { Invitation } from "./types"

type Group = { key: string; text: string; font: string; count: number; hidden: number; busy: boolean; state: string }

// عناصر نصية قديمة (custom:...) انضافت بنسخة سابقة من التصميم المباشر. نسخة
// الموقع الحالية ما تعرضها بأي مكان، لكن بياناتها وملفات خطوطها باقية بكل
// الدعوات. هنا تحذفينها نهائياً، ونحفظ نسخة احتياطية بجدول removed_custom_elements.
export default function CustomElementsCleaner() {
  const [groups, setGroups] = useState<Group[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState("")

  const scan = async () => {
    setBusy(true)
    setMsg("")
    const list = await loadInvitations()
    if (!list) {
      setBusy(false)
      return setMsg("تعذّر تحميل الدعوات، حاولي مرة ثانية")
    }
    const map = new Map<string, Group>()
    for (const inv of list) {
      for (const [k, v] of Object.entries((inv.textStyles || {}) as Record<string, any>)) {
        if (!k.startsWith("custom:")) continue
        const g = map.get(k) || {
          key: k,
          text: String(v?.text || "").trim().replace(/\s+/g, " ").slice(0, 70) || "(بدون نص)",
          font: v?.fontUrl ? decodeURIComponent(String(v.fontUrl).split("/").pop() || "") : "",
          count: 0,
          hidden: 0,
          busy: false,
          state: "",
        }
        g.count++
        if (v?.hidden) g.hidden++
        map.set(k, g)
      }
    }
    const out = [...map.values()].sort((a, b) => (b.font ? 1 : 0) - (a.font ? 1 : 0) || b.count - a.count)
    setGroups(out)
    setBusy(false)
    if (!out.length) setMsg("ما فيه عناصر مخصصة قديمة 👌")
  }

  const removeKeys = async (keys: string[], onState: (k: string, s: string) => void) => {
    const list = await loadInvitations()
    if (!list) throw new Error("تعذّر تحميل الدعوات")
    for (const inv of list) {
      const ts = (inv.textStyles || {}) as Record<string, any>
      const mine = keys.filter((k) => k in ts)
      if (!mine.length) continue
      // نسخة احتياطية أول
      const { error } = await supabase
        .from("removed_custom_elements")
        .insert(mine.map((k) => ({ invitation_id: inv.id, key: k, value: ts[k] })))
      if (error) throw new Error("تعذّر حفظ النسخة الاحتياطية: " + error.message)
      const next = { ...ts }
      for (const k of mine) delete next[k]
      const r = await saveInvitationMerged(inv, { ...inv, textStyles: next } as Invitation)
      if ((r as any)?.success === false) throw new Error("فشل حفظ دعوة: " + (inv.title || inv.id))
      mine.forEach((k) => onState(k, "جارٍ الحذف..."))
    }
  }

  const delOne = async (g: Group) => {
    if (!confirm(`حذف «${g.text}» نهائياً من ${g.count} دعوة؟ (تُحفظ نسخة احتياطية)`)) return
    setGroups((a) => a && a.map((x) => (x.key === g.key ? { ...x, busy: true, state: "جارٍ الحذف..." } : x)))
    try {
      await removeKeys([g.key], () => {})
      setGroups((a) => a && a.filter((x) => x.key !== g.key))
      setMsg("✅ انحذف. الخط المرتبط به صار غير مستخدم، وتقدرين تنظفينه من «تنظيف الملفات».")
    } catch (e: any) {
      setGroups((a) => a && a.map((x) => (x.key === g.key ? { ...x, busy: false, state: "⚠️ " + e.message } : x)))
    }
  }

  const delAll = async () => {
    if (!groups?.length) return
    if (!confirm(`حذف كل العناصر المخصصة (${groups.length} عنصر) من كل الدعوات؟ (تُحفظ نسخة احتياطية)`)) return
    setBusy(true)
    try {
      await removeKeys(groups.map((g) => g.key), () => {})
      setGroups([])
      setMsg("✅ انحذفت كلها. الخطوط المرتبطة بها صارت غير مستخدمة، نظّفيها من «تنظيف الملفات».")
    } catch (e: any) {
      setMsg("⚠️ " + e.message)
    }
    setBusy(false)
  }

  return (
    <div className="rounded-2xl border border-[#e5d9c3] bg-white p-5 sm:p-7 flex flex-col gap-3">
      <div>
        <h3 className="text-lg font-bold" style={{ fontFamily: "Amiri, serif" }}>
          حذف العناصر المخصصة القديمة
        </h3>
        <p className="text-sm text-[#8a7561] mt-1">
          نصوص قديمة (مثل «أم محمد وبناتها») انضافت بنسخة سابقة من التصميم المباشر. الموقع الحالي ما يعرضها
          للزوار، لكنها باقية بكل الدعوات مع خطوطها. احذفيها هنا نهائياً (تُحفظ نسخة احتياطية).
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          onClick={scan}
          disabled={busy}
          className="px-5 py-2 rounded-full text-sm font-bold bg-[#2C1810] text-white disabled:opacity-40"
        >
          {busy ? "جارٍ العمل..." : "🔍 فحص العناصر"}
        </button>
        {!!groups?.length && (
          <button
            onClick={delAll}
            disabled={busy}
            className="px-5 py-2 rounded-full text-sm font-bold bg-red-600 text-white disabled:opacity-40"
          >
            🗑 حذف الكل
          </button>
        )}
      </div>
      {msg && <p className="text-sm text-[#8a7561]">{msg}</p>}
      {groups?.map((g) => (
        <div key={g.key} className="flex flex-wrap items-center gap-3 border border-[#e5d9c3] rounded-xl p-3">
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-bold text-[#2C1810]">{g.text}</div>
            <div className="text-xs text-[#8a7561]">
              موجود بـ {g.count} دعوة{g.hidden ? ` (مخفي بـ ${g.hidden})` : ""}
              {g.font ? " · له خط مرفوع" : ""}
            </div>
            {g.font && (
              <div className="text-xs text-[#8a7561] truncate" dir="ltr">
                {g.font}
              </div>
            )}
            {g.state && <div className="text-xs mt-1">{g.state}</div>}
          </div>
          <button
            onClick={() => delOne(g)}
            disabled={g.busy || busy}
            className="px-4 py-2 rounded-full text-sm font-bold border border-red-300 bg-red-50 text-red-700 disabled:opacity-40"
          >
            🗑 حذف
          </button>
        </div>
      ))}
    </div>
  )
}
