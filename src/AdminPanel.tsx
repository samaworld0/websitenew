import { PETAL_STAGES, petalsConfig } from "./PetalsOverlay"
import { ColorInput } from "./ColorInput"
import { isVideoFile, decodeVideoAudio, encodeMp3, fmtTime } from "./videoToAudio"
import { OPEN_STYLE_OPTIONS, nativeOpenStyle, effectiveOpenStyle } from "./openStyle"
import { useEffect, useRef, useState } from "react"
import { Invitation, SiteSettings, CustomFont } from "./types"
import {
  saveInvitation,
  saveInvitationMerged,
  deleteInvitation,
  signInWithPassword,
  signOut,
  getCurrentSession,
  saveSiteSettings,
  createSheetForInvitation,
  syncRsvpsToSheet,
  testSheetScript,
  uploadMedia,
} from "./backend"
import DesignPanel from "./DesignPanel"
import MediaCleanup from "./MediaCleanup"
import AccountsPanel from "./AccountsPanel"
import VideoCompressor from "./VideoCompressor"
import ImageConverter from "./ImageConverter"
import CustomElementsCleaner from "./CustomElementsCleaner"
import InvitationSizes from "./InvitationSizes"
import { useViewStat, useSizeStat, useAdminNote, fetchViews, fetchSizes, type ViewStat, type SizeStat } from "./views"
import { isQrEnabled, createDoorLink, getOrCreateDoorLink, revokeDoorLink, createGuestViewLink, revokeGuestViewLink, AttendancePanel } from "./rsvpQr"
import { RsvpFormsPanel } from "./RsvpFormPage"
import HomePageDesignPanel from "./HomePageDesignPanel"
import { DEFAULT_SCHEDULE } from "./InvitationView"

const categories = [
  { id: "wedding", label: "زفاف" },
  { id: "engagement", label: "خطوبة" },
  { id: "baby", label: "مولود" },
  { id: "graduation", label: "تخرج" },
  { id: "birthday", label: "عيد ميلاد" },
]

// رابط جدول تأكيدات الحضور بجوجل شيت الخاص بهذي الدعوة. نفضّل sheetUrl لو
// موجود، وإلا نبنيه من sheetId (بافتراض إنه معرّف الشيت القياسي بجوجل).
function resolveSheetLink(inv: Invitation): string | null {
  if (inv.sheetUrl) return inv.sheetUrl
  if (inv.sheetId) return `https://docs.google.com/spreadsheets/d/${inv.sheetId}/edit`
  return null
}

function emptyInvitation(nextId: number): Invitation {
  return {
    id: nextId,
    category: "wedding",
    title: "",
    subtitle: "",
    groom: "",
    bride: "",
    date: "",
    dateGreg: "",
    time: "",
    eventDateTime: "",
    venue: "",
    mapUrl: "",
    city: "",
    groomFamily: "",
    brideFamily: "",
    gradient: ["#1A0E10", "#2A161A", "#1A0E10"],
    accentColor: "#D4AF37",
    tag: "",
    price: "",
    verse: "",
    templateType: undefined,
    heroBg: "",
    doorBgVideo: "",
    introVideo: "",
    introPoster: "",
    musicUrl: "",
    doorStyle: "video",
    sheetId: "",
    sheetUrl: "",
    isPrivate: false,
    textStyles: { "rsvp-companions": { hidden: true } } as any,
    schedule: [
      { label: "استقبال الضيوف", time: "٧:٠٠ مساءً" },
      { label: "عقد القران", time: "٧:٣٠ مساءً" },
      { label: "العشاء", time: "٩:٠٠ مساءً" },
    ],
  }
}

function Field({
  label,
  children,
  hint,
  on,
  onToggle,
}: {
  label: string
  children: React.ReactNode
  hint?: string
  // خيار "يظهر بالدعوة": لو انشال الصح، الحقل ينحذف من الدعوة نهائياً (مع مساحته)
  on?: boolean
  onToggle?: (v: boolean) => void
}) {
  if (onToggle) {
    return (
      <div className="flex flex-col gap-1.5 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="font-bold text-[#2C1810]">{label}</span>
          <label
            className={`flex items-center gap-1.5 text-xs font-bold cursor-pointer select-none rounded-full px-2.5 py-1 border ${
              on ? "border-[#16a34a] text-[#16a34a] bg-[#16a34a]/10" : "border-red-300 text-red-600 bg-red-50"
            }`}
            title="لو شلتي الصح، هذا الحقل ما يدخل الدعوة نهائياً"
          >
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#16a34a]"
              checked={!!on}
              onChange={(e) => onToggle(e.target.checked)}
            />
            {on ? "يظهر بالدعوة" : "محذوف من الدعوة"}
          </label>
        </div>
        <div className={on ? "" : "opacity-50"}>{children}</div>
        {hint && <span className="text-xs text-[#8a7561]">{hint}</span>}
      </div>
    )
  }
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-bold text-[#2C1810]">{label}</span>
      {children}
      {hint && <span className="text-xs text-[#8a7561]">{hint}</span>}
    </label>
  )
}

const inputClass =
  "w-full rounded-lg border border-[#e5d9c3] bg-white px-3 py-2 text-sm text-[#2C1810] outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] transition"

// حقل لون بسيط: منتقي لون (color picker) + مربع نص جنبه يعرض قيمة الهيكس،
// نفس النمط المستخدم بتصميم كرت الدعوة (accentColor) — يُستخدم هنا لتخصيص
// ألوان الفوتر.
function ColorField({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div className="flex items-center gap-2">
      <ColorInput
        
        value={value || "#000000"}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-12 rounded border border-[#e5d9c3] shrink-0"
      />
      <input
        className={inputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        dir="ltr"
      />
    </div>
  )
}

// حقل رفع ملف وسائط (صورة/فيديو/صوت) لـ Supabase Storage. يعرض معاينة
// بسيطة للملف الحالي (لو موجود)، وزر رفع ملف جديد من جهاز المستخدم،
// بدل ما يحتاج يختار من قائمة ملفات جاهزة بس.
// يستخرج اسم ملف مقروء من رابط الرفع (يشيل المجلدات والـ timestamp
// اللي يضيفه uploadMedia، حتى ما نعرض رابط طويل مبعثر بالواجهة).
function getDisplayFilename(url: string): string {
  try {
    const last = decodeURIComponent(url.split("/").pop() || url)
    return last.replace(/^\d+-/, "")
  } catch {
    return url
  }
}

// شاشة طول الصوت المستخرج من الفيديو + القص قبل التحويل إلى MP3
function TrimDialog({ buf, onDone }: { buf: AudioBuffer; onDone: (r: { start: number; end: number } | null) => void }) {
  const dur = buf.duration
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(dur)
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0) // علامة التشغيل (الثانية الحالية)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const urlRef = useRef<string>("")
  const rafRef = useRef(0)
  const len = Math.max(0, end - start)
  const mb = (len * 16000) / (1024 * 1024) // 128kbps ≈ 16KB/s
  const stop = () => {
    cancelAnimationFrame(rafRef.current)
    audioRef.current?.pause()
    audioRef.current = null
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    urlRef.current = ""
    setPlaying(false)
  }
  useEffect(() => () => { stop() }, [])
  // نشغّل عبر عنصر <audio> (مو WebAudio) حتى يشتغل الصوت بالجوال حتى لو وضع الصامت مفعّل
  const playRange = (from: number, to: number) => {
    stop()
    const rate = buf.sampleRate
    const a = Math.floor(from * rate)
    const b = Math.min(buf.length, Math.ceil(to * rate))
    const n = Math.max(0, b - a)
    if (n < 1) return
    const ch = Math.min(2, buf.numberOfChannels)
    const data = new DataView(new ArrayBuffer(44 + n * ch * 2))
    const w = (o: number, t: string) => { for (let k = 0; k < t.length; k++) data.setUint8(o + k, t.charCodeAt(k)) }
    w(0, "RIFF"); data.setUint32(4, 36 + n * ch * 2, true); w(8, "WAVE"); w(12, "fmt ")
    data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true)
    data.setUint32(24, rate, true); data.setUint32(28, rate * ch * 2, true); data.setUint16(32, ch * 2, true)
    data.setUint16(34, 16, true); w(36, "data"); data.setUint32(40, n * ch * 2, true)
    const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c))
    let o = 44
    for (let k = 0; k < n; k++) for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, chans[c][a + k]))
      data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2
    }
    const url = URL.createObjectURL(new Blob([data], { type: "audio/wav" }))
    urlRef.current = url
    const el = new Audio(url)
    el.onended = () => { cancelAnimationFrame(rafRef.current); setPlaying(false) }
    audioRef.current = el
    setPlaying(true)
    setPos(from)
    const tick = () => {
      if (audioRef.current !== el) return
      setPos(from + el.currentTime)
      rafRef.current = requestAnimationFrame(tick)
    }
    el.play().then(() => { rafRef.current = requestAnimationFrame(tick) }).catch(() => setPlaying(false))
  }
  const trackRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<"start" | "end" | null>(null)
  const drag = (k: "start" | "end", clientX: number) => {
    const r = trackRef.current?.getBoundingClientRect()
    if (!r) return
    const t = Math.max(0, Math.min(dur, ((clientX - r.left) / r.width) * dur))
    const minGap = Math.min(1, dur)
    if (k === "start") setStart(Math.min(t, end - minGap))
    else setEnd(Math.max(t, start + minGap))
  }
  return (
    <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4" dir="rtl">
      <div className="bg-white rounded-2xl p-5 w-full max-w-md flex flex-col gap-3 shadow-xl">
        <div className="font-bold text-[#2C1810] text-base">✂️ طول الصوت وقصّه</div>
        <div className="text-[#6b5a45]">
          طول الصوت الأصلي: <b dir="ltr">{fmtTime(dur)}</b>
          {dur > 180 && <div className="text-[#b45309] mt-1">⚠️ طويل (أكثر من 3 دقايق). يفضّل تقصينه حتى تفتح الدعوة بسرعة.</div>}
        </div>
        <div className="flex justify-between text-[#2C1810]" dir="ltr">
          <span>من <b>{fmtTime(start)}</b></span>
          <span className="text-red-600">🔴 العلامة <b>{fmtTime(pos)}</b></span>
          <span>إلى <b>{fmtTime(end)}</b></span>
        </div>
        <div
          ref={trackRef}
          dir="ltr"
          className="relative h-10 select-none"
          style={{ touchAction: "none" }}
          onPointerDown={(e) => {
            if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.bar) return
            const r = trackRef.current!.getBoundingClientRect()
            const t = Math.max(0, Math.min(dur, ((e.clientX - r.left) / r.width) * dur))
            const was = playing
            stop()
            setPos(t)
            if (was) playRange(t, dur)
          }}
        >
          <div data-bar="1" className="absolute top-1/2 -translate-y-1/2 left-0 right-0 h-3 rounded-full bg-[#e5d9c3]" />
          <div
            data-bar="1"
            className="absolute top-1/2 -translate-y-1/2 h-3 rounded-full bg-[#B8862F]"
            style={{ left: `${(start / dur) * 100}%`, width: `${((end - start) / dur) * 100}%` }}
          />
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-red-500 pointer-events-none"
            style={{ left: `${(pos / dur) * 100}%`, zIndex: 1 }}
          >
            <div className="absolute -top-1 -left-[3px] w-2 h-2 rounded-full bg-red-500" />
          </div>
          {(["start", "end"] as const).map((k) => (
            <div
              key={k}
              onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); stop(); dragRef.current = k }}
              onPointerMove={(e) => { if (dragRef.current === k) drag(k, e.clientX) }}
              onPointerUp={() => { dragRef.current = null }}
              onPointerCancel={() => { dragRef.current = null }}
              className="absolute top-1/2 w-6 h-6 rounded-full bg-white border-[3px] border-[#B8862F] shadow cursor-grab"
              style={{ left: `${((k === "start" ? start : end) / dur) * 100}%`, transform: "translate(-50%,-50%)", zIndex: k === "start" && start > dur * 0.9 ? 3 : 2 }}
            />
          ))}
        </div>
        <div className="text-[#2C1810]">
          الطول بعد القص: <b dir="ltr">{fmtTime(len)}</b> — الحجم تقريباً <b dir="ltr">{mb.toFixed(1)} MB</b>
        </div>
        <div className="text-xs text-[#8a7561]">المس الخط لتحريك العلامة 🔴، واستمعي منها وقت ما تبين، وبعدها ثبّتي البداية أو النهاية عندها.</div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" onClick={() => (playing ? stop() : playRange(pos, dur))} className="px-3 py-2 rounded-lg border border-[#e5d9c3] bg-[#fdf8ee] font-bold">
            {playing ? "⏹ إيقاف" : "▶️ شغّلي من العلامة"}
          </button>
          <button type="button" onClick={() => playRange(start, end)} className="px-3 py-2 rounded-lg border border-[#e5d9c3]">
            🎧 المقطع المختار
          </button>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" onClick={() => setStart(Math.max(0, Math.min(pos, end - 1)))} className="px-3 py-2 rounded-lg border border-[#e5d9c3]">
            ⬅️ ابدأ من العلامة
          </button>
          <button type="button" onClick={() => setEnd(Math.min(dur, Math.max(pos, start + 1)))} className="px-3 py-2 rounded-lg border border-[#e5d9c3]">
            انتهِ عند العلامة ➡️
          </button>
          <button type="button" onClick={() => { stop(); setStart(0); setEnd(dur) }} className="px-3 py-2 rounded-lg border border-[#e5d9c3]">
            الكل
          </button>
        </div>
        <div className="flex gap-2 mt-1">
          <button type="button" disabled={len < 1} onClick={() => { stop(); onDone({ start, end }) }}
            className="flex-1 px-3 py-2.5 rounded-lg bg-[#B8862F] text-white font-bold disabled:opacity-50">
            تحويل ورفع
          </button>
          <button type="button" onClick={() => { stop(); onDone(null) }} className="px-4 py-2.5 rounded-lg border border-[#e5d9c3]">
            إلغاء
          </button>
        </div>
      </div>
    </div>
  )
}

function MediaUploadField({
  label,
  hint,
  accept,
  kind,
  value,
  folder,
  onChange,
  fallback,
  videoToAudio,
}: {
  label: string
  hint?: string
  videoToAudio?: boolean
  accept: string
  kind: "image" | "video" | "audio"
  value: string
  folder: string
  onChange: (url: string) => void
  fallback?: string
}) {
  const [uploading, setUploading] = useState(false)
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")
  const [bucketMissing, setBucketMissing] = useState(false)
  const [mode, setMode] = useState<"upload" | "link">("upload")
  const [linkDraft, setLinkDraft] = useState("")
  const [replacing, setReplacing] = useState(false)
  // الصوت السابق (قبل القص/الاستبدال) حتى نقدر نرجّعه
  const prevKey = `prev-media-${folder}-${label}`
  const [prevUrl, setPrevUrl] = useState<string>(() => { try { return localStorage.getItem(prevKey) || "" } catch { return "" } })
  const rememberPrev = (u: string) => {
    if (!u) return
    setPrevUrl(u)
    try { localStorage.setItem(prevKey, u) } catch { /* */ }
  }
  const [trim, setTrim] = useState<{ buf: AudioBuffer; resolve: (r: { start: number; end: number } | null) => void } | null>(null)
  const inputId = `upload-${folder}-${label}`.replace(/\s+/g, "-")

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    setError("")
    setBucketMissing(false)
    if (videoToAudio && isVideoFile(file)) {
      // فيديو بخانة الموسيقى: نحوله لصوت MP3 بالمتصفح ونرفع الصوت بس، الفيديو ما ينرفع
      try {
        const buf = await decodeVideoAudio(file, setStatus)
        // نوقف ونعرض شاشة الطول والقص قبل التحويل
        const range = await new Promise<{ start: number; end: number } | null>((resolve) =>
          setTrim({ buf, resolve }),
        )
        setTrim(null)
        if (!range) {
          setUploading(false)
          setStatus("")
          return
        }
        file = await encodeMp3(buf, file.name, range.start, range.end, setStatus)
      } catch (e: any) {
        setUploading(false)
        setError(e?.message || "تعذّر تحويل الفيديو إلى صوت")
        return
      }
    }
    const result = await uploadMedia(file, folder, setStatus)
    setUploading(false)
    if (!result.success || !result.url) {
      if (result.bucketMissing) {
        setBucketMissing(true)
      } else {
        setError(result.error || "تعذّر رفع الملف، حاول مرة ثانية")
      }
      return
    }
    setReplacing(false)
    if (videoToAudio && kind === "audio") rememberPrev(value)
    onChange(result.url)
  }

  // قص صوت مرفوع سابقاً (الموسيقى الحالية): ننزّله، نعرض الطول والقص، ونرفع النسخة المقصوصة
  const trimExisting = async () => {
    if (!value || uploading) return
    setUploading(true)
    setError("")
    try {
      setStatus("جاري تحميل الصوت...")
      const r = await fetch(value)
      if (!r.ok) throw new Error("ما قدرت أحمّل الصوت الحالي")
      const blob = await r.blob()
      const name = decodeURIComponent(getDisplayFilename(value) || "music.mp3")
      const buf = await decodeVideoAudio(new File([blob], name, { type: blob.type }), setStatus)
      const range = await new Promise<{ start: number; end: number } | null>((resolve) => setTrim({ buf, resolve }))
      setTrim(null)
      if (!range) { setUploading(false); setStatus(""); return }
      const f = await encodeMp3(buf, name, range.start, range.end, setStatus)
      const result = await uploadMedia(f, folder, setStatus)
      setUploading(false)
      if (!result.success || !result.url) { setError(result.error || "تعذّر رفع الملف، حاول مرة ثانية"); return }
      rememberPrev(value)
      onChange(result.url)
    } catch (e: any) {
      setTrim(null)
      setUploading(false)
      setError(e?.message || "تعذّر قص الصوت")
    }
  }

  const handleUseLink = () => {
    const url = linkDraft.trim()
    if (!url) return
    setReplacing(false)
    onChange(url)
    setLinkDraft("")
  }

  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <span className="font-bold text-[#2C1810]">{label}</span>
      {trim && <TrimDialog buf={trim.buf} onDone={trim.resolve} />}

      {value ? (
        <div className="flex items-center gap-2.5 bg-[#fdf8ee] border border-[#e5d9c3] rounded-lg px-2.5 py-2">
          {kind === "image" && (
            <img
              src={value}
              alt=""
              className="w-9 h-9 rounded-md object-cover shrink-0 border border-[#e5d9c3]"
            />
          )}
          {kind === "video" && (
            <div className="w-9 h-9 rounded-md shrink-0 border border-[#e5d9c3] bg-[#2C1810] flex items-center justify-center text-sm">
              🎬
            </div>
          )}
          {kind === "audio" && (
            <div className="w-9 h-9 rounded-md shrink-0 border border-[#e5d9c3] bg-white flex items-center justify-center text-sm">
              🎵
            </div>
          )}

          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            title={value}
            className="min-w-0 flex-1 text-xs text-[#2C1810] hover:text-[#1a7f4b] hover:underline truncate"
          >
            {getDisplayFilename(value)}
          </a>

          <label
            htmlFor={inputId}
            title="استبدال"
            className="shrink-0 w-7 h-7 flex items-center justify-center rounded-md text-[#8a7561] hover:bg-[#e5d9c3] hover:text-[#2C1810] cursor-pointer transition"
          >
            🔄
          </label>
          {kind === "audio" && videoToAudio && (
            <button
              type="button"
              title="طول الصوت وقصّه"
              onClick={trimExisting}
              disabled={uploading}
              className="shrink-0 px-2 h-7 flex items-center justify-center rounded-md text-xs font-bold text-[#8a7561] hover:bg-[#e5d9c3] hover:text-[#2C1810] disabled:opacity-50 transition"
            >
              ✂️ قص
            </button>
          )}
          {kind === "audio" && videoToAudio && prevUrl && prevUrl !== value && (
            <button
              type="button"
              title="استرجاع الصوت القديم (قبل القص)"
              onClick={() => { const cur = value; onChange(prevUrl); rememberPrev(cur) }}
              className="shrink-0 px-2 h-7 flex items-center justify-center rounded-md text-xs font-bold text-[#8a7561] hover:bg-[#e5d9c3] hover:text-[#2C1810] transition"
            >
              ↩️ القديم
            </button>
          )}
          <button
            type="button"
            title="إزالة"
            onClick={() => onChange("")}
            className="shrink-0 w-7 h-7 flex items-center justify-center rounded-md text-red-500 hover:bg-red-50 transition"
          >
            🗑
          </button>
        </div>
      ) : fallback && !replacing ? (
        <div className="flex items-center gap-2.5 bg-[#fdf8ee] border border-[#e5d9c3] rounded-lg px-2.5 py-2">
          {kind === "image" && (
            <img
              src={fallback}
              alt=""
              className="w-9 h-9 rounded-md object-cover shrink-0 border border-[#e5d9c3]"
            />
          )}
          {kind === "video" && (
            <div className="w-9 h-9 rounded-md shrink-0 border border-[#e5d9c3] bg-[#2C1810] flex items-center justify-center text-sm">
              🎬
            </div>
          )}
          {kind === "audio" && (
            <div className="w-9 h-9 rounded-md shrink-0 border border-[#e5d9c3] bg-white flex items-center justify-center text-sm">
              🎵
            </div>
          )}

          <span className="min-w-0 flex-1 text-xs text-[#8a7561]">
            الصورة/الملف الافتراضي اللي يظهر حالياً بالموقع — ما رفعت شي
            خاص بهذي الدعوة بعد
          </span>

          <button
            type="button"
            onClick={() => setReplacing(true)}
            className="shrink-0 px-3 py-1.5 rounded-md text-xs font-bold bg-[#D4AF37] text-[#2C1810]"
          >
            استبدال
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {fallback && (
            <button
              type="button"
              onClick={() => setReplacing(false)}
              className="text-xs text-[#8a7561] hover:text-[#2C1810]"
            >
              ← رجوع للافتراضي
            </button>
          )}
          <div className="flex items-center gap-1 bg-[#f5efe2] rounded-full p-1 w-fit">
            <button
              type="button"
              onClick={() => setMode("upload")}
              className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                mode === "upload"
                  ? "bg-[#D4AF37] text-[#2C1810]"
                  : "text-[#8a7561]"
              }`}
            >
              ⬆️ رفع ملف
            </button>
            <button
              type="button"
              onClick={() => setMode("link")}
              className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                mode === "link"
                  ? "bg-[#D4AF37] text-[#2C1810]"
                  : "text-[#8a7561]"
              }`}
            >
              🔗 رابط مباشر
            </button>
          </div>

          {mode === "upload" ? (
            <label
              htmlFor={inputId}
              className="flex items-center justify-center gap-2 border-2 border-dashed border-[#e5d9c3] rounded-lg py-3 text-sm text-[#8a7561] hover:border-[#D4AF37] hover:text-[#2C1810] cursor-pointer transition"
            >
              {uploading ? (
                <>
                  <span className="animate-spin">⏳</span>
                  <span>{status || "جارٍ الرفع..."}</span>
                </>
              ) : (
                <>
                  <span>⬆️</span>
                  <span>اضغط لرفع ملف</span>
                </>
              )}
            </label>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="url"
                dir="ltr"
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                placeholder="https://..."
                className={inputClass}
              />
              <button
                type="button"
                onClick={handleUseLink}
                disabled={!linkDraft.trim()}
                className="shrink-0 px-4 py-2 rounded-lg text-xs font-bold bg-[#D4AF37] text-[#2C1810] disabled:opacity-50"
              >
                استخدام
              </button>
            </div>
          )}
        </div>
      )}

      <input
        id={inputId}
        type="file"
        accept={accept}
        className="hidden"
        disabled={uploading}
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {hint && <span className="text-xs text-[#8a7561]">{hint}</span>}
      {error && <span className="text-xs text-red-600">{error}</span>}
      {bucketMissing && (
        <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          مخزن الملفات "invitation-media" غير موجود بعد بـ Supabase Storage.
          روح لـ Supabase → Storage → New bucket → اكتب الاسم بالضبط
          invitation-media وفعّل "Public bucket"، وبعدها جرّب الرفع مرة
          ثانية.
        </span>
      )}
    </div>
  )
}

// إدارة مكتبة الخطوط المخصصة (SiteSettings.customFonts). كل خط = اسم
// يظهر بقائمة اختيار الخط + رابط ملف الخط الفعلي (يترفع لنفس مخزن
// invitation-media بمجلد "fonts"، أو تقدر تلصق رابط ملف خط جاهز مباشرة).
// التغييرات هنا محلية بس (state الفورم) لحد ما يضغط المستخدم "حفظ
// إعدادات الواجهة" بالفورم الأب — نفس سلوك باقي حقول SiteSettingsForm.
function FontsManagerField({
  value,
  onChange,
}: {
  value: CustomFont[]
  onChange: (fonts: CustomFont[]) => void
}) {
  const [nameDraft, setNameDraft] = useState("")
  const [linkDraft, setLinkDraft] = useState("")
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState("")
  const [bucketMissing, setBucketMissing] = useState(false)

  const addFont = (url: string, nameOverride?: string) => {
    const name = (nameOverride ?? nameDraft).trim()
    if (!name || !url.trim()) return
    if (value.some((f) => f.name === name)) {
      setError("فيه خط باسم مطابق مسجل مسبقاً — اختر اسم ثاني")
      return
    }
    onChange([...value, { name, url: url.trim() }])
    setNameDraft("")
    setLinkDraft("")
    setError("")
  }

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    // لو ما كتبتي اسم، نستخدم اسم الملف (بدون اللاحقة) كاسم للخط
    const fontName = nameDraft.trim() || file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim()
    if (!fontName) {
      setError("اكتبي اسم الخط")
      return
    }
    setUploading(true)
    setError("")
    setBucketMissing(false)
    const result = await uploadMedia(file, "fonts")
    setUploading(false)
    if (!result.success || !result.url) {
      if (result.bucketMissing) setBucketMissing(true)
      else setError(result.error || "تعذّر رفع ملف الخط، حاول مرة ثانية")
      return
    }
    addFont(result.url, fontName)
  }

  const removeFont = (name: string) => {
    onChange(value.filter((f) => f.name !== name))
  }

  return (
    <div className="flex flex-col gap-3">
      {value.length > 0 && (
        <ul className="flex flex-col gap-2">
          {value.map((f) => (
            <li
              key={f.name}
              className="flex items-center gap-2.5 bg-[#fdf8ee] border border-[#e5d9c3] rounded-lg px-3 py-2"
            >
              <span
                className="min-w-0 flex-1 text-sm font-bold text-[#2C1810] truncate"
                style={{ fontFamily: `'${f.name}'` }}
                title={f.name}
              >
                {f.name} — أبجد هوز
              </span>
              <button
                type="button"
                title="إزالة"
                onClick={() => removeFont(f.name)}
                className="shrink-0 w-7 h-7 flex items-center justify-center rounded-md text-red-500 hover:bg-red-50 transition"
              >
                🗑
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2 bg-[#f5efe2] rounded-lg p-3">
        <input
          className={inputClass}
          placeholder="اسم الخط (اختياري — لو تركتيه فاضي ياخذ اسم الملف)"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
        />
        <div className="flex items-center gap-2">
          <label
            htmlFor="font-file-upload"
            className={`flex-1 flex items-center justify-center gap-2 border-2 border-dashed rounded-lg py-2.5 text-sm cursor-pointer transition ${
              uploading
                ? "border-[#e5d9c3] text-[#c9bda6] cursor-wait"
                : "border-[#e5d9c3] text-[#8a7561] hover:border-[#D4AF37] hover:text-[#2C1810]"
            }`}
          >
            {uploading ? (
              <>
                <span className="animate-spin">⏳</span>
                <span>جارٍ الرفع...</span>
              </>
            ) : (
              <>
                <span>⬆️</span>
                <span>رفع ملف خط (ttf/otf/woff/woff2)</span>
              </>
            )}
          </label>
          <input
            id="font-file-upload"
            type="file"
            accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
            className="hidden"
            disabled={uploading}
            onChange={(e) => {
              handleFile(e.target.files?.[0])
              e.target.value = ""
            }}
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            type="url"
            dir="ltr"
            className={inputClass}
            placeholder="أو الصق رابط ملف خط مباشر (https://...woff2)"
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
          />
          <button
            type="button"
            onClick={() => addFont(linkDraft)}
            disabled={!nameDraft.trim() || !linkDraft.trim()}
            className="shrink-0 px-4 py-2 rounded-lg text-xs font-bold bg-[#D4AF37] text-[#2C1810] disabled:opacity-50"
          >
            إضافة
          </button>
        </div>
      </div>

      {error && <span className="text-xs text-red-600">{error}</span>}
      {bucketMissing && (
        <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          مخزن الملفات "invitation-media" غير موجود بعد بـ Supabase Storage.
          روح لـ Supabase → Storage → New bucket → اكتب الاسم بالضبط
          invitation-media وفعّل "Public bucket"، وبعدها جرّب الرفع مرة
          ثانية.
        </span>
      )}
    </div>
  )
}

// رابط الفيديو الافتراضي لو اللاحقة تدل إنه فيديو (نستخدمه لما المستخدم
// يلصق رابط مباشر بدل ما يرفع ملف، حتى نعرف نحطه بحقل doorBgVideo أو
// heroBg الصحيح).
function looksLikeVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url)
}

// حقل خلفية القسم الأول — يجمع heroBg (صورة) و doorBgVideo (فيديو) بحقل
// واحد: يرفع أي وحدة منهم والنظام يحدد نوعها تلقائياً ويخزنها بالمكان
// الصح، وكل وحدة تلغي الثانية (إما صورة أو فيديو، مو الاثنين مع بعض).
function HeroBackgroundField({
  heroBg,
  doorBgVideo,
  onChangeHeroBg,
  onChangeDoorBgVideo,
  label = "خلفية القسم الأول — صورة أو فيديو",
  hint = "صورة ثابتة أو فيديو متحرك للخلفية الرئيسية بأول الدعوة — ارفع أي وحدة منهم وبتنحط تلقائياً بالمكان الصح",
  inputId = "upload-hero-section-media",
  fallback = "/images/hero-bg.jpg",
  imageFolder = "hero-bg",
  videoFolder = "door-bg-video",
}: {
  heroBg: string
  doorBgVideo: string
  onChangeHeroBg: (url: string) => void
  onChangeDoorBgVideo: (url: string) => void
  // نفس الحقل نستخدمه لخلفية القسم الأول ولخلفية شاشة "اضغط لفتح الدعوة"،
  // وهذي الخصائص تغيّر نصوصه ومكان رفع الملفات وصورته الافتراضية.
  label?: string
  hint?: string
  inputId?: string
  fallback?: string
  imageFolder?: string
  videoFolder?: string
}) {
  const [uploading, setUploading] = useState(false)
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")
  const [bucketMissing, setBucketMissing] = useState(false)
  const [mode, setMode] = useState<"upload" | "link">("upload")
  const [linkDraft, setLinkDraft] = useState("")
  const [replacing, setReplacing] = useState(false)

  const value = doorBgVideo || heroBg
  const kind: "image" | "video" = doorBgVideo ? "video" : "image"

  const applyResult = (url: string, isVideo: boolean) => {
    setReplacing(false)
    if (isVideo) {
      onChangeDoorBgVideo(url)
      onChangeHeroBg("")
    } else {
      onChangeHeroBg(url)
      onChangeDoorBgVideo("")
    }
  }

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    const isVideo = file.type.startsWith("video/")
    setUploading(true)
    setError("")
    setBucketMissing(false)
    const result = await uploadMedia(file, isVideo ? videoFolder : imageFolder, setStatus)
    setUploading(false)
    if (!result.success || !result.url) {
      if (result.bucketMissing) {
        setBucketMissing(true)
      } else {
        setError(result.error || "تعذّر رفع الملف، حاول مرة ثانية")
      }
      return
    }
    applyResult(result.url, isVideo)
  }

  const handleUseLink = () => {
    const url = linkDraft.trim()
    if (!url) return
    applyResult(url, looksLikeVideoUrl(url))
    setLinkDraft("")
  }

  const handleRemove = () => {
    onChangeHeroBg("")
    onChangeDoorBgVideo("")
  }

  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <span className="font-bold text-[#2C1810]">{label}</span>

      {value ? (
        <div className="flex items-center gap-2.5 bg-[#fdf8ee] border border-[#e5d9c3] rounded-lg px-2.5 py-2">
          {kind === "image" ? (
            <img
              src={value}
              alt=""
              className="w-9 h-9 rounded-md object-cover shrink-0 border border-[#e5d9c3]"
            />
          ) : (
            <div className="w-9 h-9 rounded-md shrink-0 border border-[#e5d9c3] bg-[#2C1810] flex items-center justify-center text-sm">
              🎬
            </div>
          )}

          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            title={value}
            className="min-w-0 flex-1 text-xs text-[#2C1810] hover:text-[#1a7f4b] hover:underline truncate"
          >
            {getDisplayFilename(value)} · {kind === "image" ? "صورة" : "فيديو"}
          </a>

          <label
            htmlFor={inputId}
            title="استبدال"
            className="shrink-0 w-7 h-7 flex items-center justify-center rounded-md text-[#8a7561] hover:bg-[#e5d9c3] hover:text-[#2C1810] cursor-pointer transition"
          >
            🔄
          </label>
          <button
            type="button"
            title="إزالة"
            onClick={handleRemove}
            className="shrink-0 w-7 h-7 flex items-center justify-center rounded-md text-red-500 hover:bg-red-50 transition"
          >
            🗑
          </button>
        </div>
      ) : !replacing ? (
        <div className="flex items-center gap-2.5 bg-[#fdf8ee] border border-[#e5d9c3] rounded-lg px-2.5 py-2">
          <img
            src={fallback}
            alt=""
            className="w-9 h-9 rounded-md object-cover shrink-0 border border-[#e5d9c3]"
          />
          <span className="min-w-0 flex-1 text-xs text-[#8a7561]">
            الخلفية الافتراضية اللي تظهر حالياً — ما رفعت صورة أو فيديو
            خاص بهذي الدعوة بعد
          </span>
          <button
            type="button"
            onClick={() => setReplacing(true)}
            className="shrink-0 px-3 py-1.5 rounded-md text-xs font-bold bg-[#D4AF37] text-[#2C1810]"
          >
            استبدال
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setReplacing(false)}
            className="text-xs text-[#8a7561] hover:text-[#2C1810]"
          >
            ← رجوع للافتراضي
          </button>
          <div className="flex items-center gap-1 bg-[#f5efe2] rounded-full p-1 w-fit">
            <button
              type="button"
              onClick={() => setMode("upload")}
              className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                mode === "upload"
                  ? "bg-[#D4AF37] text-[#2C1810]"
                  : "text-[#8a7561]"
              }`}
            >
              ⬆️ رفع ملف
            </button>
            <button
              type="button"
              onClick={() => setMode("link")}
              className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                mode === "link"
                  ? "bg-[#D4AF37] text-[#2C1810]"
                  : "text-[#8a7561]"
              }`}
            >
              🔗 رابط مباشر
            </button>
          </div>

          {mode === "upload" ? (
            <label
              htmlFor={inputId}
              className="flex items-center justify-center gap-2 border-2 border-dashed border-[#e5d9c3] rounded-lg py-3 text-sm text-[#8a7561] hover:border-[#D4AF37] hover:text-[#2C1810] cursor-pointer transition"
            >
              {uploading ? (
                <>
                  <span className="animate-spin">⏳</span>
                  <span>{status || "جارٍ الرفع..."}</span>
                </>
              ) : (
                <>
                  <span>⬆️</span>
                  <span>اضغط لرفع صورة أو فيديو</span>
                </>
              )}
            </label>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="url"
                dir="ltr"
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                placeholder="https://..."
                className={inputClass}
              />
              <button
                type="button"
                onClick={handleUseLink}
                disabled={!linkDraft.trim()}
                className="shrink-0 px-4 py-2 rounded-lg text-xs font-bold bg-[#D4AF37] text-[#2C1810] disabled:opacity-50"
              >
                استخدام
              </button>
            </div>
          )}
        </div>
      )}

      <input
        id={inputId}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        disabled={uploading}
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <span className="text-xs text-[#8a7561]">{hint}</span>
      {error && <span className="text-xs text-red-600">{error}</span>}
      {bucketMissing && (
        <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          مخزن الملفات "invitation-media" غير موجود بعد بـ Supabase Storage.
          روح لـ Supabase → Storage → New bucket → اكتب الاسم بالضبط
          invitation-media وفعّل "Public bucket"، وبعدها جرّب الرفع مرة
          ثانية.
        </span>
      )}
    </div>
  )
}

function InvitationForm({
  initial,
  isNew,
  onCancel,
  onSaved,
}: {
  initial: Invitation
  isNew: boolean
  onCancel: () => void
  onSaved: (inv: Invitation, keepFormOpen?: boolean) => void
}) {
  // لو الدعوة ما عندها برنامج حفل مخصص محفوظ، نبدأ النموذج بنفس القيم
  // الافتراضية اللي تظهر فعلياً بصفحة الدعوة (DEFAULT_SCHEDULE) بدل قائمة
  // فاضية — حتى المشرف يشوف وين بالضبط يعدّل، مو يبدأ من الصفر بالضغط
  // على "+" ثلاث مرات أول شي.
  const [inv, setInv] = useState<Invitation>(() => ({
    ...initial,
    // القيم الافتراضية فقط للدعوة الجديدة. الدعوة المحفوظة تنفتح بما هو
    // محفوظ فعلاً (حتى لو فاضي = القسم مخفي)، وإلا يرجع البرنامج المحذوف
    // كل ما فتحتي التعديل.
    schedule:
      initial.schedule && initial.schedule.length > 0
        ? initial.schedule
        : isNew
          ? DEFAULT_SCHEDULE.map((item) => ({ ...item }))
          : [],
  }))
  // النسخة اللي بدأ منها النموذج — الحفظ يدمج تعديلاتك مع آخر نسخة بالقاعدة
  const baseRef = useRef<Invitation>(inv)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [creatingSheet, setCreatingSheet] = useState(false)
  const [sheetError, setSheetError] = useState("")
  const [showManualSheet, setShowManualSheet] = useState(false)

  const ADD_INVITATION_COLUMNS_SQL = `alter table public.invitations
  add column if not exists "isPrivate" boolean default false,
  add column if not exists "sheetId" text,
  add column if not exists "sheetUrl" text,
  add column if not exists "date" text,
  add column if not exists "city" text,
  add column if not exists "groomFamily" text,
  add column if not exists "brideFamily" text,
  add column if not exists "mapUrl" text,
  add column if not exists "eventDateTime" text,
  add column if not exists "coverImage" text,
  add column if not exists "hideCoverOverlay" boolean default false,
  add column if not exists "skipIntroVideo" boolean default false,
  add column if not exists "flashEnabled" boolean default true,
  add column if not exists "flashColor" text,
  add column if not exists "schedule" jsonb;`

  const fieldToggle = (k: string) => ({
    on: !(inv.textStyles as any)?.[`field-off-${k}`]?.hidden,
    onToggle: (v: boolean) =>
      setInv((prev) => {
        const st: any = { ...(prev.textStyles || {}) }
        if (v) delete st[`field-off-${k}`]
        else st[`field-off-${k}`] = { hidden: true }
        return { ...prev, textStyles: st }
      }),
  })
  const set = <K extends keyof Invitation>(key: K, value: Invitation[K]) =>
    setInv((prev) => ({ ...prev, [key]: value }))

  // تحديث نص عنصر واحد من عناصر "التصميم المباشر" (نفس نظام EditableText
  // بملف LiveEditor.tsx) من نموذج الإعدادات مباشرة، بدون الحاجة نفتح
  // معاينة الدعوة ونضغط على النص.
  // افتراضياً: لو تركت الحقل فاضي يرجع النص الأصلي الافتراضي (نمسح مفتاح
  // text من التخزين). لو تحتاجين الحقل يضل فاضي فعلاً بالبطاقة (بدون
  // رجوع للنص الافتراضي)، مرري allowEmpty=true — عندها نص فاضي يترحفظ
  // كما هو (مو يتحول undefined).
  // صورة/مقطع شاشة "اضغط لفتح الدعوة": يتخزن داخل textStyles بعنصر باسم
  // door-screen-bg (imageUrl أو videoUrl)، بدون عمود جديد بالقاعدة.
  const setDoorScreenBg = (partial: { imageUrl?: string; videoUrl?: string }) =>
    setInv((prev) => {
      const prevStyles = prev.textStyles || {}
      const prevEntry = prevStyles["door-screen-bg"] || {}
      return {
        ...prev,
        textStyles: {
          ...prevStyles,
          "door-screen-bg": { ...prevEntry, ...partial },
        },
      }
    })

  // صورة رابط الواتساب (معاينة الرابط عند المشاركة): تتخزن داخل textStyles
  // بعنصر باسم share-image (imageUrl) بدون عمود جديد بالقاعدة. يقرأها
  // middleware.ts ويحطها بـ og:image قبل أي صورة ثانية.
  const setShareImage = (url: string) =>
    setInv((prev) => {
      const prevStyles = prev.textStyles || {}
      return {
        ...prev,
        textStyles: {
          ...prevStyles,
          "share-image": { ...(prevStyles["share-image"] || {}), imageUrl: url || undefined },
        },
      }
    })

  // صورة معاينة رابط الاستقبال (?door=): تتخزن بـ textStyles["door-share-image"].imageUrl
  // وتقرأها api/og.ts عن طريق دالة door_share_image (مفتاح الاستقبال هو الشرط).
  const setDoorShareImage = (url: string) =>
    setInv((prev) => {
      const prevStyles = prev.textStyles || {}
      return {
        ...prev,
        textStyles: {
          ...prevStyles,
          "door-share-image": { ...(prevStyles["door-share-image"] || {}), imageUrl: url || undefined },
        },
      }
    })

  // خيار "حذف شاشة البداية": يتخزن كعنصر مخفي باسم start-screen-removed
  // داخل textStyles (بدون عمود جديد بالقاعدة).
  const setStartScreenRemoved = (removed: boolean) =>
    setInv((prev) => {
      const prevStyles = prev.textStyles || {}
      const prevEntry = prevStyles["start-screen-removed"] || {}
      return {
        ...prev,
        textStyles: {
          ...prevStyles,
          "start-screen-removed": { ...prevEntry, hidden: removed },
        },
      }
    })

  // خيار "حذف الفتح": يتخزن كعنصر مخفي باسم intro-removed
  // داخل textStyles (بدون عمود جديد بالقاعدة).
  const setIntroRemoved = (removed: boolean) =>
    setInv((prev) => {
      const prevStyles = prev.textStyles || {}
      const prevEntry = prevStyles["intro-removed"] || {}
      return {
        ...prev,
        textStyles: {
          ...prevStyles,
          "intro-removed": { ...prevEntry, hidden: removed },
        },
      }
    })

  const setFlagStyle = (key: string, hidden: boolean) =>
    setInv((prev) => {
      const st: any = { ...(prev.textStyles || {}) }
      if (hidden) st[key] = { ...(st[key] || {}), hidden: true }
      else delete st[key]
      return { ...prev, textStyles: st }
    })
  const setCompanionsOpt = (patch: { hidden?: boolean; max?: number | undefined }) =>
    setInv((prev) => {
      const prevStyles = prev.textStyles || {}
      return {
        ...prev,
        textStyles: {
          ...prevStyles,
          "rsvp-companions": { ...(prevStyles["rsvp-companions"] || {}), ...patch },
        },
      }
    })

  const setQrCheckin = (on: boolean) =>
    setInv((prev) => {
      const prevStyles = prev.textStyles || {}
      return {
        ...prev,
        textStyles: { ...prevStyles, "qr-checkin": { ...(prevStyles["qr-checkin"] || {}), hidden: on } },
      }
    })

  const setTextStyleText = (elementId: string, text: string, allowEmpty = false) =>
    setInv((prev) => {
      const prevStyles = prev.textStyles || {}
      const prevEntry = prevStyles[elementId] || {}
      return {
        ...prev,
        textStyles: {
          ...prevStyles,
          [elementId]: {
            ...prevEntry,
            text: text === "" && !allowEmpty ? undefined : text,
          },
        },
      }
    })

  // نفس فكرة normalizeExternalUrl بصفحة الدعوة: لو المشرف لصق رابط بدون
  // بروتوكول (مثلاً "maps.google.com/..." بدون https:// بالأول)، نضيفه
  // هنا وقت الحفظ حتى الرابط المخزّن بالقاعدة يكون صحيح دايماً وما نعتمد
  // بس على التصحيح وقت العرض.
  const normalizeMapUrl = (url: string): string => {
    const trimmed = url.trim()
    if (!trimmed) return trimmed
    if (/^https?:\/\//i.test(trimmed)) return trimmed
    return `https://${trimmed}`
  }

  const handleCreateSheet = async () => {
    const existing = resolveSheetLink(inv)
    if (existing) {
      const ok = window.confirm(
        "⚠️ يوجد جدول مربوط بهذي الدعوة حالياً:\n" + existing +
          "\n\nإنشاء جدول جديد راح يستبدله: الردود الجديدة تنكتب بالجدول الجديد فقط، والقديم يبقى بحسابك بدون ردود جديدة، ولازم ترسلين للعميل الرابط الجديد.\n\nتبين تكملين؟",
      )
      if (!ok) return
    }
    setCreatingSheet(true)
    setSheetError("")
    const result = await createSheetForInvitation({
      title:
        inv.title ||
        `دعوة خاصة — ${inv.groom || ""} و${inv.bride || ""}`.trim(),
    })
    setCreatingSheet(false)
    if (!result.success || !result.sheetId) {
      setSheetError(
        result.error ||
          "تعذّر إنشاء الشيت تلقائياً. جرّب مرة ثانية، أو عبّي معرّف شيت موجود يدوياً.",
      )
      return
    }
    setInv((prev) => ({
      ...prev,
      sheetId: result.sheetId!,
      sheetUrl: result.sheetUrl || "",
    }))
  }

  // أول ما تنفتح نموذج دعوة جديدة وما عندها شيت بعد، نسوّي لها شيت
  // جوجل تلقائياً بدون ما نطلب من المستخدم يسوّيه يدوياً وينسخ المعرّف.
  useEffect(() => {
    if (isNew && !inv.sheetId) {
      handleCreateSheet()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // تحرير برنامج الحفل (الجدول الزمني الذهبي بصفحة الدعوة): إضافة/حذف/
  // تعديل عنصر (نص + وقت)، مع الحفاظ على الترتيب اللي يتحكم فيه المشرف.
  const setScheduleField = (
    idx: number,
    key: "label" | "time",
    value: string,
  ) => {
    const next = [...(inv.schedule ?? [])]
    next[idx] = { ...next[idx], [key]: value }
    set("schedule", next)
  }

  const addScheduleItem = () => {
    set("schedule", [...(inv.schedule ?? []), { label: "", time: "" }])
  }

  const removeScheduleItem = (idx: number) => {
    set(
      "schedule",
      (inv.schedule ?? []).filter((_, i) => i !== idx),
    )
  }

  const moveScheduleItem = (idx: number, direction: -1 | 1) => {
    const list = [...(inv.schedule ?? [])]
    const target = idx + direction
    if (target < 0 || target >= list.length) return
    ;[list[idx], list[target]] = [list[target], list[idx]]
    set("schedule", list)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError("")
    setNotice("")
    const cleanInv: Invitation = {
      ...inv,
      mapUrl: normalizeMapUrl(inv.mapUrl || ""),
      // لو الدعوة أصلاً من نوع "وصال" (أي نسخة)، نخليها كما هي دايماً —
      // قبل كان هذا الشرط يعتمد بس على وجود heroBg أو introVideo، فلو
      // دعوة "وصال" كانت تستخدم doorBgVideo بس (بدون heroBg ولا
      // introVideo)، أي حفظ عادي (حتى لو تعديل بسيط زي "تخطي فيديو
      // الفتح") كان يصفّر templateType لـ undefined ويكسر الدعوة كلها
      // (ترجع لقالب فاضي بس عنوان/عنوان فرعي). الحل: نحافظ على templateType
      // الحالي دايماً لو كان أصلاً wisal/wisal2/wisal3، ونكتشف "وصال"
      // تلقائياً فقط لو كانت الدعوة جديدة (templateType فاضي) وعندها أي
      // وسائط قسم أول (heroBg أو introVideo أو doorBgVideo).
      templateType: inv.templateType === "wisal2"
        ? "wisal2"
        : inv.templateType === "wisal3"
        ? "wisal3"
        : inv.templateType === "wisal4"
        ? "wisal4"
        : inv.templateType === "wisal5"
        ? "wisal5"
        : inv.templateType === "wisal6"
        ? "wisal6"
        : inv.templateType === "wisal"
        ? "wisal"
        : inv.heroBg || inv.introVideo || inv.doorBgVideo
        ? "wisal"
        : undefined,
      // نشيل عناصر برنامج الحفل الفاضية كلياً (بدون نص وبدون وقت) قبل
      // الحفظ، حتى ما تظهر نقاط فاضية بخط الجدول الزمني بصفحة الدعوة.
      schedule: (inv.schedule ?? []).filter(
        (item) => item.label.trim() || item.time.trim(),
      ),
    }
    // نصوص برنامج الحفل المثبّتة من التصميم المباشر (textStyles[..].text) تتغلّب
    // على قيم النموذج، فأي تعديل بالبرنامج هنا ما كان يبان بالتصميم. لو البرنامج
    // تغيّر بالنموذج نشيل النصوص المثبّتة (نبقي الألوان والأحجام والمواقع).
    if (!isNew && JSON.stringify(cleanInv.schedule ?? []) !== JSON.stringify(baseRef.current.schedule ?? [])) {
      const ts: Record<string, any> = { ...(cleanInv.textStyles || {}) }
      for (const k of Object.keys(ts)) {
        if (/schedule-item-\d+-(label|time)$/.test(k) && ts[k] && "text" in ts[k]) {
          const { text: _drop, ...rest } = ts[k]
          if (Object.keys(rest).length) ts[k] = rest
          else delete ts[k]
        }
      }
      cleanInv.textStyles = ts
    }
    const result = isNew ? await saveInvitation(cleanInv) : await saveInvitationMerged(baseRef.current, cleanInv)
    if (result.success) baseRef.current = cleanInv
    setSaving(false)
    if (!result.success) {
      setError(result.error || "صار خطأ أثناء الحفظ، حاول مرة ثانية")
      return
    }
    const notices: string[] = []
    if (cleanInv.isPrivate && !result.savedPrivacy) {
      notices.push(
        "⚠️ مهم: خاصية (دعوة خاصة) ما انحفظت لأن عمود isPrivate غير موجود بجدول invitations بعد — يعني هذي الدعوة راح تظهر بالصفحة الرئيسية للعموم رغم إنك حددتها خاصة! لازم تضيف العمود بالقاعدة أولاً (شوف التعليمات تحت).",
      )
    }
    if ((cleanInv.sheetId || cleanInv.sheetUrl) && !result.savedSheetLink) {
      notices.push(
        "⚠️ مهم: رابط شيت الحضور (sheetId/sheetUrl) ما انحفظ لأن أعمدتها غير موجودة بجدول invitations بعد — يعني زر 'شيت الحضور' راح يظل معطّل حتى لو حاطط القيمة هنا. لازم تضيف الأعمدة بالقاعدة أولاً (شوف التعليمات تحت).",
      )
    }
    if (cleanInv.mapUrl && !result.savedMapUrl) {
      notices.push(
        "⚠️ مهم: رابط الموقع (mapUrl) ما انحفظ لأن عمودها غير موجود بجدول invitations بعد — يعني زر 'الموقع على الخريطة' راح يفتح الرابط الافتراضي مو الرابط اللي حاططه. لازم تضيف العمود بالقاعدة أولاً (شوف التعليمات تحت).",
      )
    }
    if (cleanInv.eventDateTime && !result.savedEventDateTime) {
      notices.push(
        "⚠️ مهم: موعد المناسبة (eventDateTime) ما انحفظ لأن عمودها غير موجود بجدول invitations بعد — يعني العداد التنازلي بصفحة الدعوة راح يرجع للأرقام الافتراضية الوهمية مو الوقت الحقيقي اللي حاططه. لازم تضيف العمود بالقاعدة أولاً (شوف التعليمات تحت).",
      )
    }
    if (cleanInv.coverImage && !result.savedCoverImage) {
      notices.push(
        "⚠️ مهم: صورة العرض (coverImage) ما انحفظت لأن عمودها غير موجود بجدول invitations بعد — يعني الكرت بالصفحة الرئيسية راح يستمر يعرض خلفية القسم الأول أو التدرج اللوني مو الصورة اللي رفعتها. لازم تضيف العمود بالقاعدة أولاً (شوف التعليمات تحت).",
      )
    }
    if (
      cleanInv.schedule &&
      cleanInv.schedule.length > 0 &&
      !result.savedSchedule
    ) {
      notices.push(
        "⚠️ مهم: برنامج الحفل (schedule) ما انحفظ لأن عمودها غير موجود بجدول invitations بعد — يعني قسم «برنامج الحفل» بصفحة الدعوة راح يستمر يعرض القيم اللي كانت محفوظة قبل (أو يختفي لو ما كان فيه شي أصلاً) مو التعديل اللي سويته هنا. لازم تضيف العمود بالقاعدة أولاً (شوف التعليمات تحت).",
      )
    }
    if (!result.savedExtraFields) {
      notices.push(
        "انحفظت الدعوة، لكن حقول (التاريخ الهجري، المدينة، عائلة العريس، عائلة العروس) ما انحفظت بقاعدة البيانات لأن أعمدتها غير موجودة بجدول invitations بعد — تنعرض بس محلياً بهذا المتصفح.",
      )
    }
    if (notices.length > 0) setNotice(notices.join(" "))
    // لو فيه تنبيه مهم (⚠️) نخلي النموذج مفتوح حتى يقراه المستخدم —
    // قبل كانت onSaved تسكّر النموذج فوراً حتى لو كان فيه تنبيه، فينسكر
    // قبل لا حتى يشوفه المستخدم (وهذا سبب ليش الرابط "يحفظ بدون أي
    // رسالة" — الرسالة كانت تطلع وتختفي بنفس اللحظة).
    const hasWarning = notices.some((n) => n.includes("⚠️"))
    onSaved(cleanInv, hasWarning)
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 bg-white rounded-2xl border border-[#e5d9c3] p-5 sm:p-7"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold" style={{ fontFamily: "Amiri, serif" }}>
          {isNew
            ? inv.isPrivate
              ? "إنشاء دعوة خاصة"
              : "إنشاء دعوة جديدة"
            : "تعديل الدعوة"}{" "}
          #{inv.id}
        </h3>
        <button
          type="button"
          onClick={onCancel}
          className="text-sm text-[#8a7561] hover:text-[#2C1810]"
        >
          إلغاء
        </button>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
          {error}
        </div>
      )}
      {notice && (
        <div
          className={`rounded-lg border text-sm px-4 py-3 ${
            notice.includes("⚠️")
              ? "bg-red-50 border-red-200 text-red-700"
              : "bg-amber-50 border-amber-200 text-amber-800"
          }`}
        >
          {notice}
        </div>
      )}
      {notice.includes("⚠️") && (
        <div className="rounded-lg bg-[#2C1810] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#D4AF37]">
              أمر SQL — الصق هذا بـ Supabase SQL Editor وشغّله
            </span>
            <button
              type="button"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(ADD_INVITATION_COLUMNS_SQL)
                  .catch(() => {})
              }
              className="text-xs font-bold text-[#D4AF37] hover:underline shrink-0"
            >
              نسخ
            </button>
          </div>
          <pre
            dir="ltr"
            className="text-xs text-[#f5efe2] overflow-x-auto whitespace-pre-wrap leading-relaxed"
          >
            {ADD_INVITATION_COLUMNS_SQL}
          </pre>
        </div>
      )}

      {/* بيانات أساسية */}
      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          بيانات أساسية
        </legend>
        <Field label="العنوان (title)">
          <input
            className={inputClass}
            value={inv.title}
            onChange={(e) => set("title", e.target.value)}
            required
          />
        </Field>
        <Field label="العنوان الفرعي (subtitle)">
          <input
            className={inputClass}
            value={inv.subtitle}
            onChange={(e) => set("subtitle", e.target.value)}
          />
        </Field>
        <Field label="التصنيف">
          <select
            className={inputClass}
            value={inv.category}
            onChange={(e) => set("category", e.target.value)}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="الوسم (tag)" hint="مثال: مميز، جديد">
          <input
            className={inputClass}
            value={inv.tag}
            onChange={(e) => set("tag", e.target.value)}
          />
        </Field>
      </fieldset>

      {/* أسماء وعوائل */}
      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          العروسين والعوائل
        </legend>
        <Field label="اسم العريس" {...fieldToggle("groom")}>
          <input
            className={inputClass}
            value={inv.groom}
            onChange={(e) => set("groom", e.target.value)}
          />
        </Field>
        <Field label="اسم العروس" {...fieldToggle("bride")}>
          <input
            className={inputClass}
            value={inv.bride}
            onChange={(e) => set("bride", e.target.value)}
          />
        </Field>
      </fieldset>

      {/* تفاصيل المناسبة */}
      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          تفاصيل المناسبة
        </legend>
        <Field
          label="موعد المناسبة (للعداد التنازلي)" {...fieldToggle("eventDateTime")}
          hint="هذا التاريخ والوقت هو اللي يُحسب عليه العداد التنازلي الحقيقي بصفحة الدعوة"
        >
          <input
            type="datetime-local"
            className={inputClass}
            value={inv.eventDateTime || ""}
            onChange={(e) => set("eventDateTime", e.target.value)}
          />
        </Field>
        <label
          className={`sm:col-span-2 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
            inv.textStyles?.["add-calendar"]?.hidden ? "border-[#D4AF37] bg-[#fdf8ee]" : "border-[#e5d9c3]"
          }`}
        >
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-[#D4AF37]"
            checked={!!inv.textStyles?.["add-calendar"]?.hidden}
            onChange={(e) =>
              setInv((prev) => {
                const ps: any = prev.textStyles || {}
                return { ...prev, textStyles: { ...ps, "add-calendar": { ...(ps["add-calendar"] || {}), hidden: e.target.checked } } }
              })
            }
          />
          <span className="text-sm">
            <span className="font-bold block">📅 قسم «احفظ الموعد» (بطاقة التقويم)</span>
            <span className="text-[#8a7561]">يظهر بين العداد التنازلي وبرنامج الحفل: بطاقة بالشهر واليوم والساعة وزرين «تقويم جوجل» و«تقويم آيفون» يضيفون الموعد لتقويم الضيف. كل نص ولون فيه يتعدل من التصميم المباشر.</span>
            {inv.textStyles?.["add-calendar"]?.hidden && !inv.eventDateTime && (
              <span className="block mt-1 font-bold text-red-600">⚠️ لازم تحددين «موعد المناسبة» فوق، وإلا القسم ما يظهر بالرابط الحقيقي (يبان بالتصميم المباشر بتاريخ تجريبي بس).</span>
            )}
          </span>
        </label>
        <label
          className={`sm:col-span-2 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
            inv.textStyles?.["wishes-section"]?.hidden ? "border-[#D4AF37] bg-[#fdf8ee]" : "border-[#e5d9c3]"
          }`}
        >
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-[#D4AF37]"
            checked={!!inv.textStyles?.["wishes-section"]?.hidden}
            onChange={(e) =>
              setInv((prev) => {
                const ps: any = prev.textStyles || {}
                return { ...prev, textStyles: { ...ps, "wishes-section": { ...(ps["wishes-section"] || {}), hidden: e.target.checked } } }
              })
            }
          />
          <span className="text-sm">
            <span className="font-bold block">💌 قسم «تهاني وتبريكات» (آخر الدعوة)</span>
            <span className="text-[#8a7561]">يظهر بعد تأكيد الحضور: تهاني جاهزة يرسلها الضيف بواتساب، وكل ضيف يكتب تبريك بتأكيد الحضور يحل مكان واحدة منها (الأحدث فوق، الاسم 20 حرف والتبريك 80 حرف). كل نص ولون فيه يتعدل من التصميم المباشر.</span>
          </span>
        </label>
        {inv.textStyles?.["wishes-section"]?.hidden && (
          <label className="sm:col-span-2 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border border-[#e5d9c3] -mt-2 mr-6">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[#D4AF37]"
              checked={!(inv.textStyles?.["wishes-section"] as any)?.noName}
              onChange={(e) =>
                setInv((prev) => {
                  const ps: any = prev.textStyles || {}
                  return { ...prev, textStyles: { ...ps, "wishes-section": { ...(ps["wishes-section"] || {}), noName: !e.target.checked } } }
                })
              }
            />
            <span className="text-sm">
              <span className="font-bold block">إظهار اسم المرسل تحت التبريك</span>
              <span className="text-[#8a7561]">إذا طفيتيه يطلع نص التبريك فقط بدون اسم الضيف.</span>
            </span>
          </label>
        )}
        <Field label="القاعة / الموقع (venue)" {...fieldToggle("venue")}>
          <input
            className={inputClass}
            value={inv.venue}
            onChange={(e) => set("venue", e.target.value)}
          />
        </Field>
        <Field
          label="رابط الموقع (خرائط جوجل)" {...fieldToggle("mapUrl")}
          hint="الرابط اللي ينفتح لما الضيف يضغط زر «الموقع على الخريطة». اتركه فاضي لاستخدام رابط خرائط جوجل الافتراضي"
        >
          <input
            type="url"
            dir="ltr"
            className={inputClass}
            value={inv.mapUrl || ""}
            onChange={(e) => set("mapUrl", e.target.value)}
            placeholder="https://maps.google.com/..."
          />
        </Field>
      </fieldset>

      {/* برنامج الحفل — الجدول الزمني الذهبي بصفحة الدعوة (استقبال الضيوف،
          عقد القران، العشاء...) — قابل للتعديل والإضافة والحذف وإعادة الترتيب */}
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-bold text-[#D4AF37] mb-1">
          برنامج الحفل (الجدول الزمني)
        </legend>
        <p className="text-xs text-[#8a7561] -mt-2">
          يظهر كخط ذهبي بصفحة الدعوة. كل صف عنصر (مثلاً "عقد القران") مع
          وقته (مثلاً "٧:٣٠ مساءً"). القائمة تحت مبيّنة لك بالقيم
          الافتراضية جاهزة للتعديل. لو حذفت كل الصفوف وحفظت، قسم "برنامج
          الحفل" بالكامل يختفي من صفحة الدعوة.
        </p>
        <div className="flex flex-col gap-2">
          {(inv.schedule ?? []).map((item, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 bg-[#fdf8ee] border border-[#e5d9c3] rounded-lg p-2"
            >
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => moveScheduleItem(idx, -1)}
                  disabled={idx === 0}
                  className="text-xs text-[#8a7561] disabled:opacity-30 hover:text-[#D4AF37]"
                  title="تحريك لأعلى"
                >
                  ▲
                </button>
                <button
                  type="button"
                  onClick={() => moveScheduleItem(idx, 1)}
                  disabled={idx === (inv.schedule?.length ?? 0) - 1}
                  className="text-xs text-[#8a7561] disabled:opacity-30 hover:text-[#D4AF37]"
                  title="تحريك لأسفل"
                >
                  ▼
                </button>
              </div>
              <input
                className={inputClass}
                placeholder="النص (مثلاً: عقد القران)"
                value={item.label}
                onChange={(e) =>
                  setScheduleField(idx, "label", e.target.value)
                }
              />
              <input
                className={inputClass}
                placeholder="الوقت (مثلاً: ٧:٣٠ مساءً)"
                value={item.time}
                onChange={(e) =>
                  setScheduleField(idx, "time", e.target.value)
                }
              />
              <button
                type="button"
                onClick={() => removeScheduleItem(idx)}
                className="shrink-0 text-red-600 hover:text-red-800 text-sm px-2"
                title="حذف هذا العنصر"
              >
                حذف
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={addScheduleItem}
          className="self-start text-sm font-bold text-[#D4AF37] hover:underline"
        >
          + إضافة عنصر لبرنامج الحفل
        </button>
      </fieldset>

      {/* التصميم */}
      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          التصميم
        </legend>
        <Field label="لون التمييز (accentColor)">
          <div className="flex items-center gap-2">
            <ColorInput
              
              value={inv.accentColor}
              onChange={(e) => set("accentColor", e.target.value)}
              className="h-9 w-12 rounded border border-[#e5d9c3]"
            />
            <input
              className={inputClass}
              value={inv.accentColor}
              onChange={(e) => set("accentColor", e.target.value)}
            />
          </div>
        </Field>
        <Field
          label="الآية / النص الديني" {...fieldToggle("verse")}
          hint="يظهر أعلى الدعوة — كل سطر تكتبه يظهر بسطر مستقل بنفس الشكل"
        >
          <textarea
            className={inputClass}
            rows={6}
            value={inv.verse}
            onChange={(e) => set("verse", e.target.value)}
          />
        </Field>
      </fieldset>

      {/* صورة العرض بالصفحة الرئيسية */}
      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          صورة العرض (كرت الدعوة بالصفحة الرئيسية)
        </legend>

        <MediaUploadField
          label="صورة العرض (coverImage)"
          hint="هذي الصورة اللي تظهر بكرت الدعوة بالصفحة الرئيسية — منفصلة عن خلفية القسم الأول جوّا الدعوة. لو تركتها فاضية، يترجع تلقائياً لخلفية القسم الأول (heroBg) أو التدرج اللوني"
          accept="image/*"
          kind="image"
          value={inv.coverImage || ""}
          folder="cover-image"
          onChange={(url) => set("coverImage", url)}
        />

        <MediaUploadField
          label="صورة رابط الواتساب (1200×630)"
          hint="الصورة اللي تظهر لما ترسلين رابط الدعوة بواتساب أو أي تطبيق. ارفعيها بمقاس 1200×630 بكسل (عرض × ارتفاع). لو تركتيها فاضية، يستخدم الموقع صورة ثانية تلقائياً. بعد التغيير، لو الرابط انرسل قبل، أضيفي &v=2 بآخره أو حدّثي المعاينة من أداة فيسبوك (Scrape Again)."
          accept="image/*"
          kind="image"
          value={inv.textStyles?.["share-image"]?.imageUrl || ""}
          folder="share-image"
          onChange={(url) => setShareImage(url)}
        />

        <MediaUploadField
          label="صورة رابط الاستقبال (1200×630)"
          hint="الصورة اللي تظهر لما ترسلين رابط الاستقبال (فريق الاستقبال/الباب) بواتساب. ارفعيها بمقاس 1200×630. لو تركتيها فاضية يظهر الرابط بدون صورة. لو الرابط انرسل قبل وما تغيّرت الصورة، أضيفي &v=2 بآخره."
          accept="image/*"
          kind="image"
          value={inv.textStyles?.["door-share-image"]?.imageUrl || ""}
          folder="share-image"
          onChange={(url) => setDoorShareImage(url)}
        />
      </fieldset>

      {/* قالب "وصال" (باب متحرك) والوسائط */}
      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          قالب "وصال" والوسائط (اختياري)
        </legend>

        <div className="sm:col-span-2 flex flex-col gap-1.5 text-sm">
          <span className="font-bold text-[#2C1810]">نسخة القالب</span>
          <div className="flex flex-col sm:flex-row gap-3">
            <label
              className={`flex-1 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
                inv.templateType !== "wisal2" && inv.templateType !== "wisal3" && inv.templateType !== "wisal4" && inv.templateType !== "wisal5" && inv.templateType !== "wisal6"
                  ? "border-[#D4AF37] bg-[#fdf8ee]"
                  : "border-[#e5d9c3]"
              }`}
            >
              <input
                type="radio"
                name="templateVersion"
                className="mt-1 h-4 w-4 accent-[#D4AF37]"
                checked={
                  inv.templateType !== "wisal2" && inv.templateType !== "wisal3" && inv.templateType !== "wisal4" && inv.templateType !== "wisal5" && inv.templateType !== "wisal6"
                }
                onChange={() => set("templateType", undefined)}
              />
              <span className="text-sm">
                <span className="font-bold block">القالب 1 (الأصلي)</span>
                <span className="text-[#8a7561]">
                  نفس تصميم "وصال" الحالي بكل تعديلاته
                </span>
              </span>
            </label>
            <label
              className={`flex-1 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
                inv.templateType === "wisal2"
                  ? "border-[#D4AF37] bg-[#fdf8ee]"
                  : "border-[#e5d9c3]"
              }`}
            >
              <input
                type="radio"
                name="templateVersion"
                className="mt-1 h-4 w-4 accent-[#D4AF37]"
                checked={inv.templateType === "wisal2"}
                onChange={() => set("templateType", "wisal2")}
              />
              <span className="text-sm">
                <span className="font-bold block">القالب 2 (نسخة جديدة)</span>
                <span className="text-[#8a7561]">
                  نسخة مستقلة بنفس الشكل حالياً — تقدرين تطلبين تعديلات
                  عليها لحالها بدون ما تأثر على القالب 1
                </span>
              </span>
            </label>
            <label
              className={`flex-1 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
                inv.templateType === "wisal3"
                  ? "border-[#D4AF37] bg-[#fdf8ee]"
                  : "border-[#e5d9c3]"
              }`}
            >
              <input
                type="radio"
                name="templateVersion"
                className="mt-1 h-4 w-4 accent-[#D4AF37]"
                checked={inv.templateType === "wisal3"}
                onChange={() => set("templateType", "wisal3")}
              />
              <span className="text-sm">
                <span className="font-bold block">القالب 3 (نسخة جديدة)</span>
                <span className="text-[#8a7561]">
                  نسخة مستقلة ثالثة بنفس الشكل حالياً — تقدرين تطلبين
                  تعديلات عليها لحالها بدون ما تأثر على القالبين 1 و2
                </span>
              </span>
            </label>
            {inv.templateType === "wisal4" && (
            <label
              className={`flex-1 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
                inv.templateType === "wisal4"
                  ? "border-[#D4AF37] bg-[#fdf8ee]"
                  : "border-[#e5d9c3]"
              }`}
            >
              <input
                type="radio"
                name="templateVersion"
                className="mt-1 h-4 w-4 accent-[#D4AF37]"
                checked={inv.templateType === "wisal4"}
                onChange={() => set("templateType", "wisal4")}
              />
              <span className="text-sm">
                <span className="font-bold block">القالب 4 (زجاج)</span>
                <span className="text-[#8a7561]">
                  لوقو بزجاج ناعم، ضغطة تشق الشاشة نصين، وشريط أيقونات زجاجي (صوت، موقع، تأكيد حضور، تواصل)
                </span>
              </span>
            </label>
            )}
            {inv.templateType === "wisal5" && (
            <label
              className={`flex-1 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
                inv.templateType === "wisal5"
                  ? "border-[#D4AF37] bg-[#fdf8ee]"
                  : "border-[#e5d9c3]"
              }`}
            >
              <input
                type="radio"
                name="templateVersion"
                className="mt-1 h-4 w-4 accent-[#D4AF37]"
                checked={inv.templateType === "wisal5"}
                onChange={() => set("templateType", "wisal5")}
              />
              <span className="text-sm">
                <span className="font-bold block">القالب 5 (زجاج — خلفية تتحرك مع السكرول)</span>
                <span className="text-[#8a7561]">
                  نفس القالب 4 لكن الخلفية صورة طويلة وحدة تتحرك مع السكرول (مقاس مقترح 1080×7200)
                </span>
              </span>
            </label>
            )}
            <label
              className={`flex-1 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
                inv.templateType === "wisal6" ? "border-[#D4AF37] bg-[#fdf8ee]" : "border-[#e5d9c3]"
              }`}
            >
              <input
                type="radio"
                name="templateVersion"
                className="mt-1 h-4 w-4 accent-[#D4AF37]"
                checked={inv.templateType === "wisal6"}
                onChange={() => set("templateType", "wisal6")}
              />
              <span className="text-sm">
                <span className="font-bold block">القالب 6 (ظرف بختم شمعي + كروت زجاجية)</span>
                <span className="text-[#8a7561]">
                  ظرف ينفتح بلمسة، كروت زجاجية بألوان بيج وذهبي، شريط سفلي، وأقسام «الهدايا والحصالة» و«تواصلوا معنا»
                </span>
              </span>
            </label>
          </div>

          {(inv.templateType === "wisal4" || inv.templateType === "wisal5" || inv.templateType === "wisal6") && (
            <div className="rounded-lg border border-[#e5d9c3] px-4 py-3 text-sm">
              <span className="font-bold text-[#2C1810] block mb-2">وحدات العد التنازلي (القالب الزجاجي)</span>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {([
                  ["d", "أيام"],
                  ["h", "ساعات"],
                  ["m", "دقائق"],
                  ["s", "ثواني"],
                ] as const).map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#D4AF37]"
                      checked={!(inv.textStyles as any)?.[`glass-count-off-${k}`]?.hidden}
                      onChange={(e) =>
                        setInv((prev) => {
                          const ps: any = prev.textStyles || {}
                          return { ...prev, textStyles: { ...ps, [`glass-count-off-${k}`]: { ...(ps[`glass-count-off-${k}`] || {}), hidden: !e.target.checked } } }
                        })
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          )}

          {(inv.templateType === "wisal4" || inv.templateType === "wisal5" || inv.templateType === "wisal6") && (
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-bold text-[#2C1810]">رقم التواصل (أيقونة «تواصل» بالقالب 4)</span>
              <input
                type="text"
                dir="ltr"
                placeholder="مثال: 9647701234567 (بدون + وبدون مسافات)"
                className="rounded-lg border border-[#e5d9c3] px-3 py-2"
                value={(inv.textStyles as any)?.["contact-phone"]?.text || ""}
                onChange={(e) =>
                  setInv((prev) => {
                    const ps: any = prev.textStyles || {}
                    return { ...prev, textStyles: { ...ps, "contact-phone": { ...(ps["contact-phone"] || {}), text: e.target.value || undefined } } }
                  })
                }
              />
              <span className="text-[#8a7561]">يفتح محادثة واتساب مع الرقم. لو فاضي ما تظهر أيقونة «تواصل» للضيوف.</span>
            </label>
          )}

          {(effectiveOpenStyle(inv) === "door2" || effectiveOpenStyle(inv) === "door3") && (
            <MediaUploadField
              label="صوت دقّة الباب (knockSoundUrl)"
              hint='خاص بالقالب 2/3 — يشتغل مع كل ضغطة من الثلاث ضغطات لفتح الباب. لو تركتيه فاضي، يستخدم صوت "طق" افتراضي تلقائي بدون ما ترفعين شي'
              accept="audio/*"
              kind="audio"
              value={inv.knockSoundUrl || ""}
              folder="knock-sound"
              onChange={(url) => set("knockSoundUrl", url)}
            />
          )}
        </div>

        <MediaUploadField
          label="فيديو الفتح (introVideo)"
          hint="الفيديو اللي يشتغل لما تنفتح الدعوة. لو حذفته يرجع الفيديو الافتراضي"
          accept="video/*"
          kind="video"
          value={inv.introVideo || ""}
          folder="intro-video"
          fallback="/videos/intro-poster.jpg"
          onChange={(url) => set("introVideo", url)}
        />

        {(inv.templateType as string) === "wisal6" && (
          <label className="sm:col-span-2 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border border-[#e5d9c3]">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[#D4AF37]"
              checked={!!(inv.textStyles as any)?.["open-curtain"]?.hidden}
              onChange={(e) =>
                setInv((prev: any) => {
                  const st: any = { ...(prev.textStyles || {}) }
                  if (e.target.checked) st["open-curtain"] = { ...(st["open-curtain"] || {}), hidden: true }
                  else delete st["open-curtain"]
                  return { ...prev, textStyles: st }
                })
              }
            />
            <span className="text-sm">
              <span className="font-bold block">🎭 افتتاحية الستارة (بدل الظرف)</span>
              <span className="text-[#8a7561]">ستارة مخمل بفيونكة ذهبية وحمامتين تسحبان الشريط فتنفتح الستارة. بالقالب 6 فقط.</span>
            </span>
          </label>
        )}

        <IntroDurationField inv={inv} setInv={setInv as any} />

        <label className="sm:col-span-2 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border border-[#e5d9c3]">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-[#D4AF37]"
            checked={!!(inv.textStyles as any)?.["intro-sound"]?.hidden}
            onChange={(e) => setFlagStyle("intro-sound", e.target.checked)}
          />
          <span className="text-sm">
            <span className="font-bold block">🔊 تشغيل صوت فيديو الفتح</span>
            <span className="text-[#8a7561]">لو فعّلتيه: الفيديو يشتغل بصوته ويكمل لين يخلص (بدون القطع عند 5 ثواني)، وبعدها تبدأ الموسيقى الأصلية للدعوة. لو طفيتيه (الافتراضي): الفيديو صامت والموسيقى تبدأ من أول ضغطة.</span>
          </span>
        </label>

        <div className="sm:col-span-2 rounded-lg px-4 py-3 border border-[#e5d9c3]">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[#D4AF37]"
              checked={!!(inv.textStyles as any)?.["auto-scroll"]?.hidden}
              onChange={(e) =>
                setInv((prev) => {
                  const st: any = { ...(prev.textStyles || {}) }
                  if (e.target.checked) st["auto-scroll"] = { ...(st["auto-scroll"] || {}), hidden: true }
                  else delete st["auto-scroll"]
                  return { ...prev, textStyles: st }
                })
              }
            />
            <span className="text-sm">
              <span className="font-bold block">⏬ تمرير تلقائي للدعوة</span>
              <span className="text-[#8a7561]">بعد ما تنفتح الدعوة تنزل لحالها بالسرعة اللي تحددينها تحت، بدون أي زر للضيف. إذا لمس الشاشة يتوقف، ويكمل لحاله بعد 4 ثواني من السكون.</span>
            </span>
          </label>
          {!!(inv.textStyles as any)?.["auto-scroll"]?.hidden && (
            <div className="mt-3 flex items-center gap-3 text-xs">
              <span>🐢 السرعة:</span>
              <input
                type="range"
                min={10}
                max={200}
                step={5}
                value={Number((inv.textStyles as any)["auto-scroll"].speedPx) || 40}
                onChange={(e) =>
                  setInv((prev) => ({
                    ...prev,
                    textStyles: { ...(prev.textStyles || {}), "auto-scroll": { ...((prev.textStyles as any)?.["auto-scroll"] || {}), hidden: true, speedPx: Number(e.target.value) } } as any,
                  }))
                }
              />
              <span>{Number((inv.textStyles as any)["auto-scroll"].speedPx) || 40}</span>
            </div>
          )}
        </div>

        <HeroBackgroundField
          label='صورة أو مقطع شاشة "اضغط لفتح الدعوة"'
          hint='الصورة أو المقطع اللي يظهر بالبداية خلف "اضغط لفتح الدعوة" قبل ما يضغط الضيف — ارفع أي وحدة منهم وبتنحط تلقائياً'
          inputId="upload-door-start-media"
          fallback="/videos/intro-poster.jpg"
          imageFolder="door-start-image"
          videoFolder="door-start-video"
          heroBg={inv.textStyles?.["door-screen-bg"]?.imageUrl || ""}
          doorBgVideo={inv.textStyles?.["door-screen-bg"]?.videoUrl || ""}
          onChangeHeroBg={(url) => setDoorScreenBg({ imageUrl: url || undefined })}
          onChangeDoorBgVideo={(url) => setDoorScreenBg({ videoUrl: url || undefined })}
        />

        <HeroBackgroundField
          heroBg={inv.heroBg || ""}
          doorBgVideo={inv.doorBgVideo || ""}
          onChangeHeroBg={(url) => set("heroBg", url)}
          onChangeDoorBgVideo={(url) => set("doorBgVideo", url)}
        />

        <label className="sm:col-span-2 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border border-[#e5d9c3]">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-[#D4AF37]"
            checked={!(inv.textStyles as any)?.["door-video-loop"]?.hidden}
            onChange={(e) =>
              setInv((prev) => {
                const st: any = { ...(prev.textStyles || {}) }
                if (e.target.checked) delete st["door-video-loop"]
                else st["door-video-loop"] = { hidden: true }
                return { ...prev, textStyles: st }
              })
            }
          />
          <span className="flex flex-col gap-0.5 text-sm">
            <span className="font-bold text-[#2C1810]">Loop — إعادة فيديو القسم الأول باستمرار</span>
            <span className="text-xs text-[#8a7561]">
              مفعّلة: الفيديو يعيد نفسه بدون توقف. لو شلتي الصح: يشتغل مرة وحدة ويتوقف عند آخر لقطة.
            </span>
          </span>
        </label>

        <div className="sm:col-span-2 flex flex-col gap-1.5 text-sm">
          <span className="font-bold text-[#2C1810]">
            شكل شاشة "اضغط لفتح الدعوة"
          </span>
          <div className="flex flex-col sm:flex-row gap-3">
            <label
              className={`flex-1 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
                (inv.doorStyle || "video") === "video"
                  ? "border-[#D4AF37] bg-[#fdf8ee]"
                  : "border-[#e5d9c3]"
              }`}
            >
              <input
                type="radio"
                name="doorStyle"
                className="mt-1 h-4 w-4 accent-[#D4AF37]"
                checked={(inv.doorStyle || "video") === "video"}
                onChange={() => set("doorStyle", "video")}
              />
              <span className="text-sm">
                <span className="font-bold block">فيديو (افتراضي)</span>
                <span className="text-[#8a7561]">
                  خلفية فيديو/صورة مع نص خافت "اضغط لفتح الدعوة" أسفل
                  الشاشة
                </span>
              </span>
            </label>
            <label
              className={`flex-1 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
                inv.doorStyle === "card"
                  ? "border-[#D4AF37] bg-[#fdf8ee]"
                  : "border-[#e5d9c3]"
              }`}
            >
              <input
                type="radio"
                name="doorStyle"
                className="mt-1 h-4 w-4 accent-[#D4AF37]"
                checked={inv.doorStyle === "card"}
                onChange={() => set("doorStyle", "card")}
              />
              <span className="text-sm">
                <span className="font-bold block">بطاقة</span>
                <span className="text-[#8a7561]">
                  بطاقة بإطار ذهبي بالنص "دعوة زفاف" واسم العروسين، فوق نفس
                  الخلفية
                </span>
              </span>
            </label>
          </div>

          {inv.doorStyle === "card" && (
            <div className="mt-2 flex flex-col sm:flex-row gap-3">
              <label className="flex-1 flex flex-col gap-1.5 text-sm">
                <span className="font-bold text-[#2C1810]">
                  نص عنوان البطاقة
                </span>
                <input
                  type="text"
                  className="rounded-lg border border-[#e5d9c3] px-3 py-2 text-sm"
                  placeholder="دعوة زفاف"
                  value={inv.textStyles?.["door-card-title"]?.text ?? ""}
                  onChange={(e) => setTextStyleText("door-card-title", e.target.value, true)}
                />
              </label>
              <label className="flex-1 flex flex-col gap-1.5 text-sm">
                <span className="font-bold text-[#2C1810]">
                  نص زر الفتح
                </span>
                <input
                  type="text"
                  className="rounded-lg border border-[#e5d9c3] px-3 py-2 text-sm"
                  placeholder="اضغط لفتح الباب"
                  value={inv.textStyles?.["door-card-tap-hint"]?.text ?? ""}
                  onChange={(e) => setTextStyleText("door-card-tap-hint", e.target.value)}
                />
              </label>
            </div>
          )}
        </div>

        {(() => {
          const pc = petalsConfig(inv)
          const setPetals = (patch: Record<string, any>) =>
            setInv((prev) => {
              const ps: any = prev.textStyles || {}
              return { ...prev, textStyles: { ...ps, "petals-fx": { ...(ps["petals-fx"] || {}), ...patch } } }
            })
          return (
            <fieldset className="sm:col-span-2 rounded-xl border border-[#e5d9c3] bg-white p-4 space-y-3">
              <legend className="px-2 text-sm font-bold text-[#2C1810]">🦋 فراشات متوهجة (تطير فوق الدعوة)</legend>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={pc.on} onChange={(e) => setPetals({ hidden: e.target.checked })} />
                <span className="font-bold">تشغيل</span>
              </label>
              {pc.on && (
                <>
                  <MediaUploadField
                    label="مقطع خلفيته سوداء (اختياري)"
                    hint="ارفعي أي مقطع فراشات أو شرارات أو ضوء خلفيته سوداء تماماً، والأسود يختفي ويبقى الشكل فوق الدعوة. لو حذفتيه ترجع الفراشات الافتراضية. يفضّل مقطع قصير وخفيف ويتكرر بدون قطع."
                    accept="video/*"
                    kind="video"
                    value={(inv.textStyles?.["petals-fx"] as any)?.videoUrl || ""}
                    folder="petals-video"
                    onChange={(url) => setPetals({ videoUrl: url })}
                  />
                  <div className="text-sm">
                    <div className="font-bold mb-1.5">لون الفراشات</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ColorInput
                        
                        value={pc.color || "#ffffff"}
                        onChange={(e) => setPetals({ text: e.target.value })}
                        className="w-9 h-9 rounded-full border border-[#e5d9c3] p-0 bg-transparent cursor-pointer"
                      />
                      <button type="button" className="px-3 py-1.5 rounded-full text-xs border border-[#e5d9c3]"
                        onClick={() => setPetals({ text: "" })}>⚪ لون المقطع الأصلي</button>
                      <span className="text-[11px] text-[#8a7561]">{pc.color ? "لون مخصص" : "الأصلي من المقطع"}</span>
                    </div>
                  </div>
                  <div className="text-sm">
                    <div className="font-bold mb-1.5">وين تظهر الفراشات</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {PETAL_STAGES.map((o) => (
                        <label key={o.id} className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pc.stages.includes(o.id)}
                            onChange={(e) =>
                              setPetals({
                                stages: e.target.checked
                                  ? PETAL_STAGES.map((x) => x.id).filter((id) => id === o.id || pc.stages.includes(id))
                                  : pc.stages.filter((id) => id !== o.id),
                              })
                            }
                          />
                          {o.label}
                        </label>
                      ))}
                    </div>
                    <div className="text-[11px] text-[#8a7561] mt-1">يتغير بحسب مكان الزائر: شاشة الضغط، ثم فيديو الفتح، ثم القسم الأول، ثم باقي الصفحة عند التمرير.</div>
                  </div>
                  <label className="block text-sm">
                    <span className="font-bold">شفافية المقطع: {pc.opacity}%</span>
                    <input type="range" min={5} max={100} step={5} value={pc.opacity}
                      onChange={(e) => setPetals({ opacity: Number(e.target.value) })} className="w-full" />
                    <span className="flex justify-between text-[11px] text-[#8a7561]"><span>شفاف جداً</span><span>كامل 100%</span></span>
                  </label>
                  <label className="block text-sm">
                    <span className="font-bold">نعومة الدخول: {pc.fade === 0 ? "فوري" : `${pc.fade} ثانية`}</span>
                    <input type="range" min={0} max={8} step={0.5} value={pc.fade}
                      onChange={(e) => setPetals({ fade: Number(e.target.value) })} className="w-full" />
                    <span className="flex justify-between text-[11px] text-[#8a7561]"><span>فوري</span><span>تظهر تدريجياً خلال هالمدة</span><span>8 ثواني</span></span>
                  </label>
                  <label className="block text-sm">
                    <span className="font-bold">تأخير البداية: {pc.delay === 0 ? "بدون" : `${pc.delay} ثانية`}</span>
                    <input type="range" min={0} max={15} step={0.5} value={pc.delay}
                      onChange={(e) => setPetals({ delay: Number(e.target.value) })} className="w-full" />
                    <span className="text-[11px] text-[#8a7561]">كم ثانية تنتظر بعد ما توصل المرحلة قبل ما تبدأ الفراشات تظهر.</span>
                  </label>
                  <label className="block text-sm">
                    <span className="font-bold">السرعة: {pc.speed}%</span>
                    <input type="range" min={10} max={300} step={5} value={pc.speed}
                      onChange={(e) => setPetals({ size: Number(e.target.value) })} className="w-full" />
                    <span className="flex justify-between text-[11px] text-[#8a7561]"><span>بطيء</span><span>عادي 100%</span><span>سريع</span></span>
                    <span className="text-[11px] text-[#8a7561]">لو بطّأتيه، الحركة تنمزج بين الفريمات فتبقى سلسة بدون تقطيع.</span>
                  </label>
                </>
              )}
            </fieldset>
          )
        })()}
        <label className="sm:col-span-2 flex flex-col gap-1.5 text-sm">
          <span className="font-bold text-[#2C1810]">🚪 طريقة الفتح</span>
          <select
            className="rounded-lg border border-[#e5d9c3] px-3 py-2 bg-white"
            value={effectiveOpenStyle(inv)}
            onChange={(e) =>
              setInv((prev) => {
                const ps: any = prev.textStyles || {}
                return { ...prev, textStyles: { ...ps, "open-style": { ...(ps["open-style"] || {}), text: e.target.value } } }
              })
            }
          >
            {OPEN_STYLE_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}{o.id === nativeOpenStyle(inv.templateType) ? " — الأصلي للقالب" : ""}
              </option>
            ))}
          </select>
          <span className="text-[#8a7561]">يغيّر طريقة الفتح فقط وباقي القالب يبقى نفسه، ويشتغل مع أي قالب. صور وفيديوهات الباب تحطينها بحقول الباب أدناه. طريقة الفتح تظهر بالرابط الحقيقي والمعاينة، مو بالتصميم المباشر.</span>
        </label>

        <div className="sm:col-span-2 rounded-lg border border-[#e5d9c3] p-4 flex flex-col gap-3">
          <div className="font-bold text-sm">⬇️ سهم «مرر للأسفل» (القسم الأول)</div>
          <MediaUploadField
            label="سهم مخصص بصورة (اختياري)"
            hint="صورة PNG شفافة الخلفية، مربعة 128×128 بكسل (الحد الأدنى 96×96). تنزل وتصعد بحركة مستمرة، وحجمها وحركتها تعدّلينها من التصميم المباشر. فاضي = السهم الافتراضي (شيفرون رفيع بلون الذهبي، يتلوّن ويتكبّر من التصميم المباشر)."
            accept="image/png,image/*"
            kind="image"
            value={inv.textStyles?.["scroll-arrow-img"]?.imageUrl || ""}
            folder="arrows"
            onChange={(url) =>
              setInv((prev) => {
                const ps: any = prev.textStyles || {}
                return { ...prev, textStyles: { ...ps, "scroll-arrow-img": { ...(ps["scroll-arrow-img"] || {}), imageUrl: url } } }
              })
            }
          />
          <span className="text-xs text-[#8a7561]">حجم السهم ومدى نزوله وسرعته وموضعه كلها من «التصميم المباشر»: اضغطي على السهم داخل الدعوة.</span>
        </div>

        <label
          className={`sm:col-span-2 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
            inv.textStyles?.["start-screen-removed"]?.hidden
              ? "border-[#D4AF37] bg-[#fdf8ee]"
              : "border-[#e5d9c3]"
          }`}
        >
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-[#D4AF37]"
            checked={!!inv.textStyles?.["start-screen-removed"]?.hidden}
            onChange={(e) => setStartScreenRemoved(e.target.checked)}
          />
          <span className="text-sm">
            <span className="font-bold block">حذف شاشة البداية</span>
            <span className="text-[#8a7561]">
              ما تظهر شاشة "اضغط لفتح الدعوة" (ولا الدقّات الثلاث بالقالبين 2
              و3)، وفيديو الفتح يشتغل تلقائياً أول ما تنفتح الدعوة. ولو فعّلتي
              معها «حذف الفتح» تبدأ الدعوة مباشرة على القسم الأول.
            </span>
          </span>
        </label>

        <label
          className={`sm:col-span-2 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
            inv.textStyles?.["intro-removed"]?.hidden
              ? "border-[#D4AF37] bg-[#fdf8ee]"
              : "border-[#e5d9c3]"
          }`}
        >
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-[#D4AF37]"
            checked={!!inv.textStyles?.["intro-removed"]?.hidden}
            onChange={(e) => setIntroRemoved(e.target.checked)}
          />
          <span className="text-sm">
            <span className="font-bold block">حذف الفتح</span>
            <span className="text-[#8a7561]">
              تبدأ الدعوة بشاشة "اضغط لفتح الدعوة"، ولما الضيف يضغط
              يتخطى المقطع/حركة الفتح ويوصل للقسم الأول مباشرة، بدون لمعة
              أو وميض أو تلاشي.
            </span>
          </span>
        </label>

        <label className="sm:col-span-2 flex flex-col gap-1.5 text-sm">
          <span className="font-bold text-[#2C1810]">عنوان معاينة الرابط (العنوان الأزرق عند إرسال الدعوة)</span>
          <input
            type="text"
            maxLength={80}
            placeholder="مثال: يسعدنا حضوركم"
            className="rounded-lg border border-[#e5d9c3] px-3 py-2"
            value={(inv.textStyles as any)?.["share-title"]?.text || ""}
            onChange={(e) =>
              setInv((prev) => {
                const prevStyles: any = prev.textStyles || {}
                return {
                  ...prev,
                  textStyles: {
                    ...prevStyles,
                    "share-title": { ...(prevStyles["share-title"] || {}), text: e.target.value || undefined },
                  },
                }
              })
            }
          />
          <span className="text-[#8a7561]">
            يظهر كعنوان لما ترسلين الرابط بواتساب وغيره، ومستقل عن اسم الدعوة بالموقع. لو تركتيه فاضي يطلع العنوان الافتراضي.
          </span>
        </label>

        <label
          className={`sm:col-span-2 flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border ${
            inv.skipIntroVideo
              ? "border-[#D4AF37] bg-[#fdf8ee]"
              : "border-[#e5d9c3]"
          }`}
        >
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-[#D4AF37]"
            checked={!!inv.skipIntroVideo}
            onChange={(e) => set("skipIntroVideo", e.target.checked)}
          />
          <span className="text-sm">
            <span className="font-bold block">تخطي فيديو الفتح</span>
            <span className="text-[#8a7561]">
              لو مفعّل، فيديو/حركة الفتح ما تشتغل أبداً (حتى لو «حذف الفتح»
              مطفأ). أطفئيه عشان يشتغل فيديو الفتح.
            </span>
          </span>
        </label>


        <div
          className={`sm:col-span-2 rounded-lg px-4 py-3 border ${
            inv.flashEnabled !== false
              ? "border-[#D4AF37] bg-[#fdf8ee]"
              : "border-[#e5d9c3]"
          }`}
        >
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[#D4AF37]"
              checked={inv.flashEnabled !== false}
              onChange={(e) => set("flashEnabled", e.target.checked)}
            />
            <span className="text-sm">
              <span className="font-bold block">اللمعة عند فتح الدعوة</span>
              <span className="text-[#8a7561]">
                وميض ضوئي يظهر لحظة اكتمال فتح الدعوة. شيل التفعيل لإطفائها.
              </span>
            </span>
          </label>
          {inv.flashEnabled !== false && (
            <div className="mt-3 flex flex-wrap items-center gap-3 pr-7">
              <span className="text-sm font-bold">لون اللمعة</span>
              <ColorInput
                
                className="h-9 w-14 cursor-pointer rounded border border-[#e5d9c3] bg-white p-0.5"
                value={/^#[0-9a-fA-F]{6}$/.test(inv.flashColor || "") ? inv.flashColor : "#D4AF37"}
                onChange={(e) => set("flashColor", e.target.value)}
              />
              <button
                type="button"
                className="rounded-lg border border-[#e5d9c3] px-3 py-1.5 text-xs text-[#8a7561] hover:bg-white"
                onClick={() => set("flashColor", "")}
              >
                رجوع للذهبي
              </button>
              <span className="text-xs text-[#8a7561]">
                {inv.flashColor ? inv.flashColor : "ذهبي (الافتراضي)"}
              </span>
            </div>
          )}
        </div>

        <MediaUploadField
          label="المقطع الموسيقى (musicUrl)"
          hint="يشتغل تلقائياً بالخلفية أثناء تصفح الضيف للدعوة. تقدرين ترفعين فيديو: يتحول لصوت MP3 بجهازك والفيديو ما ينرفع ولا ياخذ مساحة."
          accept="audio/*,video/*"
          videoToAudio
          kind="audio"
          value={inv.musicUrl || ""}
          folder="music"
          fallback="/music/background.mp3"
          onChange={(url) => set("musicUrl", url)}
        />
        <label className="flex items-center gap-2 text-sm cursor-pointer rounded-lg border border-[#e5d9c3] bg-white px-3 py-2">
          <input
            type="checkbox"
            checked={!!(inv.textStyles as any)?.["music-off"]?.hidden}
            onChange={(e) =>
              setInv((prev) => {
                const ps: any = prev.textStyles || {}
                return { ...prev, textStyles: { ...ps, "music-off": { ...(ps["music-off"] || {}), hidden: e.target.checked } } }
              })
            }
          />
          <span className="font-bold text-[#2C1810]">🔇 بدون صوت</span>
          <span className="text-[#8a7561]">الدعوة بدون موسيقى نهائياً (يختفي زر الصوت أيضاً)</span>
        </label>
      </fieldset>

      {/* تأكيد الحضور — كل شي يخصه بمكان واحد */}
      <fieldset className="grid grid-cols-1 gap-3">
        <legend className="text-sm font-bold text-[#D4AF37] mb-1">
          ✅ تأكيد الحضور (الشيت + الباركود + المرافقين)
        </legend>

        <div className="text-xs font-bold text-[#8a7561]">٠) شكل القسم بالدعوة</div>
        <div className="rounded-lg px-4 py-3 border border-[#e5d9c3] flex flex-col gap-3">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[#D4AF37]"
              checked={!inv.textStyles?.["rsvp-attend"]?.hidden}
              onChange={(e) => setFlagStyle("rsvp-attend", !e.target.checked)}
            />
            <span className="text-sm">
              <span className="font-bold block">تأكيد الحضور (نعم / لا + المرافقين + الباركود)</span>
              <span className="text-[#8a7561]">لو طفيتيه يتحول القسم إلى «رسالة للعروسين»: عنوان + خانة الاسم + الرسالة، بدون أسئلة حضور وبدون مرافقين وبدون باركود.</span>
            </span>
          </label>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[#D4AF37]"
              checked={!inv.textStyles?.["rsvp-note"]?.hidden}
              onChange={(e) => setFlagStyle("rsvp-note", !e.target.checked)}
            />
            <span className="text-sm">
              <span className="font-bold block">خانة «كلمة للعروسين» (الرسالة)</span>
              <span className="text-[#8a7561]">طفيها لو تبين الاسم بس بدون رسالة. إذا طفيتي الخيارين، يبقى العنوان وخانة الاسم وزر الإرسال.</span>
            </span>
          </label>
          {!inv.textStyles?.["rsvp-note"]?.hidden && (
            <div className="mt-2 rounded-lg border border-[#e5d9c3] px-3 py-2 text-xs flex flex-col gap-2">
              <div className="font-bold">✏️ كلمات خانة الرسالة (تقدرين تشيلين «للعروسين»)</div>
              {([
                ["rsvp-note-label", "العنوان فوق الخانة", "كلمة للعروسين 💌"],
                ["rsvp-note-ph", "النص داخل الخانة", !!inv.textStyles?.["rsvp-attend"]?.hidden ? "اكتب رسالتك للعروسين" : "اكتب تهنئتك للعروسين..."],
              ] as const).map(([key, label, def]) => (
                <label key={key} className="flex items-center gap-2">
                  <span className="w-28 shrink-0">{label}</span>
                  <input
                    type="text"
                    maxLength={60}
                    placeholder={def}
                    value={(inv.textStyles as any)?.[key]?.text ?? ""}
                    onChange={(e) =>
                      setInv((prev: any) => {
                        const st: any = { ...(prev.textStyles || {}) }
                        if (e.target.value === "") delete st[key]
                        else st[key] = { ...(st[key] || {}), text: e.target.value }
                        return { ...prev, textStyles: st }
                      })
                    }
                    className="flex-1 rounded border border-[#e5d9c3] px-2 py-1"
                  />
                </label>
              ))}
              <button
                type="button"
                className="self-start rounded-full border border-[#D4AF37] bg-[#D4AF37]/20 px-3 py-1"
                onClick={() =>
                  setInv((prev: any) => ({
                    ...prev,
                    textStyles: {
                      ...(prev.textStyles || {}),
                      "rsvp-note-label": { ...((prev.textStyles as any)?.["rsvp-note-label"] || {}), text: "كلمتك 💌" },
                      "rsvp-note-ph": { ...((prev.textStyles as any)?.["rsvp-note-ph"] || {}), text: "اكتب تهنئتك..." },
                    },
                  }))
                }
              >
                شيل كلمة «للعروسين» من الاثنين
              </button>
              <span className="text-[#8a7561]">اتركي الخانة فاضية لترجع للنص الافتراضي.</span>
            </div>
          )}
          {inv.textStyles?.["rsvp-attend"]?.hidden && isQrEnabled(inv) && (
            <span className="text-xs text-[#b45309]">⚠️ الباركود مفعّل بهذي الدعوة، لكن ما راح يطلع باركود ما دام تأكيد الحضور مطفي.</span>
          )}
        </div>

        <div className="text-xs font-bold text-[#8a7561]">١) شيت الردود</div>
        {creatingSheet && (
          <div className="flex items-center gap-2 text-sm text-[#8a7561] bg-[#fdf8ee] border border-[#e5d9c3] rounded-lg px-4 py-3">
            <span className="animate-spin">🪄</span>
            <span>جارٍ إنشاء شيت تأكيدات الحضور تلقائياً لهذي الدعوة...</span>
          </div>
        )}

        {!creatingSheet && resolveSheetLink(inv) && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#eafaf1] border border-[#1a7f4b]/30 rounded-lg px-4 py-3">
            <a
              href={resolveSheetLink(inv)!}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-bold text-[#1a7f4b] hover:underline"
            >
              📊 فتح شيت تأكيدات الحضور — انسوّى تلقائياً لهذي الدعوة
            </a>
            <button
              type="button"
              onClick={handleCreateSheet}
              className="text-xs font-bold text-[#8a7561] hover:text-[#2C1810]"
            >
              🔄 إنشاء شيت جديد بدله (يوجد جدول مربوط)
            </button>
          </div>
        )}

        {!creatingSheet && !resolveSheetLink(inv) && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
              <p className="text-sm text-amber-800 flex-1 min-w-[200px]">
                {sheetError ||
                  "ما أكو شيت تأكيدات حضور مربوط بهذي الدعوة بعد."}
              </p>
              <button
                type="button"
                onClick={handleCreateSheet}
                className="px-4 py-1.5 rounded-full text-xs font-bold bg-[#D4AF37] text-[#2C1810] shrink-0"
              >
                🪄 إنشاء شيت تلقائياً
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowManualSheet((prev) => !prev)}
          className="text-xs text-[#8a7561] hover:text-[#2C1810] w-fit"
        >
          {showManualSheet ? "إخفاء" : "أو اربط شيت موجود يدوياً"}
        </button>

        {showManualSheet && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#fdf8ee] border border-[#e5d9c3] rounded-lg p-4">
            <Field
              label="معرّف الشيت (sheetId)"
              hint="بدونه تبقى الدعوة معاينة محلية فقط، بدون إرسال RSVP حقيقي"
            >
              <input
                className={inputClass}
                value={inv.sheetId || ""}
                onChange={(e) => set("sheetId", e.target.value)}
                dir="ltr"
              />
            </Field>
            <Field label="رابط الشيت (sheetUrl)">
              <input
                className={inputClass}
                value={inv.sheetUrl || ""}
                onChange={(e) => set("sheetUrl", e.target.value)}
                dir="ltr"
              />
            </Field>
          </div>
        )}

        <div className="text-xs font-bold text-[#8a7561] mt-2">٢) المرافقين</div>
        <div className="rounded-lg px-4 py-3 border border-[#e5d9c3] flex flex-col gap-3">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[#D4AF37]"
              checked={!inv.textStyles?.["rsvp-companions"]?.hidden}
              onChange={(e) => setCompanionsOpt({ hidden: !e.target.checked })}
            />
            <span className="text-sm">
              <span className="font-bold block">إضافة مرافقين</span>
              <span className="text-[#8a7561]">لو مفعّلة تطلع خانة «عدد المرافقين» بنموذج تأكيد الحضور. لو مطفية يُسجَّل الضيف بدون مرافقين.</span>
            </span>
          </label>
          {!inv.textStyles?.["rsvp-companions"]?.hidden && (
            <label className="flex items-center gap-3 text-sm">
              <span className="font-bold">أقصى عدد للمرافقين</span>
              <input
                type="number"
                min={0}
                max={20}
                placeholder="بدون حد (20)"
                className="w-28 rounded-lg border border-[#e5d9c3] px-3 py-1.5"
                value={inv.textStyles?.["rsvp-companions"]?.max ?? ""}
                onChange={(e) =>
                  setCompanionsOpt({
                    max: e.target.value === "" ? undefined : Math.max(0, Math.min(20, Number(e.target.value))),
                  })
                }
              />
            </label>
          )}
        </div>


        <div className="text-xs font-bold text-[#8a7561] mt-2">٣) الباركود</div>
        <label className="flex items-start gap-3 rounded-lg px-4 py-3 cursor-pointer border border-[#e5d9c3]">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-[#D4AF37]"
            checked={!!inv.textStyles?.["qr-checkin"]?.hidden}
            onChange={(e) => setQrCheckin(e.target.checked)}
          />
          <span className="text-sm">
            <span className="font-bold block">إضافة باركود الحضور</span>
            <span className="text-[#8a7561]">
              لما الضيف يأكد حضوره (نعم) يطلع له باركود باسمه يحفظه ويبرزه عند الاستقبال. بعد الحفظ، من «المزيد» بالقائمة تطلعين رابط الاستقبال للموظفين وقائمة الحضور.
            </span>
          </span>
        </label>
        {inv.textStyles?.["qr-checkin"]?.hidden && (
          <label className="flex items-center gap-3 text-sm px-1">
            <span className="font-bold">أقصى عدد للباركودات</span>
            <input
              type="number"
              min={1}
              max={3000}
              placeholder="بدون حد"
              className="w-28 rounded-lg border border-[#e5d9c3] px-3 py-1.5"
              value={inv.textStyles?.["qr-checkin"]?.max ?? ""}
              onChange={(e) =>
                setInv((prev) => {
                  const prevStyles = prev.textStyles || {}
                  const v = e.target.value === "" ? undefined : Math.max(1, Math.min(3000, Number(e.target.value)))
                  return {
                    ...prev,
                    textStyles: { ...prevStyles, "qr-checkin": { ...(prevStyles["qr-checkin"] || {}), max: v } },
                  }
                })
              }
            />
            <span className="text-[#8a7561]">لو وصل العدد ما يطلع باركود جديد (تأكيد الحضور يبقى يتسجل).</span>
          </label>
        )}

      </fieldset>

      {/* الخصوصية */}
      <fieldset className="grid grid-cols-1 gap-3">
        <legend className="text-sm font-bold text-[#D4AF37] mb-1">
          الخصوصية
        </legend>
        <label className="flex items-start gap-3 bg-[#fdf8ee] border border-[#e5d9c3] rounded-lg px-4 py-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-[#D4AF37]"
            checked={!!inv.isPrivate}
            onChange={(e) => set("isPrivate", e.target.checked)}
          />
          <span className="text-sm">
            <span className="font-bold block">دعوة خاصة</span>
            <span className="text-[#8a7561]">
              ما تظهر بشبكة الدعوات بالصفحة الرئيسية، توصل بس لمن عنده رابط
              المعاينة المباشر (?preview={inv.id}).
            </span>
          </span>
        </label>
      </fieldset>

      <div className="flex justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-5 py-2.5 rounded-full text-sm font-bold border border-[#e5d9c3] text-[#2C1810]"
        >
          إلغاء
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-full text-sm font-bold bg-[#D4AF37] text-[#2C1810] disabled:opacity-60"
        >
          {saving ? "جارِ الحفظ..." : "حفظ الدعوة"}
        </button>
      </div>
    </form>
  )
}

function SiteSettingsForm({
  initial,
  onSaved,
}: {
  initial: SiteSettings
  onSaved: () => void
}) {
  const [settings, setSettings] = useState<SiteSettings>(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [showSqlHelp, setShowSqlHelp] = useState(false)

  useEffect(() => setSettings(initial), [initial])

  const set = <K extends keyof SiteSettings>(
    key: K,
    value: SiteSettings[K],
  ) => setSettings((prev) => ({ ...prev, [key]: value }))

  const ADD_COLUMNS_SQL = `alter table public.site_settings
  add column if not exists "siteName" text,
  add column if not exists "siteNameEn" text,
  add column if not exists "logoIcon" text,
  add column if not exists "logoImageUrl" text,
  add column if not exists "heroTitle" text,
  add column if not exists "whatsappNumberSaudi" text,
  add column if not exists "topHeroBadge" text,
  add column if not exists "topHeroTitleBefore" text,
  add column if not exists "topHeroTitleAccent" text,
  add column if not exists "topHeroTitleAfter" text,
  add column if not exists "topHeroSubtitle" text,
  add column if not exists "topHeroButtonText" text,
  add column if not exists "heroCard1Image" text,
  add column if not exists "heroCard2Image" text,
  add column if not exists "heroCard3Image" text,
  add column if not exists "footerSocialHandle" text,
  add column if not exists "footerInstagramUrl" text,
  add column if not exists "footerTiktokUrl" text,
  add column if not exists "footerBgColor" text,
  add column if not exists "footerTextColor" text,
  add column if not exists "footerLinkColor" text,
  add column if not exists "footerLogoText" text,
  add column if not exists "footerLogoBgColor1" text,
  add column if not exists "footerLogoBgColor2" text,
  add column if not exists "footerLogoTextColor" text,
  add column if not exists "footerLink1Text" text,
  add column if not exists "footerLink2Text" text,
  add column if not exists "footerPaymentText" text,
  add column if not exists "footerWhatsappText" text,
  add column if not exists "customFonts" jsonb,
  add column if not exists "homeTextStyles" jsonb;`

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError("")
    setNotice("")
    setShowSqlHelp(false)
    const result = await saveSiteSettings(settings)
    setSaving(false)
    if (!result.success) {
      if (result.tableMissing) {
        setError(
          "ما انحفظت الإعدادات لأن جدول site_settings غير موجود بعد بقاعدة البيانات. لازم تسوّي الجدول أولاً بلوحة تحكم Supabase: جدول باسم site_settings بالأعمدة (id رقم صحيح - primary key، siteName نص، siteNameEn نص، logoIcon نص، heroTitle نص، whatsappNumberSaudi نص)، وبعدها جرّب الحفظ مرة ثانية.",
        )
      } else if (result.columnMissing) {
        setError(
          "ما انحفظت الإعدادات لأن جدول site_settings موجود بس ناقصه عمود واحد أو أكثر من الأعمدة المطلوبة. روح بلوحة تحكم Supabase → SQL Editor، وشغّل الأمر تحت حتى يضيف أي عمود ناقص (آمن، ما يمسح ولا يغيّر أي عمود موجود أصلاً)، وبعدها جرّب الحفظ مرة ثانية.",
        )
        setShowSqlHelp(true)
      } else {
        setError(result.error || "صار خطأ أثناء الحفظ، حاول مرة ثانية")
      }
      return
    }
    setNotice("انحفظت إعدادات الواجهة بنجاح ✅")
    onSaved()
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 bg-white rounded-2xl border border-[#e5d9c3] p-5 sm:p-7"
    >
      <h3
        className="text-lg font-bold"
        style={{ fontFamily: "Amiri, serif" }}
      >
        إعدادات الواجهة
      </h3>
      <p className="text-sm text-[#8a7561] -mt-4">
        هذي الإعدادات تتحكم بالمظهر العام للموقع (الشريط العلوي والقسم
        الرئيسي بالصفحة الرئيسية) — مو خاصة بدعوة معينة.
      </p>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
          {error}
        </div>
      )}
      {showSqlHelp && (
        <div className="rounded-lg bg-[#2C1810] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#D4AF37]">
              أمر SQL — الصق هذا بـ Supabase SQL Editor وشغّله
            </span>
            <button
              type="button"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(ADD_COLUMNS_SQL)
                  .catch(() => {})
              }
              className="text-xs font-bold text-[#D4AF37] hover:underline shrink-0"
            >
              نسخ
            </button>
          </div>
          <pre
            dir="ltr"
            className="text-xs text-[#f5efe2] overflow-x-auto whitespace-pre-wrap leading-relaxed"
          >
            {ADD_COLUMNS_SQL}
          </pre>
        </div>
      )}
      {notice && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-4 py-3">
          {notice}
        </div>
      )}

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          الشعار والاسم
        </legend>
        <Field label="اسم الموقع (عربي)">
          <input
            className={inputClass}
            value={settings.siteName}
            onChange={(e) => set("siteName", e.target.value)}
            required
          />
        </Field>
        <Field label="اسم الموقع (إنجليزي)" hint="يظهر صغير تحت الاسم العربي">
          <input
            className={inputClass}
            value={settings.siteNameEn}
            onChange={(e) => set("siteNameEn", e.target.value)}
          />
        </Field>
        <Field
          label="أيقونة الشعار (إيموجي)"
          hint="تُستخدم فقط لو ما رفعت صورة شعار تحت — إيموجي أو حرف واحد"
        >
          <input
            className={inputClass}
            value={settings.logoIcon}
            onChange={(e) => set("logoIcon", e.target.value)}
            maxLength={4}
          />
        </Field>
        <div />

        <MediaUploadField
          label="صورة الشعار (اختياري)"
          hint="لو رفعت صورة هنا، تظهر بدل الإيموجي بالدائرة أعلى يسار الموقع"
          accept="image/*"
          kind="image"
          value={settings.logoImageUrl || ""}
          folder="logo"
          onChange={(url) => set("logoImageUrl", url)}
        />

        <MediaUploadField
          label="صورة معاينة رابط الموقع (واتساب / ديسكورد / تيليجرام)"
          hint="الصورة اللي تظهر لما ترسلين رابط الموقع الرئيسي samainvite.com بدون دعوة. الأفضل مقاس 1200×630. لو الرابط انرسل قبل، الواتساب قد يخزّن القديمة لفترة، وتقدرين تضيفين ?v=2 آخر الرابط لتجديدها."
          accept="image/*"
          kind="image"
          value={settings.homeTextStyles?.["share-image"]?.imageUrl || ""}
          folder="share-image"
          onChange={(url) =>
            set("homeTextStyles", {
              ...(settings.homeTextStyles || {}),
              "share-image": { ...(settings.homeTextStyles?.["share-image"] || {}), imageUrl: url || undefined },
            })
          }
        />
      </fieldset>

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          الصفحة الرئيسية والتواصل
        </legend>
        <Field label="عنوان القسم الرئيسي" hint="يظهر أعلى شبكة الدعوات">
          <input
            className={inputClass}
            value={settings.heroTitle}
            onChange={(e) => set("heroTitle", e.target.value)}
          />
        </Field>
        <div />
        <Field
          label="رقم واتساب"
          hint="بصيغة دولية بدون + أو أصفار، مثال: 966580690167"
        >
          <input
            className={inputClass}
            value={settings.whatsappNumberSaudi}
            onChange={(e) => set("whatsappNumberSaudi", e.target.value)}
            dir="ltr"
          />
        </Field>
      </fieldset>

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          القسم الرئيسي العلوي (Hero)
        </legend>
        <p className="col-span-full text-xs text-[#8a7561] -mt-2 mb-1">
          هذا القسم يظهر أول شي بالصفحة الرئيسية، فوق شبكة الدعوات — البادج،
          العنوان الكبير، والنص تحته.
        </p>

        <Field
          label="نص البادج العلوي"
          hint="الشريط الصغير المستدير فوق العنوان"
        >
          <input
            className={inputClass}
            value={settings.topHeroBadge}
            onChange={(e) => set("topHeroBadge", e.target.value)}
          />
        </Field>
        <div />

        <Field label="العنوان — قبل الكلمة المميزة">
          <input
            className={inputClass}
            value={settings.topHeroTitleBefore}
            onChange={(e) => set("topHeroTitleBefore", e.target.value)}
          />
        </Field>
        <Field
          label="الكلمة المميزة"
          hint="تظهر بتأثير ذهبي متحرك (shimmer)"
        >
          <input
            className={inputClass}
            value={settings.topHeroTitleAccent}
            onChange={(e) => set("topHeroTitleAccent", e.target.value)}
          />
        </Field>
        <Field label="العنوان — السطر الثاني">
          <input
            className={inputClass}
            value={settings.topHeroTitleAfter}
            onChange={(e) => set("topHeroTitleAfter", e.target.value)}
          />
        </Field>
        <div />

        <Field label="النص الفرعي" hint="فقرة قصيرة تحت العنوان">
          <textarea
            className={inputClass}
            rows={3}
            value={settings.topHeroSubtitle}
            onChange={(e) => set("topHeroSubtitle", e.target.value)}
          />
        </Field>
        <Field label="نص الزر" hint="الزر اللي يسكرول لشبكة الدعوات">
          <input
            className={inputClass}
            value={settings.topHeroButtonText}
            onChange={(e) => set("topHeroButtonText", e.target.value)}
          />
        </Field>
      </fieldset>

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          البطاقات الثلاث الزخرفية (تحت القسم الرئيسي)
        </legend>
        <p className="col-span-full text-xs text-[#8a7561] -mt-2 mb-1">
          ثلاث بطاقات صغيرة تظهر تحت العنوان والزر مباشرة. لكل بطاقة تقدر
          ترفع صورة توديها بدال تصميمها الافتراضي (الإيموجي/الأيقونة
          المرسومة). لو ما رفعت صورة لبطاقة معينة، تبقى بتصميمها الأصلي.
        </p>

        <MediaUploadField
          label="صورة البطاقة 1 (يمين)"
          hint="تظهر بدال دائرة الأحرف الوردية"
          accept="image/*"
          kind="image"
          value={settings.heroCard1Image || ""}
          folder="hero-cards"
          onChange={(url) => set("heroCard1Image", url)}
        />
        <MediaUploadField
          label="صورة البطاقة 2 (الوسط — وصال)"
          hint="تظهر بدال الباب الذهبي وكلمة وصال"
          accept="image/*"
          kind="image"
          value={settings.heroCard2Image || ""}
          folder="hero-cards"
          onChange={(url) => set("heroCard2Image", url)}
        />
        <MediaUploadField
          label="صورة البطاقة 3 (يسار — لمسة)"
          hint="تظهر بدال زهرة الكرزة وكلمة لمسة"
          accept="image/*"
          kind="image"
          value={settings.heroCard3Image || ""}
          folder="hero-cards"
          onChange={(url) => set("heroCard3Image", url)}
        />
      </fieldset>

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          الفوتر — التواصل الاجتماعي
        </legend>
        <p className="col-span-full text-xs text-[#8a7561] -mt-2 mb-1">
          تظهر هذي بأسفل الصفحة الرئيسية (الفوتر). لو تركت رابط إنستغرام أو
          تيك توك فاضي، ما تظهر أيقونته.
        </p>
        <Field label="المعرّف الظاهر" hint="مثال: ‎@sama">
          <input
            className={inputClass}
            value={settings.footerSocialHandle || ""}
            onChange={(e) => set("footerSocialHandle", e.target.value)}
            dir="ltr"
          />
        </Field>
        <div />
        <Field label="رابط إنستغرام" hint="اختياري">
          <input
            className={inputClass}
            value={settings.footerInstagramUrl || ""}
            onChange={(e) => set("footerInstagramUrl", e.target.value)}
            dir="ltr"
            placeholder="https://instagram.com/..."
          />
        </Field>
        <Field label="رابط تيك توك" hint="اختياري">
          <input
            className={inputClass}
            value={settings.footerTiktokUrl || ""}
            onChange={(e) => set("footerTiktokUrl", e.target.value)}
            dir="ltr"
            placeholder="https://tiktok.com/@..."
          />
        </Field>
      </fieldset>

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          الفوتر — الشعار العلوي (اللوقو)
        </legend>
        <p className="col-span-full text-xs text-[#8a7561] -mt-2 mb-1">
          البادج المستدير اللي يظهر أول شي أعلى الفوتر. لو تركت النص فاضي،
          يظهر اسم الموقع تلقائياً بدالة.
        </p>
        <Field label="نص الشعار" hint="اختياري — افتراضياً اسم الموقع">
          <input
            className={inputClass}
            value={settings.footerLogoText || ""}
            onChange={(e) => set("footerLogoText", e.target.value)}
            placeholder={settings.siteName}
          />
        </Field>
        <div />
        <Field label="لون خلفية الشعار (البداية)">
          <ColorField
            value={settings.footerLogoBgColor1 || "#e8487a"}
            onChange={(v) => set("footerLogoBgColor1", v)}
          />
        </Field>
        <Field label="لون خلفية الشعار (النهاية)">
          <ColorField
            value={settings.footerLogoBgColor2 || "#ff94b0"}
            onChange={(v) => set("footerLogoBgColor2", v)}
          />
        </Field>
        <Field label="لون نص الشعار">
          <ColorField
            value={settings.footerLogoTextColor || "#ffffff"}
            onChange={(v) => set("footerLogoTextColor", v)}
          />
        </Field>
      </fieldset>

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="col-span-full text-sm font-bold text-[#D4AF37] mb-1">
          الفوتر — الألوان والنصوص
        </legend>
        <Field label="لون خلفية الفوتر">
          <ColorField
            value={settings.footerBgColor || "#FBF7EF"}
            onChange={(v) => set("footerBgColor", v)}
          />
        </Field>
        <Field label="لون نصوص الفوتر">
          <ColorField
            value={settings.footerTextColor || "#4A3B2C"}
            onChange={(v) => set("footerTextColor", v)}
          />
        </Field>
        <Field label="لون الروابط السريعة" hint="جهّز دعوتك / السعر">
          <ColorField
            value={settings.footerLinkColor || settings.footerTextColor || "#4A3B2C"}
            onChange={(v) => set("footerLinkColor", v)}
          />
        </Field>
        <div />
        <Field label="نص الرابط الأول">
          <input
            className={inputClass}
            value={settings.footerLink1Text || ""}
            onChange={(e) => set("footerLink1Text", e.target.value)}
            placeholder="جهّز دعوتك"
          />
        </Field>
        <Field label="نص الرابط الثاني">
          <input
            className={inputClass}
            value={settings.footerLink2Text || ""}
            onChange={(e) => set("footerLink2Text", e.target.value)}
            placeholder="السعر"
          />
        </Field>
        <Field label="نص زر واتساب">
          <input
            className={inputClass}
            value={settings.footerWhatsappText || ""}
            onChange={(e) => set("footerWhatsappText", e.target.value)}
            placeholder="واتساب مباشر"
          />
        </Field>
        <Field label="نص طرق الدفع" hint="يظهر فوق شعارات الدفع">
          <input
            className={inputClass}
            value={settings.footerPaymentText || ""}
            onChange={(e) => set("footerPaymentText", e.target.value)}
            placeholder="ادفع بأمان من أي مكان في العالم"
          />
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-bold text-[#D4AF37] mb-1">
          الخطوط
        </legend>
        <p className="text-xs text-[#8a7561] -mt-2 mb-1">
          أضف خط جديد (ملف .ttf / .otf / .woff / .woff2) هنا مرة وحدة —
          يصير متاح تلقائياً بقائمة اختيار الخط بكل الدعوات عبر "تعديل
          التصميم مباشر"، ويبقى محفوظ حتى لو سكرت الصفحة (لازم تضغط "حفظ
          إعدادات الواجهة" تحت حتى يثبت نهائياً).
        </p>
        <FontsManagerField
          value={settings.customFonts || []}
          onChange={(fonts) => set("customFonts", fonts)}
        />
      </fieldset>

      <div className="flex justify-end gap-3 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-full text-sm font-bold bg-[#D4AF37] text-[#2C1810] disabled:opacity-60"
        >
          {saving ? "جارِ الحفظ..." : "حفظ إعدادات الواجهة"}
        </button>
      </div>
    </form>
  )
}


// "المفضلة": تتخزن كعنصر مخفي باسم admin-favorite داخل textStyles (بدون
// عمود جديد بالقاعدة).
function isFavorite(inv: Invitation): boolean {
  return !!inv.textStyles?.["admin-favorite"]?.hidden
}

// تاريخ إنشاء الدعوة: رقم الدعوة (id) يتولّد من وقت الإنشاء بالميلي ثانية.
// الدعوات القديمة بأرقام صغيرة (1، 2...) ما لها تاريخ إنشاء معروف.
function createdTime(inv: Invitation): number | null {
  return inv.id > 1e12 && inv.id < 4e12 ? inv.id : null
}

const MONTH_FMT = new Intl.DateTimeFormat("ar-IQ-u-nu-arab", {
  month: "long",
  year: "numeric",
})
const CREATED_FMT = new Intl.DateTimeFormat("ar-IQ-u-nu-arab", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
})

// يرتّب الدعوات حسب تاريخ الإنشاء (الأحدث أولاً) ويجمّعها بأشهر.
function groupByMonth(list: Invitation[]) {
  const sorted = [...list].sort((x, y) => {
    const ta = createdTime(x)
    const tb = createdTime(y)
    if (ta === null && tb === null) return y.id - x.id
    if (ta === null) return 1
    if (tb === null) return -1
    return tb - ta
  })
  const groups: { label: string; items: Invitation[] }[] = []
  for (const inv of sorted) {
    const t = createdTime(inv)
    const label = t === null ? "دعوات قديمة" : MONTH_FMT.format(new Date(t))
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.items.push(inv)
    else groups.push({ label, items: [inv] })
  }
  return groups
}

function InvitationRow({
  inv,
  nextId,
  deletingId,
  setDeletingId,
  onDelete,
  onEdit,
  onCopyAsPrivate,
  onDesignEdit,
  onToggleFavorite,
  onToggleFlag,
}: {
  inv: Invitation
  nextId: number
  deletingId: number | null
  setDeletingId: (id: number | null) => void
  onDelete: (id: number) => void
  onEdit: (inv: Invitation) => void
  onCopyAsPrivate: (inv: Invitation, nextId: number) => void
  onDesignEdit: (inv: Invitation) => void
  onToggleFavorite?: (inv: Invitation) => void
  onToggleFlag?: (inv: Invitation, key: "admin-inprogress" | "admin-done") => void
}) {
  const [moreOpen, setMoreOpen] = useState(false)
  const [showAtt, setShowAtt] = useState(false)
  const viewStat = useViewStat(inv.id)
  const adminNote = useAdminNote(inv.id)
  const sizeStat = useSizeStat(inv.id)
  const qrOn = !!inv.textStyles?.["qr-checkin"]?.hidden
  const created = createdTime(inv)
  const sheetLink = resolveSheetLink(inv)
  const cover = inv.coverImage || inv.heroBg || inv.introPoster
  const gradient =
    inv.gradient && inv.gradient.length >= 2
      ? `linear-gradient(135deg, ${inv.gradient.join(", ")})`
      : `linear-gradient(135deg, ${inv.accentColor || "#D4AF37"}, #2C1810)`

  const copyShareLink = async () => {
    // رقم جديد بكل نسخة: واتساب يخزّن معاينة كل رابط، فالرقم المختلف
    // يخليه يقرأ الصورة والعنوان الحاليين من جديد بدل النسخة القديمة.
    // لو دخلتي من عنوان vercel.app المشترك نستخدم دومين الموقع الرسمي،
    // لأن معاينة واتساب تشتغل عليه أضمن.
    const base = window.location.hostname.endsWith(".vercel.app")
      ? "https://www.samainvite.com"
      : window.location.origin
    const link = `${base}/?preview=${inv.id}&v=${Date.now().toString(36)}`
    try {
      await navigator.clipboard.writeText(link)
      alert("تم نسخ رابط المشاركة ✓\n\n" + link)
    } catch {
      window.prompt("انسخي رابط المشاركة:", link)
    }
  }

  // تسليم الطلب: ينسخ رسالة جاهزة بكل روابط الدعوة (الاستقبال وجدول العميل يطلعون فقط لو الباركود مفعّل)
  const copyDelivery = async () => {
    const base = window.location.hostname.endsWith(".vercel.app") ? "https://www.samainvite.com" : window.location.origin
    const names = [inv.groom, inv.bride].filter(Boolean).join(" & ") || inv.title || `#${inv.id}`
    const lines = [`دعوة: ${names}`, "", `رابط الدعوة: ${base}/?preview=${inv.id}&v=${Date.now().toString(36)}`]
    const sheet = resolveSheetLink(inv)
    // رابط عرض فقط للزبون (بدل /edit): نفس الشيت بس بصفحة قراءة
    const sheetView = sheet ? sheet.replace(/\/edit(\?.*|#.*)?$/, "/htmlview") : sheet
    if (sheetView) lines.push("", `رابط الشيت: ${sheetView}`)
    const problems: string[] = []
    if (qrOn) {
      try { lines.push("", `رابط جدول العميل: ${await createGuestViewLink(inv)}`) } catch (e: any) { problems.push("جدول العميل: " + e.message) }
      try { lines.push("", `رابط الاستقبال: ${await getOrCreateDoorLink(inv)}`) } catch (e: any) { problems.push("الاستقبال: " + e.message) }
    }
    lines.push("", "ملاحظة ⚠️ : يتم مشاركة رابط الدعوة فقط مع الحضور بقية الروابط خاصة فيك")
    const text = lines.join("\n")
    try {
      await navigator.clipboard.writeText(text)
      alert("تم نسخ رسالة تسليم الطلب ✓" + (problems.length ? "\n\n⚠️ تعذّر: " + problems.join(" | ") : "") + "\n\n" + text)
    } catch {
      window.prompt("انسخي رسالة التسليم:", text)
    }
  }

  const linkBtn =
    "px-3 py-1.5 rounded-full text-xs font-bold border border-[#e5d9c3] bg-white hover:bg-[#fbf7ee] transition-colors"

  return (
    <div className="bg-white rounded-2xl border border-[#e5d9c3] overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col">
      <div
        className="relative h-32 bg-cover bg-center"
        style={{
          background: cover
            ? `center / cover no-repeat url("${cover}")`
            : gradient,
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
        <div className="absolute top-2 right-2 flex gap-1.5">
          {inv.isPrivate && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#2C1810] text-[#D4AF37]">
              🔒 خاصة
            </span>
          )}
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              inv.sheetId || sheetLink
                ? "bg-[#eafaf1] text-[#1a7f4b]"
                : "bg-white/85 text-[#8a7561]"
            }`}
          >
            {inv.sheetId || sheetLink ? "RSVP مربوط" : "معاينة فقط"}
          </span>
        </div>
        <span className="absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/85 text-[#4A2B32]">
          #{inv.id}
        </span>
        {onToggleFavorite && (
          <div className="absolute bottom-2 left-2 z-10 flex gap-1.5">
            <button
              type="button"
              onClick={() => onToggleFavorite(inv)}
              title={isFavorite(inv) ? "إزالة من المفضلة" : "إضافة للمفضلة"}
              aria-label={isFavorite(inv) ? "إزالة من المفضلة" : "إضافة للمفضلة"}
              className={`w-9 h-9 rounded-full flex items-center justify-center text-lg shadow cursor-pointer ${
                isFavorite(inv)
                  ? "bg-[#D4AF37] text-white"
                  : "bg-white/85 text-[#8a7561] hover:text-[#D4AF37]"
              }`}
            >
              {isFavorite(inv) ? "★" : "☆"}
            </button>
            {onToggleFlag && (
              <>
                <button
                  type="button"
                  onClick={() => onToggleFlag(inv, "admin-inprogress")}
                  title={inv.textStyles?.["admin-inprogress"]?.hidden ? "إزالة علامة قيد الإنشاء" : "قيد الإنشاء"}
                  aria-label="قيد الإنشاء"
                  className={`w-9 h-9 rounded-full flex items-center justify-center text-lg shadow cursor-pointer ${
                    inv.textStyles?.["admin-inprogress"]?.hidden
                      ? "bg-[#f59e0b] text-white"
                      : "bg-white/85 grayscale opacity-80 hover:opacity-100"
                  }`}
                >
                  🕐
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFlag(inv, "admin-done")}
                  title={inv.textStyles?.["admin-done"]?.hidden ? "إزالة علامة مكتمل" : "مكتمل"}
                  aria-label="مكتمل"
                  className={`w-9 h-9 rounded-full flex items-center justify-center text-xl font-bold shadow cursor-pointer ${
                    inv.textStyles?.["admin-done"]?.hidden
                      ? "bg-[#16a34a] text-white"
                      : "bg-white/85 text-[#16a34a]/50 hover:text-[#16a34a]"
                  }`}
                >
                  ✓
                </button>
              </>
            )}
            {isQrEnabled(inv) && (
              <span
                title="باركود تأكيد الحضور مفعّل بهذي الدعوة"
                aria-label="باركود الحضور مفعّل"
                className="w-9 h-9 rounded-full flex items-center justify-center shadow bg-[#2C1810] text-white"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1" />
                </svg>
              </span>
            )}
          </div>
        )}
        <div className="absolute bottom-2 right-3 left-[10.75rem] text-white pointer-events-none">
          <p className="font-bold text-sm truncate drop-shadow">
            {inv.title || "بدون عنوان"}
          </p>
        </div>
      </div>

      <div className="p-4 flex-1 flex flex-col gap-3">
        <div className="grid gap-1">
          <label className="text-xs font-bold text-[#B8862F] flex items-center justify-between">
            <span>📝 ملاحظاتي (ما تظهر للعميل ولا للضيوف)</span>
            <span className="font-normal text-[#8a7561]">
              {adminNote.status === "saving" ? "يحفظ..." : adminNote.status === "saved" ? "تم الحفظ ✓" : adminNote.status === "error" ? "تعذّر الحفظ" : ""}
            </span>
          </label>
          <textarea
            dir="rtl"
            rows={2}
            disabled={adminNote.note === undefined}
            placeholder="اكتبي ملاحظة عن هذه الدعوة..."
            className="w-full rounded-lg border border-[#e5d9c3] bg-[#fffdf8] px-3 py-2 text-xs leading-6 resize-y"
            value={adminNote.note ?? ""}
            onChange={(e) => adminNote.setNote(e.target.value)}
            onBlur={(e) => adminNote.save(e.target.value)}
          />
        </div>
        <div className="space-y-1 min-w-0">
          <p className="text-sm font-bold truncate">
            {inv.groom} × {inv.bride}
          </p>
          <p className="text-xs text-[#8a7561] truncate">
            📍 {inv.venue || "بدون قاعة"}
          </p>
          <p
            className={`text-xs font-bold ${sizeStat && sizeStat.total > 20 * 1048576 ? "text-red-600" : "text-[#2C1810]"}`}
            title={sizeStat?.biggestName || ""}
          >
            📦 حجم الدعوة: {sizeStat === undefined ? "..." : sizeStat ? (sizeStat.total / 1048576).toFixed(1) + " MB" : "—"}
            {sizeStat ? (
              <span className="text-[#8a7561] font-normal">
                {" "}
                — {sizeStat.files} ملف، أكبرها {(sizeStat.biggest / 1048576).toFixed(1)} MB (
                {decodeURIComponent(sizeStat.biggestName.split("/")[0])})
              </span>
            ) : null}
          </p>
          <p className="text-xs text-[#2C1810] font-bold">
            👁 الزيارات: {viewStat === undefined ? "..." : viewStat ? viewStat.total : 0}
            {viewStat ? (
              <span className="text-[#8a7561] font-normal">
                {" "}
                — {viewStat.uniq} زائر مختلف، آخر 24 ساعة: {viewStat.last24}
              </span>
            ) : null}
          </p>
          <p className="text-xs text-[#B8862F] font-bold">
            {(() => {
              const t = new Date(inv.eventDateTime || "").getTime()
              if (isNaN(t)) return "⏳ باقي للمناسبة: لا يوجد موعد"
              const ms = t - Date.now()
              if (ms <= 0) {
                // الدعوة تنتقل لتبويب «انتهى» بعد 6 ساعات من موعد المناسبة (فترة سماح)
                const left = 6 * 36e5 + ms
                if (left > 0) {
                  const lh = Math.floor(left / 36e5)
                  const lm = Math.floor((left % 36e5) / 60000)
                  return `🎉 المناسبة بدأت — تنتقل لتبويب «انتهى» بعد ${lh} ساعة و ${lm} دقيقة`
                }
                const ago = Math.floor(-ms / 60000)
                const ad = Math.floor(ago / 1440)
                const ah = Math.floor((ago % 1440) / 60)
                const parts = ad >= 30
                  ? `${Math.floor(ad / 30)} شهر${ad % 30 ? ` و ${ad % 30} يوم` : ""}`
                  : ad > 0
                    ? `${ad} يوم${ah ? ` و ${ah} ساعة` : ""}`
                    : `${ah} ساعة`
                return `⏳ انتهت المناسبة — انتهت منذ ${parts}`
              }
              const mins = Math.floor(ms / 60000)
              const d = Math.floor(mins / 1440)
              const h = Math.floor((mins % 1440) / 60)
              const m = mins % 60
              return `⏳ باقي للمناسبة: ${d > 0 ? `${d} يوم و ` : ""}${h} ساعة${d === 0 ? ` و ${m} دقيقة` : ""}`
            })()}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 mt-auto">
          <button
            onClick={() => window.open(`${window.location.pathname}?admin=1&design=${inv.id}`, "_blank")}
            className="flex-1 min-w-[140px] px-3 py-2 rounded-full text-xs font-bold bg-[#4A2B32] text-white hover:bg-[#3a2027] transition-colors"
          >
            🎨 تعديل التصميم مباشر
          </button>
          <a
            href={`?preview=${inv.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className={linkBtn}
          >
            معاينة
          </a>
          <button
            type="button"
            onClick={copyShareLink}
            className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#25D366]/40 bg-[#eafaf1] text-[#1a7f4b]"
            title="ينسخ رابط الدعوة برقم جديد حتى تظهر معاينة واتساب بأحدث صورة"
          >
            نسخ الرابط
          </button>
          <button
            type="button"
            onClick={copyDelivery}
            className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#D4AF37]/50 bg-[#fdf6e3] text-[#8a6a1f]"
            title="ينسخ رسالة فيها الأسماء وروابط الدعوة والشيت وجدول العميل والاستقبال"
          >
            📦 تسليم الطلب
          </button>
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className={linkBtn}
            aria-expanded={moreOpen}
          >
            {moreOpen ? "إخفاء ▲" : "المزيد ▼"}
          </button>
        </div>

        {moreOpen && (
          <div className="flex flex-wrap gap-2 pt-3 border-t border-[#efe6d3]">
            <button onClick={() => onEdit(inv)} className={linkBtn}>
              ✏️ تعديل البيانات
            </button>
            {sheetLink ? (
              <a
                href={sheetLink}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#1a7f4b]/30 bg-[#eafaf1] text-[#1a7f4b]"
                title="فتح شيت تأكيدات الحضور بجوجل شيت"
              >
                📊 شيت الحضور
              </a>
            ) : (
              <span
                className="px-3 py-1.5 rounded-full text-xs font-bold border border-[#e5d9c3] text-[#c7b89a] cursor-not-allowed"
                title="ما أكو sheetId أو sheetUrl مضاف لهذي الدعوة بعد"
              >
                📊 شيت الحضور
              </span>
            )}
            {inv.sheetId && (
              <button
                className={linkBtn}
                title="يرجّع تأكيدات الحضور المحفوظة بالموقع للشيت (بدون تكرار الموجود)"
                onClick={async () => {
                  if (!window.confirm("إضافة تأكيدات الحضور المحفوظة بالموقع لهذا الشيت؟\n(اللي موجود بالشيت أصلاً ما ينكرر)")) return
                  const r = await syncRsvpsToSheet({ invitationId: inv.id, sheetId: inv.sheetId! })
                  if (!r.success) alert("تعذّر: " + r.error)
                  else if (!r.total) alert("ما أكو تأكيدات محفوظة بالموقع لهذي الدعوة، فما انضاف شي.\n(الدعوات بدون باركود ما تنحفظ تأكيداتها بالموقع)")
                  else alert(`انتهى ✓\nالمحفوظ بالموقع: ${r.total}\nانضاف للشيت: ${r.added}\nالباقي كان موجود بالشيت أصلاً.`)
                }}
              >
                ♻️ استرجاع للشيت
              </button>
            )}
            {inv.sheetId && (
              <button
                className={linkBtn}
                title="يرسل صف اختبار للشيت من المتصفح ويعرض ردّ السكربت"
                onClick={async () => {
                  alert(await testSheetScript(inv.sheetId!))
                }}
              >
                🧪 اختبار الشيت
              </button>
            )}
            {qrOn && (
              <>
                <button
                  className={linkBtn}
                  onClick={async () => {
                    if (!window.confirm("إنشاء رابط استقبال جديد؟ (الرابط القديم يتوقف)")) return
                    try {
                      const link = await createDoorLink(inv)
                      try { await navigator.clipboard.writeText(link); alert("تم نسخ رابط الاستقبال ✓\nأرسليه للموظفين فقط.\n\n" + link) }
                      catch { window.prompt("رابط الاستقبال:", link) }
                    } catch (e: any) { alert("تعذّر إنشاء الرابط: " + e.message) }
                  }}
                >
                  🔗 رابط الاستقبال
                </button>
                <button className={linkBtn} onClick={() => setShowAtt(true)}>👥 الحضور</button>
                <button
                  className={linkBtn}
                  title="رابط ثابت للعميل يعرض أسماء المسجّلين فقط، بدون أي حذف أو تعديل"
                  onClick={async () => {
                    try {
                      const link = await createGuestViewLink(inv)
                      try { await navigator.clipboard.writeText(link); alert("تم نسخ رابط جدول المسجّلين ✓\nعرض فقط، تقدرين ترسلينه للعميل.\n\n" + link) }
                      catch { window.prompt("رابط جدول المسجّلين (عرض فقط):", link) }
                    } catch (e: any) { alert("تعذّر إنشاء الرابط: " + e.message) }
                  }}
                >
                  📋 رابط الجدول للعميل
                </button>
                <button
                  className={linkBtn}
                  onClick={async () => { if (window.confirm("إيقاف رابط الجدول للعميل؟ (يتوقف نهائياً، وتقدرين تسوين رابط جديد)")) { await revokeGuestViewLink(inv); alert("تم الإيقاف") } }}
                >
                  ⛔ إيقاف رابط العميل
                </button>
                <button
                  className={linkBtn}
                  onClick={async () => { if (window.confirm("إيقاف رابط الاستقبال؟")) { await revokeDoorLink(inv); alert("تم الإيقاف") } }}
                >
                  ⛔ إيقاف الرابط
                </button>
              </>
            )}
            <button
              onClick={() => onCopyAsPrivate(inv, nextId)}
              className={linkBtn}
              title="ينشئ دعوة جديدة خاصة بنفس التصميم — لا تظهر بالصفحة الرئيسية"
            >
              نسخ كدعوة خاصة
            </button>
            {deletingId === inv.id ? (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => onDelete(inv.id)}
                  className="px-3 py-1.5 rounded-full text-xs font-bold bg-red-600 text-white"
                >
                  تأكيد الحذف
                </button>
                <button
                  onClick={() => setDeletingId(null)}
                  className={linkBtn}
                >
                  تراجع
                </button>
              </div>
            ) : (
              <button
                onClick={() => setDeletingId(inv.id)}
                className="px-3 py-1.5 rounded-full text-xs font-bold border border-red-200 text-red-600"
              >
                🗑 حذف
              </button>
            )}
          </div>
        )}
      </div>
      {showAtt && <AttendancePanel inv={inv} onClose={() => setShowAtt(false)} />}
    </div>
  )
}

function LoginGate({ onSuccess }: { onSuccess: () => void }) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setLoading(true)
    const result = await signInWithPassword(email, password)
    setLoading(false)
    if (!result.success) {
      setError(result.error || "تعذّر تسجيل الدخول")
      return
    }
    onSuccess()
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center bg-[#fefcf8] px-5"
      dir="rtl"
      style={{ fontFamily: "Tajawal, sans-serif" }}
    >
      <form
        onSubmit={submit}
        className="w-full max-w-sm bg-white rounded-2xl border border-[#e5d9c3] p-8 space-y-4 shadow-sm"
      >
        <h1
          className="text-xl font-bold text-center"
          style={{ fontFamily: "Amiri, serif" }}
        >
          لوحة تحكم سما
        </h1>
        <p className="text-sm text-[#8a7561] text-center">
          سجّل الدخول بحساب المشرف
        </p>
        <input
          type="email"
          autoFocus
          className={inputClass}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="الإيميل"
          required
        />
        <input
          type="password"
          className={inputClass}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="كلمة المرور"
          required
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-full text-sm font-bold bg-[#D4AF37] text-[#2C1810] disabled:opacity-60"
        >
          {loading ? "جارِ الدخول..." : "دخول"}
        </button>
      </form>
    </div>
  )
}

// مدة فيديو الفتح: يعرض طول المقطع الفعلي، وتحددين كم ثانية يشتغل (أو كامل المقطع)
function IntroDurationField({ inv, setInv }: { inv: any; setInv: (f: (p: any) => any) => void }) {
  const src: string = inv.introVideo || "/videos/intro.mp4"
  const [len, setLen] = useState<number | null | undefined>(undefined)
  useEffect(() => {
    let dead = false
    setLen(undefined)
    const v = document.createElement("video")
    v.preload = "metadata"
    v.muted = true
    v.onloadedmetadata = () => { if (!dead) setLen(isFinite(v.duration) ? v.duration : null) }
    v.onerror = () => { if (!dead) setLen(null) }
    v.src = src
    return () => { dead = true; v.removeAttribute("src"); v.load() }
  }, [src])
  const sound = !!inv.textStyles?.["intro-sound"]?.hidden
  const raw = String(inv.textStyles?.["intro-duration"]?.text ?? "")
  const setDur = (val: string) =>
    setInv((prev: any) => {
      const st: any = { ...(prev.textStyles || {}) }
      if (val === "") delete st["intro-duration"]
      else st["intro-duration"] = { ...(st["intro-duration"] || {}), text: val }
      return { ...prev, textStyles: st }
    })
  const effective = raw === "full" ? len ?? null : raw && Number(raw) > 0 ? Number(raw) : sound ? len ?? null : 5
  const tooLong = typeof effective === "number" && effective > 12
  return (
    <div className="sm:col-span-2 rounded-lg px-4 py-3 border border-[#e5d9c3] text-sm">
      <div className="font-bold mb-1">⏱️ مدة فيديو الفتح</div>
      <div className="text-xs text-[#8a7561] mb-2">
        طول المقطع الحالي: {len === undefined ? "جاري القياس..." : len === null ? "ما قدرت أقيسه" : `${len.toFixed(1)} ثانية`}
        {typeof effective === "number" ? ` — راح يشتغل ${effective.toFixed(effective % 1 ? 1 : 0)} ثانية` : ""}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input
          type="number"
          min={1}
          step={0.5}
          placeholder="تلقائي"
          value={raw && raw !== "full" ? raw : ""}
          onChange={(e) => setDur(e.target.value)}
          className="w-24 rounded border border-[#e5d9c3] px-2 py-1"
        />
        <span>ثانية</span>
        <button type="button" onClick={() => setDur("full")} className={`rounded-full border px-3 py-1 ${raw === "full" ? "bg-[#D4AF37]/30 border-[#D4AF37]" : "border-[#e5d9c3]"}`}>
          كامل المقطع
        </button>
        <button type="button" onClick={() => setDur("")} className="rounded-full border border-[#e5d9c3] px-3 py-1">
          افتراضي ({sound ? "كامل المقطع" : "5 ثواني"})
        </button>
      </div>
      {tooLong && (
        <div className="mt-2 text-xs text-red-600 font-bold">
          ⚠️ المدة أكثر من 12 ثانية: الضيف راح ينتظر طويل قبل ما يشوف الدعوة، وبعض الجوالات تقطع الفيديو الثقيل. الأفضل 5 إلى 10 ثواني، أو قصّي المقطع.
        </div>
      )}
    </div>
  )
}

export default function AdminPanel({
  invitations,
  onRefresh,
  siteSettings,
  onSiteSettingsRefresh,
}: {
  invitations: Invitation[]
  onRefresh: () => void
  siteSettings: SiteSettings
  onSiteSettingsRefresh: () => void
}) {
  const [checkingSession, setCheckingSession] = useState(true)
  const [authed, setAuthed] = useState(false)
  const [activeTab, setActiveTab] = useState<
    "invitations" | "private" | "favorites" | "inprogress" | "done" | "expired" | "forms" | "accounts" | "settings"
  >("invitations")
  const inGroup = ["invitations", "favorites", "inprogress", "done", "expired"].includes(activeTab)
  const [editing, setEditing] = useState<Invitation | null>(null)
  const [doneSort, setDoneSort] = useState<"event" | "size" | "views" | "newest">("event")
  const [viewMap, setViewMap] = useState<Map<number, ViewStat>>(new Map())
  const [sizeMap, setSizeMap] = useState<Map<number, SizeStat>>(new Map())
  useEffect(() => {
    if (activeTab !== "done") return
    fetchViews().then(setViewMap).catch(() => {})
    fetchSizes().then(setSizeMap).catch(() => {})
  }, [activeTab])
  const [editingIsNew, setEditingIsNew] = useState(false)
  const [creating, setCreating] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [deleteError, setDeleteError] = useState("")
  const [designEditingInv, setDesignEditingInv] = useState<Invitation | null>(
    null,
  )
  // وضع "تصميم الواجهة مباشر" — نفس فكرة designEditingInv بس للواجهة
  // الرئيسية نفسها (مو دعوة معينة). شوف HomePageDesignPanel.tsx.
  const [designEditingHome, setDesignEditingHome] = useState(false)

  useEffect(() => {
    getCurrentSession().then((session) => {
      setAuthed(!!session)
      setCheckingSession(false)
    })
  }, [])

  // فتح المحرر المباشر بصفحة جديدة: الرابط ?admin=1&design=ID (أو design=home)
  const autoDesignDone = useRef(false)
  useEffect(() => {
    if (!authed || autoDesignDone.current) return
    const d = new URLSearchParams(window.location.search).get("design")
    if (!d) return
    if (d === "home") {
      autoDesignDone.current = true
      setDesignEditingHome(true)
      return
    }
    const found = invitations.find((i) => String(i.id) === d)
    if (found) {
      autoDesignDone.current = true
      setDesignEditingInv(found)
    }
  }, [authed, invitations])

  const handleLogout = async () => {
    await signOut()
    setAuthed(false)
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fefcf8]">
        <p className="text-sm text-[#8a7561]">جارِ التحقق من الجلسة...</p>
      </div>
    )
  }

  if (!authed) {
    return <LoginGate onSuccess={() => setAuthed(true)} />
  }

  const nextId =
    invitations.length > 0
      ? Math.max(...invitations.map((i) => i.id)) + 1
      : 1

  // الدعوة اللي علّمتيها "مفضلة" أو "مكتمل" تنتقل لتبويبها وتختفي من
  // تبويبي "الدعوات" و"الدعوات الخاصة" (ترجع لما تشيلين العلامة).
  // دعوة "انتهت": مرّ موعد مناسبتها (+6 ساعات) وما هي مكتملة يدوياً → تنتقل تلقائياً لتبويب "انتهى"
  const isExpired = (inv: Invitation) => {
    const t = inv.eventDateTime ? new Date(inv.eventDateTime).getTime() : NaN
    return !isNaN(t) && Date.now() > t + 6 * 36e5
  }
  const movedOut = (inv: Invitation) =>
    isFavorite(inv) || !!inv.textStyles?.["admin-done"]?.hidden || isExpired(inv)
  const publicInvitations = invitations.filter((inv) => !inv.isPrivate && !movedOut(inv))
  const privateInvitations = invitations.filter((inv) => inv.isPrivate && !movedOut(inv))
  const favoriteInvitations = groupByMonth(invitations.filter((i) => isFavorite(i) && !isExpired(i))).flatMap(
    (g) => g.items,
  )

  const hasFlag = (inv: Invitation, key: string) => !!inv.textStyles?.[key]?.hidden
  const inProgressInvitations = groupByMonth(
    invitations.filter((i) => hasFlag(i, "admin-inprogress") && !isExpired(i)),
  ).flatMap((g) => g.items)
  // المكتمل: مرتّب حسب موعد المناسبة (الأقرب أولاً)، والدعوات بدون موعد بالآخر
  const eventTime = (i: Invitation) => {
    const t = i.eventDateTime ? new Date(i.eventDateTime).getTime() : NaN
    return isNaN(t) ? Infinity : t
  }
  const doneInvitations = invitations
    .filter((i) => hasFlag(i, "admin-done") && !isExpired(i))
    .sort((a, b) => {
      if (doneSort === "newest") return (createdTime(b) ?? 0) - (createdTime(a) ?? 0) || b.id - a.id
      if (doneSort === "size") return (sizeMap.get(b.id)?.total || 0) - (sizeMap.get(a.id)?.total || 0) || b.id - a.id
      if (doneSort === "views") return (viewMap.get(b.id)?.total || 0) - (viewMap.get(a.id)?.total || 0) || b.id - a.id
      return eventTime(a) === eventTime(b) ? b.id - a.id : eventTime(a) - eventTime(b)
    })

  const expiredInvitations = groupByMonth(invitations.filter(isExpired)).flatMap((g) => g.items)

  const handleDelete = async (id: number) => {
    setDeleteError("")
    const result = await deleteInvitation(id)
    if (!result.success) {
      setDeleteError(result.error || "تعذّر حذف الدعوة")
      setDeletingId(null)
      return
    }
    setDeletingId(null)
    onRefresh()
  }

  const handleToggleFavorite = async (inv: Invitation) => {
    setDeleteError("")
    const prevStyles = inv.textStyles || {}
    const result = await saveInvitationMerged(inv, {
      ...inv,
      textStyles: {
        ...prevStyles,
        "admin-favorite": {
          ...(prevStyles["admin-favorite"] || {}),
          hidden: !isFavorite(inv),
        },
      },
    })
    if (!result.success) {
      setDeleteError("تعذّر تحديث المفضلة، حاول مرة ثانية")
      return
    }
    onRefresh()
  }

  const handleToggleFlag = async (
    inv: Invitation,
    key: "admin-inprogress" | "admin-done",
  ) => {
    setDeleteError("")
    const prevStyles = inv.textStyles || {}
    const result = await saveInvitationMerged(inv, {
      ...inv,
      textStyles: {
        ...prevStyles,
        [key]: { ...(prevStyles[key] || {}), hidden: !prevStyles[key]?.hidden },
      },
    })
    if (!result.success) {
      setDeleteError("تعذّر تحديث الحالة، حاول مرة ثانية")
      return
    }
    onRefresh()
  }

  const closeForm = () => {
    setEditing(null)
    setEditingIsNew(false)
    setCreating(false)
  }

  const handleSaved = (_inv: Invitation, keepFormOpen?: boolean) => {
    onRefresh()
    // لو فيه تنبيه مهم بالنموذج (⚠️ عمود ناقص بالقاعدة مثلاً)، ما نسكّر
    // النموذج تلقائياً حتى يقدر المستخدم يقرا التنبيه وينسخ أمر الـ SQL.
    if (!keepFormOpen) closeForm()
  }

  const startEdit = (inv: Invitation) => {
    setEditing(inv)
    setEditingIsNew(false)
  }

  const startCopyAsPrivate = (inv: Invitation, forcedNextId: number) => {
    // النسخة تطلع بدون بيانات خاصة بالأصل: بدون موقع وموعد الحفل، بدون
    // صوت الدعوة، وبدون شيت (يُنشأ شيت جديد لها عند الحاجة). وما ننقل
    // علامات المفضلة/الحالة ولا باركود الحضور.
    const styles = { ...(inv.textStyles || {}) }
    for (const k of [
      "admin-favorite",
      "admin-inprogress",
      "admin-done",
      "qr-checkin",
      "venue",
      "city",
      "date",
    ]) {
      delete styles[k]
    }
    setEditing({
      ...inv,
      id: forcedNextId,
      sheetId: "",
      sheetUrl: "",
      isPrivate: true,
      venue: "",
      city: "",
      mapUrl: "",
      date: "",
      dateGreg: "",
      time: "",
      eventDateTime: "",
      musicUrl: "",
      knockSoundUrl: "",
      textStyles: styles,
    })
    setEditingIsNew(true)
  }

  return (
    <div
      className="min-h-screen bg-[#fefcf8]"
      dir="rtl"
      style={{ fontFamily: "Tajawal, sans-serif" }}
    >
      <nav className="sticky top-0 z-40 border-b border-[#e5d9c3] bg-[#fefcf8]/95 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between">
          <div>
            <h1
              className="text-lg font-bold leading-none"
              style={{ fontFamily: "Amiri, serif" }}
            >
              لوحة تحكم سما
            </h1>
            <p className="text-[10px] text-[#8a7561]">
              إدارة الدعوات — {invitations.filter((i) => !i.isPrivate).length} عامة ·{" "}
              {invitations.filter((i) => i.isPrivate).length} خاصة
            </p>
          </div>
          <a href="?" className="text-sm text-[#8a7561] hover:text-[#2C1810]">
            ← رجوع للموقع
          </a>
        </div>
      </nav>

      {expiredInvitations.length > 0 && activeTab !== "expired" && !editing && !creating && (
        <div className="max-w-5xl mx-auto px-5 pt-3">
          <button
            type="button"
            onClick={() => setActiveTab("expired")}
            className="w-full text-right rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-sm px-4 py-3 cursor-pointer"
          >
            ⌛ تنبيه: <b>{expiredInvitations.length}</b> دعوة انتهى موعد مناسبتها وانتقلت لتبويب «انتهى»
            {" — "}
            {expiredInvitations.slice(0, 3).map((i) => i.title || "بدون عنوان").join("، ")}
            {expiredInvitations.length > 3 ? "..." : ""}
          </button>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-5 pt-3 flex items-center justify-between">
        <div className="flex items-center gap-1 bg-[#f5efe2] rounded-full p-1">
          <button
            onClick={() => {
              closeForm()
              if (!inGroup) setActiveTab("invitations")
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition ${
              inGroup ? "bg-[#D4AF37] text-[#2C1810]" : "text-[#8a7561]"
            }`}
          >
            الدعوات
          </button>
          <button
            onClick={() => {
              closeForm()
              setActiveTab("private")
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition ${
              activeTab === "private"
                ? "bg-[#D4AF37] text-[#2C1810]"
                : "text-[#8a7561]"
            }`}
          >
            الدعوات الخاصة
          </button>
          <button
            onClick={() => {
              closeForm()
              setActiveTab("forms")
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition ${
              activeTab === "forms"
                ? "bg-[#D4AF37] text-[#2C1810]"
                : "text-[#8a7561]"
            }`}
          >
            🧾 نموذج الحضور
          </button>
          <button
            onClick={() => {
              closeForm()
              setActiveTab("accounts")
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition ${
              activeTab === "accounts"
                ? "bg-[#D4AF37] text-[#2C1810]"
                : "text-[#8a7561]"
            }`}
          >
            💰 الحسابات
          </button>
          <button
            onClick={() => {
              closeForm()
              setActiveTab("settings")
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition ${
              activeTab === "settings"
                ? "bg-[#D4AF37] text-[#2C1810]"
                : "text-[#8a7561]"
            }`}
          >
            إعدادات الواجهة
          </button>
        </div>
        <button
          onClick={handleLogout}
          className="text-xs text-[#8a7561] hover:text-red-600"
        >
          تسجيل الخروج
        </button>
      </div>

      {inGroup && (
        <div className="max-w-5xl mx-auto px-5 pt-3">
          <div className="flex flex-wrap items-center gap-1">
            {([
              ["invitations", "📋 الكل", ""],
              ["favorites", "⭐ المفضلة", favoriteInvitations.length > 0 ? ` (${favoriteInvitations.length})` : ""],
              ["inprogress", "🕐 قيد الإنشاء", inProgressInvitations.length > 0 ? ` (${inProgressInvitations.length})` : ""],
              ["done", "✅ مكتمل", doneInvitations.length > 0 ? ` (${doneInvitations.length})` : ""],
              ["expired", "⌛ انتهى", expiredInvitations.length > 0 ? ` (${expiredInvitations.length})` : ""],
            ] as const).map(([k, label, n]) => (
              <button
                key={k}
                onClick={() => {
                  closeForm()
                  setActiveTab(k)
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                  activeTab === k
                    ? "bg-[#4A2B32] text-white border-[#4A2B32]"
                    : "bg-white text-[#8a7561] border-[#e4d8bd]"
                }`}
              >
                {label}
                {n}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-5 py-8 space-y-6">
        {activeTab === "accounts" && !editing && !creating && <AccountsPanel />}
        {activeTab === "forms" && !editing && !creating && <RsvpFormsPanel invitations={invitations} onRefresh={onRefresh} />}

        {activeTab === "settings" && (
          <>
            <InvitationSizes invitations={invitations} />
            <VideoCompressor />
            <ImageConverter />
            <CustomElementsCleaner />
            <MediaCleanup />
            <div className="flex items-center justify-between rounded-2xl border border-[#e5d9c3] bg-white p-5 sm:p-7">
              <div>
                <h3 className="text-lg font-bold" style={{ fontFamily: "Amiri, serif" }}>
                  تصميم الواجهة مباشر
                </h3>
                <p className="text-sm text-[#8a7561] mt-1">
                  عدّل نصوص وألوان الصفحة الرئيسية بالسحب والتلوين المباشر —
                  بنفس أسلوب "تعديل التصميم مباشر" الخاص بالدعوات.
                </p>
              </div>
              <button
                onClick={() => window.open(`${window.location.pathname}?admin=1&design=home`, "_blank")}
                className="px-4 py-2.5 rounded-full text-sm font-bold bg-[#B8862F] text-white shadow-sm shrink-0"
              >
                🎨 فتح المحرر المباشر
              </button>
            </div>
            <SiteSettingsForm
              initial={siteSettings}
              onSaved={onSiteSettingsRefresh}
            />
          </>
        )}

        {activeTab === "invitations" && !editing && !creating && (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">الدعوات العامة</h2>
              <button
                onClick={() => setCreating(true)}
                className="px-5 py-2.5 rounded-full text-sm font-bold bg-[#D4AF37] text-[#2C1810]"
              >
                + إنشاء دعوة جديدة
              </button>
            </div>
            <p className="text-sm text-[#8a7561] -mt-3">
              هذي الدعوات تظهر بشبكة الدعوات بالصفحة الرئيسية للعموم.
            </p>

            {deleteError && (
              <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
                {deleteError}
              </div>
            )}

            <div className="space-y-3">
              {publicInvitations.length === 0 && (
                <p className="text-sm text-[#8a7561] text-center py-10">
                  ما أكو دعوات عامة بعد.
                </p>
              )}
              {groupByMonth(publicInvitations).map((g) => (
                <div key={g.label} className="space-y-3">
                  <h3 className="text-sm font-bold text-[#8a7561] pt-2 border-b border-[#e5d9c3] pb-1">
                    {g.label} <span className="font-normal">({g.items.length})</span>
                  </h3>
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{g.items.map((inv) => (
                    <InvitationRow
                    key={inv.id}
                    inv={inv}
                    nextId={nextId}
                    deletingId={deletingId}
                    setDeletingId={setDeletingId}
                    onDelete={handleDelete}
                    onEdit={startEdit}
                    onCopyAsPrivate={startCopyAsPrivate}
                    onDesignEdit={setDesignEditingInv}
                  onToggleFavorite={handleToggleFavorite}
 onToggleFlag={handleToggleFlag}
                  />
                  ))}</div>
                </div>
              ))}
            </div>
          </>
        )}

        {activeTab === "favorites" && !editing && !creating && (
          <>
            <div>
              <h2 className="text-base font-bold">⭐ المفضلة</h2>
              <p className="text-sm text-[#8a7561] mt-1">
                الدعوات الي ضغطتي على نجمتها (عامة وخاصة) تجمعت هنا.
              </p>
            </div>

            {deleteError && (
              <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
                {deleteError}
              </div>
            )}

            {favoriteInvitations.length === 0 ? (
              <p className="text-sm text-[#8a7561] text-center py-10">
                ما أكو دعوات مفضلة بعد. اضغطي على النجمة ☆ بأي دعوة بتبويب
                الدعوات أو الدعوات الخاصة حتى تظهر هنا.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {favoriteInvitations.map((inv) => (
                  <InvitationRow
                    key={inv.id}
                    inv={inv}
                    nextId={nextId}
                    deletingId={deletingId}
                    setDeletingId={setDeletingId}
                    onDelete={handleDelete}
                    onEdit={startEdit}
                    onCopyAsPrivate={startCopyAsPrivate}
                    onDesignEdit={setDesignEditingInv}
                    onToggleFavorite={handleToggleFavorite}
 onToggleFlag={handleToggleFlag}
                  />
                ))}
              </div>
            )}
          </>
        )}
        {activeTab === "inprogress" && !editing && !creating && (
          <>
            <div>
              <h2 className="text-base font-bold">🕐 قيد الإنشاء</h2>
              <p className="text-sm text-[#8a7561] mt-1">
                الدعوات اللي علّمتيها بالساعة 🕐 (عامة وخاصة) تجمعت هنا.
              </p>
            </div>

            {deleteError && (
              <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
                {deleteError}
              </div>
            )}

            {inProgressInvitations.length === 0 ? (
              <p className="text-sm text-[#8a7561] text-center py-10">
                ما أكو دعوات قيد الإنشاء. اضغطي على الساعة 🕐 بأي دعوة حتى تظهر هنا.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {inProgressInvitations.map((inv) => (
                  <InvitationRow
                    key={inv.id}
                    inv={inv}
                    nextId={nextId}
                    deletingId={deletingId}
                    setDeletingId={setDeletingId}
                    onDelete={handleDelete}
                    onEdit={startEdit}
                    onCopyAsPrivate={startCopyAsPrivate}
                    onDesignEdit={setDesignEditingInv}
                    onToggleFavorite={handleToggleFavorite}
 onToggleFlag={handleToggleFlag}
                  />
                ))}
              </div>
            )}
          </>
        )}
        {activeTab === "done" && !editing && !creating && (
          <>
            <div>
              <h2 className="text-base font-bold">✅ مكتمل</h2>
              <p className="text-sm text-[#8a7561] mt-1">
                الدعوات اللي علّمتيها بعلامة ✓ (عامة وخاصة) تجمعت هنا.
              </p>
            </div>

            {deleteError && (
              <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
                {deleteError}
              </div>
            )}

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#8a7561]">العرض حسب:</span>
              {([
                ["event", "⏳ موعد الانتهاء"],
                ["size", "📦 الحجم"],
                ["views", "👁 الزيارات"],
                ["newest", "🆕 الأحدث"],
              ] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDoneSort(k)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                    doneSort === k ? "bg-[#D4AF37] border-[#D4AF37] text-[#2C1810]" : "bg-white border-[#e5d9c3] text-[#8a7561]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {doneInvitations.length === 0 ? (
              <p className="text-sm text-[#8a7561] text-center py-10">
                ما أكو دعوات مكتملة. اضغطي على علامة ✓ بأي دعوة حتى تظهر هنا.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {doneInvitations.map((inv) => (
                  <InvitationRow
                    key={inv.id}
                    inv={inv}
                    nextId={nextId}
                    deletingId={deletingId}
                    setDeletingId={setDeletingId}
                    onDelete={handleDelete}
                    onEdit={startEdit}
                    onCopyAsPrivate={startCopyAsPrivate}
                    onDesignEdit={setDesignEditingInv}
                    onToggleFavorite={handleToggleFavorite}
 onToggleFlag={handleToggleFlag}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === "expired" && !editing && !creating && (
          <>
            <div>
              <h2 className="text-base font-bold">⌛ انتهى</h2>
              <p className="text-sm text-[#8a7561] mt-1">
                الدعوات اللي مرّ موعد مناسبتها (عامة وخاصة) انتقلت هنا تلقائياً. إذا غيّرتي موعدها لتاريخ قادم ترجع مكانها.
              </p>
            </div>

            {deleteError && (
              <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
                {deleteError}
              </div>
            )}

            {expiredInvitations.length === 0 ? (
              <p className="text-sm text-[#8a7561] text-center py-10">
                ما أكو دعوات منتهية.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {expiredInvitations.map((inv) => (
                  <InvitationRow
                    key={inv.id}
                    inv={inv}
                    nextId={nextId}
                    deletingId={deletingId}
                    setDeletingId={setDeletingId}
                    onDelete={handleDelete}
                    onEdit={startEdit}
                    onCopyAsPrivate={startCopyAsPrivate}
                    onDesignEdit={setDesignEditingInv}
                    onToggleFavorite={handleToggleFavorite}
 onToggleFlag={handleToggleFlag}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === "private" && !editing && !creating && (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">الدعوات الخاصة</h2>
              <button
                onClick={() => setCreating(true)}
                className="px-5 py-2.5 rounded-full text-sm font-bold bg-[#D4AF37] text-[#2C1810]"
              >
                + إنشاء دعوة خاصة
              </button>
            </div>
            <p className="text-sm text-[#8a7561] -mt-3">
              هذي الدعوات ما تظهر بشبكة الدعوات بالصفحة الرئيسية — توصل
              بس لمن عنده رابط المعاينة المباشر (?preview=ID).
            </p>

            {deleteError && (
              <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
                {deleteError}
              </div>
            )}

            <div className="space-y-3">
              {privateInvitations.length === 0 && (
                <p className="text-sm text-[#8a7561] text-center py-10">
                  ما أكو دعوات خاصة بعد. تكدر تسوّي وحدة جديدة، أو تحدد
                  خيار "دعوة خاصة" بنموذج تعديل أي دعوة عامة.
                </p>
              )}
              {groupByMonth(privateInvitations).map((g) => (
                <div key={g.label} className="space-y-3">
                  <h3 className="text-sm font-bold text-[#8a7561] pt-2 border-b border-[#e5d9c3] pb-1">
                    {g.label} <span className="font-normal">({g.items.length})</span>
                  </h3>
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {g.items.map((inv) => (
                      <InvitationRow
                        key={inv.id}
                        inv={inv}
                        nextId={nextId}
                        deletingId={deletingId}
                        setDeletingId={setDeletingId}
                        onDelete={handleDelete}
                        onEdit={startEdit}
                        onCopyAsPrivate={startCopyAsPrivate}
                        onDesignEdit={setDesignEditingInv}
                        onToggleFavorite={handleToggleFavorite}
 onToggleFlag={handleToggleFlag}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {creating && (
          <InvitationForm
            initial={{
              ...emptyInvitation(nextId),
              isPrivate: activeTab === "private",
            }}
            isNew
            onCancel={closeForm}
            onSaved={handleSaved}
          />
        )}

        {editing && (
          <InvitationForm
            initial={editing}
            isNew={editingIsNew}
            onCancel={closeForm}
            onSaved={handleSaved}
          />
        )}
      </div>

      {designEditingInv && (
        <DesignPanel
          invitation={designEditingInv}
          onClose={() => setDesignEditingInv(null)}
          onSaved={onRefresh}
          customFonts={siteSettings.customFonts || []}
        />
      )}

      {designEditingHome && (
        <HomePageDesignPanel
          invitations={invitations}
          siteSettings={siteSettings}
          onClose={() => setDesignEditingHome(false)}
          onSaved={onSiteSettingsRefresh}
        />
      )}
    </div>
  )
}
