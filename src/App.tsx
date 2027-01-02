import LinkStopped from "./LinkStopped"
import { DesignFrame } from "./DesignFrame"
import { useState, useEffect } from "react"
import { Invitation } from "./types"
import { defaultSiteSettings } from "./data"
import { loadInvitations, loadSiteSettings } from "./backend"
import AdminPanel from "./AdminPanel"
import HomePage from "./HomePage"
import InvitationFullView from "./InvitationView"
import { ScanPage, DoorPage, GuestListPage } from "./rsvpQr"
import { trackView } from "./views"
import TryPage, { TrialView } from "./TryPage"
import { RsvpFormPage, RsvpStandalonePage, RsvpDemoPage } from "./RsvpFormPage"

// App.tsx مسؤول فقط عن التوجيه (routing) بين:
// 1) لوحة التحكم (?admin=1)
// 2) عرض دعوة كاملة (?preview=ID)
// 3) الواجهة الرئيسية (HomePage) — بملفها المستقل src/HomePage.tsx
function AppInner() {
  // نبدأ بـ null (مو seedInvitations) حتى ما نعرض بيانات وهمية/تجريبية
  // ولو للحظة وحدة قبل ما توصل بيانات Supabase الحقيقية — بدل الفلاش
  // (ظهور بيانات مختلفة ثم استبدالها ببياناتك الفعلية). null = لسه
  // التحميل الأول ما خلص.
  const [allInvitations, setAllInvitations] = useState<Invitation[] | null>(
    null,
  )
  const [siteSettings, setSiteSettings] = useState(defaultSiteSettings)

  const [loadFailed, setLoadFailed] = useState(false)
  const loadAll = () => {
    setLoadFailed(false)
    loadInvitations().then((list) => {
      if (list) setAllInvitations(list)
      else setLoadFailed(true)
    })
  }
  useEffect(() => {
    loadAll()
    loadSiteSettings().then(setSiteSettings)
  }, [])

  // اسم الموقع بتبويب المتصفح (title) وأيقونة التبويب (favicon) — نحدّثهم
  // تلقائياً من إعدادات الموقع (لوحة التحكم → إعدادات الواجهة). لو رفعت
  // صورة شعار (logoImageUrl) نستخدمها كأيقونة مباشرة، وإلا نولّد أيقونة
  // بسيطة من الإيموجي/الرمز النصي (logoIcon) بدالها.
  // عدّاد الزيارات (للرابط العام فقط، مو لوحة الإدارة)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    const id = p.get("preview")
    if (id && /^\d+$/.test(id) && p.get("admin") !== "1") trackView(Number(id))
  }, [])

  useEffect(() => {
    document.title = siteSettings.siteName
      ? `${siteSettings.siteName} | للدعوات الألكترونية`
      : "سما | للدعوات الألكترونية"

    let iconHref = siteSettings.logoImageUrl || ""
    if (!iconHref) {
      const icon = siteSettings.logoIcon || "🌸"
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="50%" y="54%" font-size="46" text-anchor="middle" dominant-baseline="middle">${icon}</text></svg>`
      iconHref = `data:image/svg+xml,${encodeURIComponent(svg)}`
    }

    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']")
    if (!link) {
      link = document.createElement("link")
      link.rel = "icon"
      document.head.appendChild(link)
    }
    link.href = iconHref
  }, [siteSettings.siteName, siteSettings.logoIcon, siteSettings.logoImageUrl])

  const urlParams = new URLSearchParams(window.location.search)
  const previewId = urlParams.get("preview")
  const previewInv = allInvitations?.find(
    (inv) => inv.id.toString() === previewId,
  )
  const skipIntro = urlParams.get("skipIntro") === "1"
  const isAdmin = urlParams.get("admin") === "1"

  const handlePreview = (inv: Invitation) => {
    window.location.href = `${window.location.pathname}?preview=${inv.id}`
  }

  // لسه ما وصلت بيانات Supabase الحقيقية (أول تحميل) — نعرض شاشة تحميل
  // بسيطة بدل ما نعرض بيانات وهمية مؤقتة.
  if (allInvitations === null && loadFailed) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: "#fefcf8" }}
        dir="rtl"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="text-sm text-[#8a7561]">تعذّر تحميل البيانات — تأكد من الاتصال بالإنترنت</span>
          <button
            onClick={loadAll}
            className="px-5 py-2 rounded-full text-sm font-bold bg-[#D4AF37] text-[#2C1810]"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    )
  }

  if (allInvitations === null) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: "#fefcf8" }}
        dir="rtl"
      >
        <div className="flex flex-col items-center gap-3">
          <div
            className="w-9 h-9 rounded-full border-2 border-[#D4AF37] border-t-transparent animate-spin"
            aria-hidden
          />
          <span className="text-sm text-[#8a7561]">...جارٍ التحميل</span>
        </div>
      </div>
    )
  }

  if (isAdmin) {
    return (
      <AdminPanel
        invitations={allInvitations}
        onRefresh={() => loadInvitations().then((list) => list && setAllInvitations(list))}
        siteSettings={siteSettings}
        onSiteSettingsRefresh={() => loadSiteSettings().then(setSiteSettings)}
      />
    )
  }

  if (previewInv?.textStyles?.["link-off"]?.hidden) return <LinkStopped />

  if (previewInv) {
    return (
      <InvitationFullView
        inv={previewInv}
        onClose={() => {
          window.location.href = window.location.pathname
        }}
        customFonts={siteSettings.customFonts}
        skipIntro={skipIntro}
      />
    )
  }

  return (
    <HomePage
      invitations={allInvitations}
      siteSettings={siteSettings}
      onPreview={handlePreview}
    />
  )
}

// على شاشات الكمبيوتر نعرض معاينة الدعوة داخل إطار بمقاس الآيفون (iframe)،
// عشان تظهر بالضبط مثل ما تظهر على الجوال (نفس الـ viewport والـ fixed
// والـ vh). الـ iframe يفتح نفس الرابط مع embed=1 عشان ما يتكرر الإطار.
function useViewport() {
  const get = () => ({ w: window.innerWidth, h: window.innerHeight })
  const [vp, setVp] = useState(get)
  useEffect(() => {
    const onResize = () => setVp(get())
    window.addEventListener("resize", onResize)
    window.addEventListener("orientationchange", onResize)
    return () => {
      window.removeEventListener("resize", onResize)
      window.removeEventListener("orientationchange", onResize)
    }
  }, [])
  return vp
}

const PHONE_W = 430

export default function App() {
  const { w, h } = useViewport()
  const p = new URLSearchParams(window.location.search)
  const scanId = p.get("scan")
  const doorKey = p.get("door")
  if (p.get("designframe") === "1") return <DesignFrame />
  if (scanId) return <ScanPage id={scanId} />
  if (doorKey) return <DoorPage doorKey={doorKey} />
  if (p.get("rsvp") && /^\d+$/.test(p.get("rsvp")!)) return <RsvpFormPage id={p.get("rsvp")!} />
  if (p.get("formdemo") && /^[a-z0-9]{3,32}$/i.test(p.get("formdemo")!)) return <RsvpDemoPage id={p.get("formdemo")!} />
  if (p.get("form") && /^[a-z0-9]{6,32}$/i.test(p.get("form")!)) return <RsvpStandalonePage formId={p.get("form")!} />
  if (p.get("try") === "1") return <TryPage />
  if (p.get("trial")) return <TrialView id={p.get("trial")!} />
  const guestsKey = p.get("guests")
  if (guestsKey) return <GuestListPage viewKey={guestsKey} />
  const needFrame =
    !!p.get("preview") &&
    p.get("admin") !== "1" &&
    p.get("embed") !== "1" &&
    w >= 500

  if (!needFrame) return <AppInner />

  p.set("embed", "1")
  const src = `${window.location.pathname}?${p.toString()}`

  // شاشة عمودية: نعرض نسخة الجوال مكبّرة لتملأ عرض الشاشة كاملاً (بدون جوانب)
  if (h > w) {
    const scale = w / PHONE_W
    return (
      <div
        dir="ltr"
        style={{ width: "100vw", height: "100dvh", overflow: "hidden", background: "#000" }}
      >
        <iframe
          src={src}
          title="معاينة الدعوة"
          allow="autoplay; fullscreen"
          style={{
            width: PHONE_W,
            height: h / scale,
            border: 0,
            display: "block",
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        />
      </div>
    )
  }

  // شاشة أفقية: عمود بعرض الجوال بالوسط
  return (
    <div
      style={{
        height: "100dvh",
        background: "#14110f",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          height: "min(100dvh, 932px)",
          width: PHONE_W,
          maxWidth: "100%",
          overflow: "hidden",
          background: "#000",
        }}
      >
        <iframe
          src={src}
          title="معاينة الدعوة"
          allow="autoplay; fullscreen"
          style={{ width: "100%", height: "100%", border: 0, display: "block" }}
        />
      </div>
    </div>
  )
}
