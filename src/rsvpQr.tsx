import { useEffect, useRef, useState } from "react"
import QRCode from "qrcode"
import { supabase, getCurrentSession } from "./backend"
import type { Invitation } from "./types"
import { useEditMode, injectFontFace } from "./LiveEditor"

// نظام باركود تأكيد الحضور (اختياري لكل دعوة): textStyles["qr-checkin"].hidden === true
export const isQrEnabled = (inv: Invitation) =>
  !!inv.textStyles?.["qr-checkin"]?.hidden

export const siteBase = () =>
  /\.vercel\.app$/.test(window.location.hostname)
    ? "https://www.samainvite.com"
    : window.location.origin

export async function registerRsvpQr(
  inv: Invitation,
  name: string,
  attendance: string,
  companions: number,
  message: string,
): Promise<{ id?: string; full?: boolean; dup?: boolean; existing?: boolean; name?: string }> {
  // الحماية حسب الجهاز (مو الاسم): لو هذا الجهاز سجّل بهالدعوة قبل ما نسمح بتسجيل ثاني.
  // نحفظ العلامة بمكانين (localStorage + كوكي) حتى لو واحد انمسح يبقى الثاني.
  const key = `qr-reg-${inv.id}`
  const readMark = (): string => {
    let a = ""
    try {
      a = localStorage.getItem(key) || ""
    } catch {
      /* تجاهل */
    }
    if (a) return a
    const c = document.cookie.split("; ").find((x) => x.startsWith(key + "="))
    return c ? decodeURIComponent(c.slice(key.length + 1)) : ""
  }
  const setMark = (id: string) => {
    try {
      localStorage.setItem(key, id)
    } catch {
      /* تجاهل */
    }
    document.cookie = `${key}=${encodeURIComponent(id)}; max-age=${60 * 60 * 24 * 730}; path=/; SameSite=Lax`
  }
  const clearMark = () => {
    try {
      localStorage.removeItem(key)
    } catch {
      /* تجاهل */
    }
    document.cookie = `${key}=; max-age=0; path=/`
  }
  const mark = readMark()
  if (mark) {
    // لو باركوده انحذف من لوحة الإدارة (خطأ مثلاً) نسمح له يسجّل من جديد.
    // علامة قديمة بدون رقم ("1") أو فشل التحقق = نبقي المنع.
    let deleted = false
    if (mark !== "1") {
      try {
        const { data, error } = await supabase.rpc("get_rsvp", { p_id: mark })
        deleted = !error && Array.isArray(data) && data.length === 0
        // سجّل قبل ولسا باركوده موجود وفعّال: نرجّع له باركوده نفسه بدل ما نسجّله من جديد
        if (!error && Array.isArray(data) && data.length > 0 && !data[0].disabled) {
          return { id: mark, existing: true, name: data[0].name }
        }
      } catch {
        /* تجاهل */
      }
    }
    if (!deleted) return { dup: true }
    clearMark()
  }
  try {
    const { data, error } = await supabase.rpc("submit_rsvp", {
      p_invitation_id: inv.id,
      p_name: name.trim().slice(0, 80),
      p_attendance: attendance,
      p_companions: Math.max(0, Math.min(20, Number(companions) || 0)),
      p_message: (message || "").slice(0, 500),
    })
    if (error) {
      console.error("submit_rsvp", error.message)
      return {
        full: /limit_reached/.test(error.message),
        dup: /already_registered/.test(error.message),
      }
    }
    setMark(data as string)
    return { id: data as string }
  } catch (e) {
    console.error(e)
    return {}
  }
}

const GOLD = "#D4AF37"

// تخصيص بطاقة الباركود: textStyles["qr-checkin"] — color = لون الإطار، bgColor = لون خلفية البطاقة،
// text = JSON لكل سطر {t: النص, color, font, fontUrl, size}. (القيمة القديمة نص عادي تنقرا كنص فقط)
export type QrField = "head" | "title" | "sub" | "name" | "foot" | "save" | "share"
export const QR_FIELDS: { k: QrField; label: string; ph: string; size: [number, number, number]; color: string; hasText: boolean; bg?: string }[] = [
  { k: "head", label: "العبارة فوق البطاقة", ph: "بطاقة دخولك — احتفظ بها وأبرزها عند الاستقبال", size: [10, 28, 14], color: "", hasText: true },
  { k: "title", label: "عنوان البطاقة (أعلاها)", ph: "اسم العروسين (تلقائي)", size: [16, 80, 40], color: "#2C1810", hasText: true },
  { k: "sub", label: "السطر تحت العنوان", ph: "بطاقة دخول", size: [12, 60, 28], color: "#8a7561", hasText: true },
  { k: "name", label: "اسم الضيف", ph: "", size: [16, 80, 44], color: "#2C1810", hasText: false },
  { k: "foot", label: "السطر أسفل البطاقة", ph: "يرجى إبراز الباركود عند الاستقبال", size: [12, 50, 24], color: "#8a7561", hasText: true },
  { k: "save", label: "زر «حفظ الصورة»", ph: "حفظ الصورة", size: [10, 28, 14], color: "#ffffff", hasText: true, bg: "frame" },
  { k: "share", label: "زر «مشاركة الباركود»", ph: "مشاركة الباركود", size: [10, 28, 14], color: "frame", hasText: true, bg: "#ffffff" },
]
export function qrCardConfig(inv: Pick<Invitation, "textStyles">) {
  const st: any = inv.textStyles?.["qr-checkin"] || {}
  let t: any = {}
  try { t = st.text ? JSON.parse(st.text) : {} } catch {}
  const hex = (v: any) => (/^#[0-9a-f]{6}$/i.test(v || "") ? (v as string) : "")
  const color = hex(st.color) || GOLD
  const f = {} as Record<QrField, { text: string; color: string; font: string; fontUrl: string; size: number; bg: string }>
  for (const d of QR_FIELDS) {
    const raw = t[d.k]
    const o = raw && typeof raw === "object" ? raw : { t: raw }
    const n = Number(o.size)
    f[d.k] = {
      text: typeof o.t === "string" ? o.t.trim() : "",
      color: hex(o.color) || (d.color === "frame" ? color : d.color) || color,
      bg: hex(o.bg) || (d.bg === "frame" ? color : d.bg || ""),
      font: typeof o.font === "string" ? o.font : "",
      fontUrl: typeof o.fontUrl === "string" ? o.fontUrl : "",
      size: n >= d.size[0] && n <= d.size[1] ? n : d.size[2],
    }
  }
  return { color, bg: hex(st.bgColor) || "#fffdf8", f }
}
const qrFont = (font: string, size: number, bold: boolean) =>
  `${bold ? "bold " : ""}${size}px ${font && font !== "inherit" ? (font.includes(",") ? font : `"${font}"`) + ", " : ""}Tahoma, sans-serif`

export function RsvpQrCard({
  inv,
  qrId,
  name,
}: {
  inv: Invitation
  qrId: string
  name: string
}) {
  const [img, setImg] = useState("")
  const [showFull, setShowFull] = useState(false)
  const url = `${siteBase()}/?scan=${qrId}`
  const { editable, styles, selectedId, setSelectedId } = useEditMode()
  useEffect(() => {
    const c = qrCardConfig({ textStyles: { "qr-checkin": ((editable ? styles["qr-checkin"] : null) || inv.textStyles?.["qr-checkin"] || {}) as any } })
    for (const h of [c.f.head, c.f.save, c.f.share]) if (h.font && h.fontUrl) injectFontFace(h.font, h.fontUrl)
  }, [editable, styles, inv])
  const cfg = qrCardConfig({ textStyles: editable ? { ...(inv.textStyles || {}), "qr-checkin": styles["qr-checkin"] || inv.textStyles?.["qr-checkin"] } : inv.textStyles })
  const title = cfg.f.title.text || [inv.groom, inv.bride].filter(Boolean).join(" & ") || inv.title || ""
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let dead = false
    ;(async () => {
      const qr = await QRCode.toDataURL(url, { margin: 1, width: 560, errorCorrectionLevel: "M" })
      const image = new Image()
      image.src = qr
      await image.decode()
      const F = cfg.f
      await Promise.all(
        (["title", "sub", "name", "foot"] as const).map(async (k) => {
          const x = F[k]
          if (!x.font || x.font === "inherit") return
          if (x.fontUrl) injectFontFace(x.font, x.fontUrl)
          try {
            await Promise.race([document.fonts.load(qrFont(x.font, x.size, true), name + title), new Promise((r) => setTimeout(r, 2500))])
          } catch {}
        }),
      )
      const c = document.createElement("canvas")
      c.width = 720
      c.height = 980
      const g = c.getContext("2d")!
      g.fillStyle = cfg.bg
      g.fillRect(0, 0, 720, 980)
      g.strokeStyle = cfg.color
      g.lineWidth = 6
      g.strokeRect(20, 20, 680, 940)
      g.textAlign = "center"
      g.fillStyle = F.title.color
      g.font = qrFont(F.title.font, F.title.size, true)
      g.fillText(title, 360, 100, 620)
      g.font = qrFont(F.sub.font, F.sub.size, false)
      g.fillStyle = F.sub.color
      g.fillText(F.sub.text || "بطاقة دخول", 360, 150, 620)
      g.drawImage(image, 80, 190, 560, 560)
      g.fillStyle = F.name.color
      g.font = qrFont(F.name.font, F.name.size, true)
      g.fillText(name, 360, 840, 620)
      g.font = qrFont(F.foot.font, F.foot.size, false)
      g.fillStyle = F.foot.color
      g.fillText(F.foot.text || "يرجى إبراز الباركود عند الاستقبال", 360, 910, 620)
      if (!dead) setImg(c.toDataURL("image/png"))
    })().catch(() => {})
    return () => {
      dead = true
    }
  }, [url, name, title, JSON.stringify(cfg)])

  // الآيفون ما يحفظ بزر التنزيل العادي: نستخدم قائمة المشاركة (فيها «حفظ الصورة») ولو ما توفرت نفتح الصورة كبيرة لتحفظينها بالضغط المطوّل
  const saveCard = async (shareOnly = false) => {
    try {
      const blob = await (await fetch(img)).blob()
      const file = new File([blob], `دعوة-${name}.png`, { type: "image/png" })
      const nav: any = navigator
      if (nav.canShare && nav.canShare({ files: [file] })) {
        try {
          await nav.share({ files: [file], title: "بطاقة الدخول", text: shareOnly ? `بطاقة الدخول — ${name}` : undefined })
        } catch (err: any) {
          if (err?.name !== "AbortError") setShowFull(true)
        }
        return
      }
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
      if (ios) { setShowFull(true); return }
      const a = document.createElement("a")
      a.href = URL.createObjectURL(blob)
      a.download = `دعوة-${name}.png`
      document.body.appendChild(a)
      a.click()
      setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href) }, 4000)
    } catch {
      setShowFull(true)
    }
  }
  const sel = editable && selectedId === "bg-qr-card"
  return (
    <div
      className="mt-4 flex flex-col items-center gap-3"
      dir="rtl"
      data-editable-id={editable ? "bg-qr-card" : undefined}
      style={editable ? { outline: sel ? "2px dashed #B8862F" : "2px dashed transparent", outlineOffset: 4, cursor: "pointer" } : undefined}
      onClick={editable ? (e) => { e.preventDefault(); e.stopPropagation(); setSelectedId("bg-qr-card") } : undefined}
    >
      <p
        className="font-bold"
        style={{ color: cfg.f.head.color, fontSize: cfg.f.head.size, fontFamily: cfg.f.head.font || undefined }}
      >
        {cfg.f.head.text || "بطاقة دخولك — احتفظ بها وأبرزها عند الاستقبال"}
      </p>
      {img && (
        <img src={img} alt="باركود الدخول" className="w-56 rounded-xl shadow" />
      )}
      {img && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            className="px-5 py-2 rounded-full font-bold"
            style={{ backgroundColor: cfg.f.save.bg, color: cfg.f.save.color, fontSize: cfg.f.save.size, fontFamily: cfg.f.save.font || undefined }}
            onClick={(e) => {
              if (editable) { e.stopPropagation(); return }
              saveCard()
            }}
          >
            {cfg.f.save.text || "حفظ الصورة"}
          </button>
          <button
            type="button"
            className="px-5 py-2 rounded-full font-bold"
            style={{ color: cfg.f.share.color, border: `2px solid ${cfg.color}`, backgroundColor: cfg.f.share.bg, fontSize: cfg.f.share.size, fontFamily: cfg.f.share.font || undefined }}
            onClick={(e) => {
              if (editable) { e.stopPropagation(); return }
              saveCard(true)
            }}
          >
            {cfg.f.share.text || "مشاركة الباركود"}
          </button>
        </div>
      )}
      {showFull && img && (
        <div
          className="fixed inset-0 z-[300] flex flex-col items-center justify-center gap-4 p-5"
          style={{ background: "rgba(0,0,0,.88)" }}
          onClick={() => setShowFull(false)}
        >
          <p className="text-white text-center text-sm font-bold leading-7">
            اضغطي مطولاً على الصورة ثم اختاري «حفظ في الصور»
          </p>
          <img src={img} alt="باركود الدخول" style={{ maxHeight: "72vh", maxWidth: "92vw", WebkitTouchCallout: "default" }} className="rounded-xl" />
          <span className="text-white/80 text-xs underline">إغلاق</span>
        </div>
      )}
      <canvas ref={canvasRef} className="hidden" />
    </div>
  )
}

/* ---------- صفحة عرض الضيف (?scan=) ---------- */
type Guest = {
  name: string
  companions: number
  attendance: string
  title?: string
  groom?: string
  bride?: string
  disabled?: boolean
}

const shell = (children: React.ReactNode, color = "#fefcf8") => (
  <div
    className="min-h-screen flex items-center justify-center p-5"
    style={{ backgroundColor: color }}
    dir="rtl"
  >
    <div className="w-full max-w-sm bg-white rounded-2xl shadow-lg p-6 text-center">
      {children}
    </div>
  </div>
)

export function ScanPage({ id }: { id: string }) {
  const [guest, setGuest] = useState<Guest | null | undefined>(undefined)
  const [admin, setAdmin] = useState(false)
  const [msg, setMsg] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.rpc("get_rsvp", { p_id: id }).then(({ data }) => {
      const row = Array.isArray(data) ? data[0] : data
      setGuest(row || null)
    })
    getCurrentSession().then((s) => setAdmin(!!s)).catch(() => {})
  }, [id])

  const act = async (undo: boolean) => {
    setBusy(true)
    const { data, error } = await supabase.rpc("admin_checkin", { p_id: id, p_undo: undo })
    setBusy(false)
    if (error) return setMsg("تعذّر التنفيذ")
    const st = (data as any)?.status
    setMsg(
      st === "checked_in"
        ? "✅ تم تسجيل الوصول"
        : st === "already"
          ? "⚠️ هذا الباركود مستخدم من قبل"
          : st === "undone"
            ? "تم التراجع عن الوصول"
            : st === "disabled"
              ? "⛔ هذا الباركود معطّل"
              : "غير موجود",
    )
  }

  if (guest === undefined) return shell(<p className="text-[#8a7561]">...جارٍ التحقق</p>)
  if (guest === null)
    return shell(<p className="font-bold text-red-600">❌ باركود غير صالح</p>, "#fff5f5")

  const title = [guest.groom, guest.bride].filter(Boolean).join(" & ") || guest.title
  if (guest.disabled)
    return shell(
      <>
        <p className="text-sm text-[#8a7561]">{title}</p>
        <h1 className="text-xl font-bold my-3 text-[#2C1810]">{guest.name}</h1>
        <p className="font-bold text-red-600">⛔ هذا الباركود معطّل</p>
      </>,
      "#fff5f5",
    )
  return shell(
    <>
      <p className="text-sm text-[#8a7561]">{title}</p>
      <h1 className="text-2xl font-bold my-3 text-[#2C1810]">{guest.name}</h1>
      <p className="text-sm text-[#8a7561]">
        {guest.attendance === "نعم" ? "ضيف مسجّل" : guest.attendance}
        {guest.companions > 0 ? ` — مع ${guest.companions} مرافق` : ""}
      </p>
      {admin && (
        <div className="mt-5 flex flex-col gap-2">
          <button
            disabled={busy}
            onClick={() => act(false)}
            className="py-3 rounded-xl font-bold text-white bg-green-600"
          >
            وصل
          </button>
          <button
            disabled={busy}
            onClick={() => act(true)}
            className="py-2 rounded-xl text-sm border border-[#D4AF37] text-[#8a7561]"
          >
            تراجع عن الوصول
          </button>
        </div>
      )}
      {msg && <p className="mt-4 font-bold">{msg}</p>}
    </>,
  )
}

/* ---------- صفحة الاستقبال (?door=) ---------- */
type Row = {
  id: string
  name: string
  companions: number
  attendance: string
  checked_in_at: string | null
  disabled?: boolean
}

const fmt = (t: string | null) =>
  t ? new Date(t).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" }) : ""

export function DoorPage({ doorKey }: { doorKey: string }) {
  const [list, setList] = useState<{ status: string; invitation?: any; guests?: Row[] } | null>(null)
  const [scanning, setScanning] = useState(false)
  const [result, setResult] = useState<any>(null)
  const [camErr, setCamErr] = useState("")
  const videoRef = useRef<HTMLVideoElement>(null)
  const lastRef = useRef("")

  const reload = async () => {
    const { data, error } = await supabase.rpc("door_list", { p_key: doorKey })
    setList(error || !data ? { status: "invalid_key" } : (data as any))
  }
  useEffect(() => {
    reload()
  }, [doorKey])

  const lookup = async (id: string) => {
    const { data } = await supabase.rpc("door_lookup", { p_key: doorKey, p_id: id })
    setResult({ ...(data as any), id })
  }

  const checkin = async () => {
    const { data } = await supabase.rpc("door_checkin", { p_key: doorKey, p_id: result.id })
    await lookup(result.id)
    if ((data as any)?.status === "already") setResult((r: any) => ({ ...r, status: "already" }))
    reload()
  }

  useEffect(() => {
    if (!scanning) return
    let stop = false
    let stream: MediaStream | null = null
    ;(async () => {
      try {
        const jsQR = (await import("jsqr")).default
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        })
        const v = videoRef.current!
        v.srcObject = stream
        await v.play()
        const c = document.createElement("canvas")
        const g = c.getContext("2d", { willReadFrequently: true })!
        const tick = () => {
          if (stop) return
          if (v.videoWidth) {
            c.width = v.videoWidth
            c.height = v.videoHeight
            g.drawImage(v, 0, 0)
            const code = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)
            const m = code?.data.match(/scan=([0-9a-f-]{36})/i)
            if (m && m[1] !== lastRef.current) {
              lastRef.current = m[1]
              setScanning(false)
              lookup(m[1])
              return
            }
          }
          requestAnimationFrame(tick)
        }
        tick()
      } catch {
        setCamErr("تعذّر فتح الكاميرا — اسمح للمتصفح باستخدامها")
        setScanning(false)
      }
    })()
    return () => {
      stop = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [scanning])

  if (!list) return shell(<p className="text-[#8a7561]">...جارٍ التحميل</p>)
  if (list.status !== "ok")
    return shell(
      <p className="font-bold text-red-600">
        {list.status === "invalid_key" ? "الرابط غير صالح أو منتهي" : "خطأ"}
      </p>,
      "#fff5f5",
    )

  const guests = list.guests || []
  const arrived = guests.filter((g) => g.checked_in_at)
  const title = [list.invitation?.groom, list.invitation?.bride].filter(Boolean).join(" & ") || list.invitation?.title

  if (result) {
    const ok = result.status === "ok"
    const used = result.status === "already"
    const off = result.status === "disabled"
    const bg = ok ? "#f0fdf4" : "#fff5f5"
    return shell(
      <>
        {ok || used || off ? (
          <>
            <h1 className="text-2xl font-bold text-[#2C1810]">{result.name}</h1>
            <p className="text-sm text-[#8a7561] mt-1">
              {result.companions > 0 ? `مع ${result.companions} مرافق` : "بدون مرافقين"}
            </p>
          </>
        ) : (
          <p className="font-bold text-red-600">
            {result.status === "wrong_invitation" ? "❌ هذا الباركود لدعوة ثانية" : "❌ باركود غير صالح"}
          </p>
        )}
        {off && <p className="mt-3 font-bold text-red-600">⛔ هذا الباركود معطّل</p>}
        {used && (
          <p className="mt-3 font-bold text-red-600">
            ⛔ مستخدم من قبل {result.checked_in_at ? `(${fmt(result.checked_in_at)})` : ""}
          </p>
        )}
        {ok && (
          <button onClick={checkin} className="mt-5 w-full py-4 rounded-xl font-bold text-white bg-green-600 text-lg">
            وصل
          </button>
        )}
        <button
          onClick={() => {
            setResult(null)
            lastRef.current = ""
            setScanning(true)
          }}
          className="mt-3 w-full py-3 rounded-xl border border-[#D4AF37] text-[#8a7561]"
        >
          مسح التالي
        </button>
      </>,
      bg,
    )
  }

  return shell(
    <>
      <p className="text-sm text-[#8a7561]">الاستقبال</p>
      <h1 className="text-xl font-bold text-[#2C1810] mb-3">{title}</h1>
      <p className="text-sm mb-3">
        وصل <b>{arrived.length}</b> من <b>{guests.length}</b>
      </p>
      {scanning ? (
        <video ref={videoRef} playsInline muted className="w-full rounded-xl bg-black" />
      ) : (
        <button
          onClick={() => {
            setCamErr("")
            lastRef.current = ""
            setScanning(true)
          }}
          className="w-full py-3 rounded-xl font-bold text-white"
          style={{ backgroundColor: GOLD }}
        >
          📷 فتح الكاميرا للمسح
        </button>
      )}
      {camErr && <p className="text-red-600 text-sm mt-2">{camErr}</p>}
      <ul className="mt-4 text-right divide-y max-h-72 overflow-auto">
        {guests.map((g) => (
          <li key={g.id}>
            <button className="w-full flex justify-between py-2 text-sm" onClick={() => lookup(g.id)}>
              <span>{g.name}</span>
              <span className={g.checked_in_at ? "text-green-600" : "text-[#8a7561]"}>
                {g.disabled ? "معطّل" : g.checked_in_at ? `✓ ${fmt(g.checked_in_at)}` : "—"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>,
  )
}

/* ---------- أدوات لوحة التحكم ---------- */
function randomKey() {
  const b = new Uint8Array(24)
  crypto.getRandomValues(b)
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
}

// ينشئ/يجدد مفتاح الاستقبال (ينتهي بعد يوم من تاريخ الحدث، أو 30 يوم) ويرجع الرابط
export async function createDoorLink(inv: Invitation): Promise<string> {
  const ev = new Date(inv.eventDateTime || inv.date || "")
  const base =
    !isNaN(ev.getTime()) && ev.getTime() > Date.now()
      ? ev.getTime() + 36 * 3600 * 1000
      : Date.now() + 30 * 24 * 3600 * 1000
  const key = randomKey()
  const { error } = await supabase.from("door_keys").upsert({
    invitation_id: inv.id,
    key,
    expires_at: new Date(base).toISOString(),
  })
  if (error) throw new Error(error.message)
  return `${siteBase()}/?door=${key}`
}

// يرجّع رابط الاستقبال الحالي لو موجود وغير منتهي (بدون ما يوقف القديم)، وإلا ينشئ واحد جديد
export async function getOrCreateDoorLink(inv: Invitation): Promise<string> {
  const { data } = await supabase
    .from("door_keys")
    .select("key,expires_at")
    .eq("invitation_id", inv.id)
    .maybeSingle()
  const row: any = data
  if (row?.key && (!row.expires_at || new Date(row.expires_at).getTime() > Date.now())) return `${siteBase()}/?door=${row.key}`
  return createDoorLink(inv)
}

export async function revokeDoorLink(inv: Invitation) {
  await supabase.from("door_keys").delete().eq("invitation_id", inv.id)
}

export function AttendancePanel({ inv, onClose }: { inv: Invitation; onClose: () => void }) {
  const [rows, setRows] = useState<(Row & { message?: string; disabled_at?: string | null })[] | null>(null)
  const load = async () => {
    const { data } = await supabase
      .from("rsvps")
      .select("id,name,companions,attendance,checked_in_at,message,disabled_at")
      .eq("invitation_id", inv.id)
      .order("created_at", { ascending: false })
    setRows((data as any) || [])
  }
  useEffect(() => {
    load()
  }, [inv.id])
  const act = async (id: string, undo: boolean) => {
    await supabase.rpc("admin_checkin", { p_id: id, p_undo: undo })
    load()
  }
  const toggleOff = async (id: string, off: boolean) => {
    await supabase.rpc("admin_set_disabled", { p_id: id, p_disabled: off })
    load()
  }
  const remove = async (r: any) => {
    if (!window.confirm(`حذف باركود «${r.name}» نهائياً؟ بيتفرغ مكانه ويقدر الزبون يسجّل من جديد.`)) return
    const { error } = await supabase.rpc("admin_delete_rsvp", { p_id: r.id })
    if (error) window.alert("تعذّر الحذف: " + error.message)
    load()
  }
  const arrived = rows?.filter((r) => r.checked_in_at).length ?? 0
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" dir="rtl">
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col">
        <div className="p-4 border-b flex justify-between items-center">
          <b>
            الحضور — وصل {arrived} من {rows?.length ?? 0}
            {inv.textStyles?.["qr-checkin"]?.max !== undefined &&
              ` · الباركودات: ${rows?.filter((r: any) => !r.disabled_at).length ?? 0} من ${inv.textStyles["qr-checkin"].max}`}
          </b>
          <button onClick={onClose}>✕</button>
        </div>
        <ul className="overflow-auto divide-y">
          {rows?.map((r) => (
            <li key={r.id} className="p-3 flex justify-between items-center gap-2 text-sm">
              <span>
                {r.name}
                {r.companions > 0 ? ` (+${r.companions})` : ""}
                {r.disabled_at && <span className="text-red-600"> ⛔ معطّل</span>}
                {r.checked_in_at && <span className="text-green-600"> ✓ {fmt(r.checked_in_at)}</span>}
              </span>
              <span className="flex gap-1">
                {!r.disabled_at && (
                  <button
                    className="px-3 py-1 rounded-full border text-xs"
                    onClick={() => act(r.id, !!r.checked_in_at)}
                  >
                    {r.checked_in_at ? "تراجع" : "وصل"}
                  </button>
                )}
                <button
                  className={`px-3 py-1 rounded-full border text-xs ${r.disabled_at ? "text-green-700" : "text-red-600"}`}
                  onClick={() => toggleOff(r.id, !r.disabled_at)}
                >
                  {r.disabled_at ? "تفعيل" : "تعطيل"}
                </button>
                <button
                  className="px-3 py-1 rounded-full border border-red-300 bg-red-50 text-xs text-red-700"
                  onClick={() => remove(r)}
                >
                  🗑 حذف الباركود
                </button>
              </span>
            </li>
          ))}
          {rows?.length === 0 && <li className="p-4 text-center text-[#8a7561]">ما أكو تسجيلات بعد</li>}
        </ul>
      </div>
    </div>
  )
}


/* ---------- رابط العميل: جدول المسجّلين (عرض فقط) ---------- */
// نفس الرابط يبقى ثابت لكل دعوة (ما يتغير كل مرة)، وإيقافه يوقف الدخول نهائياً.
export async function createGuestViewLink(inv: Invitation): Promise<string> {
  const { data: existing } = await supabase
    .from("guest_view_keys")
    .select("key")
    .eq("invitation_id", inv.id)
    .maybeSingle()
  let key = (existing as any)?.key as string | undefined
  if (!key) {
    key = randomKey()
    const { error } = await supabase.from("guest_view_keys").insert({ invitation_id: inv.id, key })
    if (error) throw new Error(error.message)
  }
  return `${siteBase()}/?guests=${key}`
}

export async function revokeGuestViewLink(inv: Invitation) {
  await supabase.from("guest_view_keys").delete().eq("invitation_id", inv.id)
}

type ViewRow = {
  id?: string
  disabled?: boolean
  name: string
  companions: number
  attendance: string
  message: string | null
  checked_in_at: string | null
  created_at: string
}

export function GuestListPage({ viewKey }: { viewKey: string }) {
  const [data, setData] = useState<{ status: string; invitation?: any; guests?: ViewRow[] } | null>(null)
  const [q, setQ] = useState("")
  const [usedOnly, setUsedOnly] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  // العميل يعطّل/يفعّل باركود ضيف فقط (ما يقدر يحذفه)
  const toggleBarcode = async (g: ViewRow) => {
    if (!g.id || busyId) return
    const off = !g.disabled
    if (off && !window.confirm(`تعطيل باركود «${g.name}»؟ ما راح يقدر يدخل فيه، وتقدرين ترجعين تفعّلينه.`)) return
    setBusyId(g.id)
    const { data: r, error } = await supabase.rpc("guest_set_disabled", { p_key: viewKey, p_id: g.id, p_disabled: off })
    setBusyId(null)
    if (error || !r || (r as any).status === "invalid_key" || (r as any).status === "not_found") {
      alert("تعذّر التنفيذ، حدّثي الصفحة وجرّبي مرة ثانية")
      return
    }
    setData((d) => (d && d.guests ? { ...d, guests: d.guests.map((x) => (x.id === g.id ? { ...x, disabled: off } : x)) } : d))
  }
  // تعديل عدد المرافقين (0–20) من جدول العميل
  const setCompanions = async (g: ViewRow, n: number) => {
    if (!g.id || busyId || n < 0 || n > 20) return
    const prev = g.companions
    setBusyId(g.id)
    setData((d) => (d && d.guests ? { ...d, guests: d.guests.map((x) => (x.id === g.id ? { ...x, companions: n } : x)) } : d))
    const { data: r, error } = await supabase.rpc("guest_set_companions", { p_key: viewKey, p_id: g.id, p_n: n })
    setBusyId(null)
    if (error || !r || (r as any).status !== "ok") {
      setData((d) => (d && d.guests ? { ...d, guests: d.guests.map((x) => (x.id === g.id ? { ...x, companions: prev } : x)) } : d))
      alert("تعذّر تعديل عدد المرافقين، حدّثي الصفحة وجرّبي مرة ثانية")
    }
  }
  useEffect(() => {
    const load = () =>
      supabase.rpc("guest_list_view", { p_key: viewKey }).then(({ data, error }) => {
        setData(error || !data ? { status: "invalid_key" } : (data as any))
      })
    load()
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [viewKey])

  const shell = (children: React.ReactNode) => (
    <div dir="rtl" className="min-h-screen bg-[#faf5ee] text-[#2C1810] p-4" style={{ fontFamily: "Tajawal, sans-serif" }}>
      <div className="max-w-xl mx-auto">{children}</div>
    </div>
  )
  if (!data) return shell(<div className="text-center text-[#8a7561] py-20">جاري التحميل…</div>)
  if (data.status !== "ok")
    return shell(<div className="text-center text-[#8a7561] py-20">هذا الرابط غير صالح أو تم إيقافه.</div>)

  const guests = data.guests || []
  const yes = (g: ViewRow) => g.attendance === "نعم"
  const confirmed = guests.filter(yes).length
  const declined = guests.length - confirmed
  const usedCount = guests.filter((g) => g.checked_in_at).length
  const shown = guests
    .filter((g) => !usedOnly || g.checked_in_at)
    .filter((g) => !q.trim() || g.name.includes(q.trim()) || (g.message || "").includes(q.trim()))
  const inv = data.invitation || {}
  const when = (t: string) =>
    new Date(t).toLocaleString("ar", { hour: "numeric", minute: "2-digit", day: "numeric", month: "short" })

  const stat = (n: number, label: string, color: string) => (
    <div className="flex-1 bg-white rounded-3xl py-5 text-center shadow-[0_2px_10px_rgba(120,80,40,.07)]">
      <div className="text-3xl font-bold mb-1" style={{ color }}>{n}</div>
      <div className="text-sm font-bold text-[#4a3a30]">{label}</div>
    </div>
  )

  return shell(
    <>
      <div className="rounded-[28px] px-6 py-8 text-center text-white mb-4" style={{ background: "#c99a78" }}>
        <h1 className="text-3xl font-bold mb-3">{inv.title || [inv.groom, inv.bride].filter(Boolean).join(" و ") || "قائمة الحضور"}</h1>
        <p className="text-sm opacity-90 flex items-center justify-center gap-2">
          <span className="inline-block w-2 h-2 rounded-full bg-[#9ad39a]" />
          تقرير التأكيد الموحد — يتحدث تلقائياً
        </p>
      </div>

      <div className="flex gap-3 mb-4">
        {stat(confirmed, "أكّدوا الحضور", "#2e7d32")}
        {stat(declined, "اعتذروا", "#d0342c")}
        {stat(guests.length, "إجمالي الردود", "#b98b62")}
      </div>

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="🔍 ابحثي بالاسم"
        className="w-full rounded-2xl bg-white px-4 py-3 mb-3 text-sm outline-none shadow-[0_2px_10px_rgba(120,80,40,.07)]"
      />

      <div className="flex gap-2 mb-3">
        {[
          { on: !usedOnly, label: `الكل (${guests.length})`, fn: () => setUsedOnly(false) },
          { on: usedOnly, label: `تم استخدام الباركود (${usedCount})`, fn: () => setUsedOnly(true) },
        ].map((b) => (
          <button
            key={b.label}
            onClick={b.fn}
            className={`rounded-full px-4 py-2 text-sm font-bold transition ${
              b.on ? "bg-[#2C1810] text-white" : "bg-white text-[#4a3a30] shadow-[0_2px_10px_rgba(120,80,40,.07)]"
            }`}
          >
            {b.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-3xl shadow-[0_2px_10px_rgba(120,80,40,.07)] px-5">
        {shown.map((g, i) => (
          <div key={i} className={`py-5 ${i > 0 ? "border-t border-[#f1e8dc]" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-lg font-bold">
                  {g.name}
                  {g.companions > 0 && <span className="text-sm font-normal text-[#8a7561]"> (+{g.companions})</span>}
                </div>
                {yes(g) && g.id && (
                  <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#faf5ee] px-2 py-1 text-xs text-[#4a3a30]">
                    <span className="font-bold">المرافقين</span>
                    <button type="button" aria-label="نقص" disabled={busyId === g.id || g.companions <= 0} onClick={() => setCompanions(g, g.companions - 1)} className="w-7 h-7 rounded-full bg-white shadow text-base font-bold disabled:opacity-40">−</button>
                    <span className="w-5 text-center text-sm font-bold">{g.companions}</span>
                    <button type="button" aria-label="زيادة" disabled={busyId === g.id || g.companions >= 20} onClick={() => setCompanions(g, g.companions + 1)} className="w-7 h-7 rounded-full bg-white shadow text-base font-bold disabled:opacity-40">+</button>
                  </div>
                )}
              </div>
              <div className="shrink-0 flex flex-col items-end gap-1.5">
                <span
                  className={`rounded-full px-4 py-1.5 text-sm font-bold ${
                    yes(g) ? "bg-[#d9f7e8] text-[#136b45]" : "bg-[#fde2df] text-[#b42318]"
                  }`}
                >
                  {yes(g) ? "ستحضر" : "اعتذر"}
                </span>
                {g.checked_in_at && (
                  <span className="rounded-full px-3 py-1 text-xs font-bold bg-[#e6eefc] text-[#1d4ed8]">
                    📲 تم استخدام الباركود
                  </span>
                )}
                {g.disabled && (
                  <span className="rounded-full px-3 py-1 text-xs font-bold bg-[#fde2df] text-[#b42318]">⛔ الباركود معطّل</span>
                )}
              </div>
            </div>
            <div className="text-xs text-[#9a8a78] mt-1.5 flex items-center gap-2">
              <span>{when(g.created_at)}</span>
              {g.checked_in_at && <span className="text-[#1d4ed8] font-bold">دخل {when(g.checked_in_at)}</span>}
            </div>
            {g.message && <p className="text-[15px] text-[#4a3a30] mt-2 leading-7">{g.message}</p>}
            {yes(g) && g.id && (
              <button
                type="button"
                disabled={busyId === g.id}
                onClick={() => toggleBarcode(g)}
                className={`mt-3 rounded-full px-4 py-1.5 text-xs font-bold border disabled:opacity-50 ${
                  g.disabled ? "border-[#136b45] text-[#136b45]" : "border-[#b42318] text-[#b42318]"
                }`}
              >
                {busyId === g.id ? "…" : g.disabled ? "تفعيل الباركود" : "تعطيل الباركود"}
              </button>
            )}
          </div>
        ))}
        {shown.length === 0 && <div className="py-10 text-center text-[#8a7561]">لا توجد نتائج</div>}
      </div>
      <p className="text-[11px] text-[#b0a089] text-center mt-4">تقدرين تعطّلين أو تفعّلين باركود أي ضيف، وما يقدر أحد يحذفه من هنا</p>
    </>,
  )
}
