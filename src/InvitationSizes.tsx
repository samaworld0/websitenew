import { Fragment, useEffect, useMemo, useState } from "react"
import { supabase } from "./backend"
import { fetchSizes, fetchViews, type SizeStat, type ViewStat } from "./views"
import type { Invitation } from "./types"

type SortKey = "size" | "files" | "views"
type FileRow = { name: string; bytes: number }
const mb = (n: number) => (n / 1048576).toFixed(1)

// أداة فرز: تعرض كل دعوة مع عدد ملفاتها وحجمها وزياراتها، وتفتحين أي دعوة
// لتشوفين قائمة ملفاتها من الأكبر للأصغر.
export default function InvitationSizes({ invitations }: { invitations: Invitation[] }) {
  const [sizes, setSizes] = useState<Map<number, SizeStat> | null>(null)
  const [views, setViews] = useState<Map<number, ViewStat>>(new Map())
  const [sort, setSort] = useState<SortKey>("size")
  const [open, setOpen] = useState<number | null>(null)
  const [files, setFiles] = useState<FileRow[] | null>(null)
  const [err, setErr] = useState("")

  useEffect(() => {
    fetchSizes().then(setSizes).catch(() => setErr("تعذّر تحميل الأحجام"))
    fetchViews().then(setViews).catch(() => {})
  }, [])

  const rows = useMemo(() => {
    const list = invitations.map((inv) => ({
      inv,
      s: sizes?.get(inv.id),
      v: views.get(inv.id),
    }))
    const key = (r: (typeof list)[number]) =>
      sort === "size" ? r.s?.total || 0 : sort === "files" ? r.s?.files || 0 : r.v?.total || 0
    return list.sort((a, b) => key(b) - key(a))
  }, [invitations, sizes, views, sort])

  const toggle = async (id: number) => {
    if (open === id) return setOpen(null)
    setOpen(id)
    setFiles(null)
    const { data } = await supabase.rpc("invitation_files", { p_id: id })
    setFiles(((data as any[]) || []).map((r) => ({ name: r.name, bytes: Number(r.bytes) })))
  }

  const tab = (k: SortKey, label: string) => (
    <button
      onClick={() => setSort(k)}
      className={`px-4 py-1.5 rounded-full text-sm font-bold border ${
        sort === k ? "bg-[#2C1810] text-white border-[#2C1810]" : "border-[#e5d9c3] text-[#2C1810]"
      }`}
    >
      {label}
    </button>
  )

  return (
    <div className="rounded-2xl border border-[#e5d9c3] bg-white p-5 sm:p-7 flex flex-col gap-3">
      <div>
        <h3 className="text-lg font-bold" style={{ fontFamily: "Amiri, serif" }}>
          حجم الدعوات وعدد ملفاتها
        </h3>
        <p className="text-sm text-[#8a7561] mt-1">
          رتّبي الدعوات حسب الحجم أو عدد الملفات أو الزيارات، واضغطي على أي دعوة لتشوفين ملفاتها من الأكبر للأصغر.
          الأحجام تقريبية (الملف المشترك بين دعوتين ينحسب بكل وحدة).
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {tab("size", "الأكبر حجماً")}
        {tab("files", "الأكثر ملفات")}
        {tab("views", "الأكثر زيارات")}
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      {!sizes && !err && <p className="text-sm text-[#8a7561]">جارٍ التحميل...</p>}
      {sizes && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead>
              <tr className="text-[#8a7561] border-b border-[#e5d9c3]">
                <th className="py-2 px-2 font-bold">الدعوة</th>
                <th className="py-2 px-2 font-bold">الملفات</th>
                <th className="py-2 px-2 font-bold">الحجم</th>
                <th className="py-2 px-2 font-bold">الزيارات</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ inv, s, v }) => (
                <Fragment key={inv.id}>
                  <tr
                    onClick={() => toggle(inv.id)}
                    className="border-b border-[#f0e8d8] cursor-pointer hover:bg-[#fdf8ee]"
                  >
                    <td className="py-2 px-2 font-bold text-[#2C1810]">
                      {inv.title || inv.groom || inv.id}
                      {inv.isPrivate ? <span className="text-xs text-[#8a7561] font-normal"> (خاصة)</span> : null}
                    </td>
                    <td className="py-2 px-2">{s?.files ?? 0}</td>
                    <td className={`py-2 px-2 font-bold ${s && s.total > 20 * 1048576 ? "text-red-600" : ""}`}>
                      {s ? mb(s.total) + " MB" : "—"}
                    </td>
                    <td className="py-2 px-2">{v?.total ?? 0}</td>
                  </tr>
                  {open === inv.id && (
                    <tr>
                      <td colSpan={4} className="bg-[#fdf8ee] px-3 py-2">
                        {!files ? (
                          <span className="text-xs text-[#8a7561]">جارٍ التحميل...</span>
                        ) : (
                          <ul className="text-xs space-y-1" dir="ltr">
                            {files.map((f) => (
                              <li key={f.name} className="flex justify-between gap-3">
                                <span className="truncate">{decodeURIComponent(f.name)}</span>
                                <b>{mb(f.bytes)} MB</b>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
