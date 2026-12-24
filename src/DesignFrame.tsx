import { useEffect, useMemo, useRef, useState, ReactNode } from "react"
import { Invitation, TextStyle, CustomFont } from "./types"
import InvitationFullView from "./InvitationView"
import { uploadMedia } from "./backend"
import { EditModeContext, EditModeValue, BackgroundSectionOption } from "./LiveEditor"

// ---------------------------------------------------------------------------
// داخل الإطار (iframe ?designframe=1): يعرض الدعوة بوضع التعديل بعرض جوال حقيقي.
// الحالة والأوامر تمر بالرسائل مع DesignPanel (النافذة الأم) اللي تعرض لوحات
// التحكم خارج الدعوة. FrameBridge (داخل LiveEditor) هو الطرف الثاني.
// ---------------------------------------------------------------------------
export function DesignFrame() {
  const [init, setInit] = useState<{ invitation: Invitation; customFonts: CustomFont[] } | null>(null)
  const [styles, setStyles] = useState<Record<string, TextStyle>>({})

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      if (e.data?.type !== "design-init") return
      setStyles(e.data.invitation?.textStyles || {})
      setInit({ invitation: e.data.invitation, customFonts: e.data.customFonts || [] })
    }
    window.addEventListener("message", onMsg)
    window.parent.postMessage({ type: "design-ready" }, window.location.origin)
    return () => window.removeEventListener("message", onMsg)
  }, [])

  if (!init) return <div style={{ position: "fixed", inset: 0, background: "#0D0706" }} />
  return (
    <div className="fixed inset-0 flex flex-col w-full h-full bg-[#0D0706]">
      <InvitationFullView
        inv={{ ...init.invitation, textStyles: styles }}
        onClose={() => {}}
        editable
        onStylesChange={setStyles}
        customFonts={init.customFonts}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// بالنافذة الأم: يمسك الاتصال بالإطار ويوفّر نفس واجهة useEditMode للوحات
// (EditPanel / BackgroundsMenu) فتشتغل برّا الدعوة بدون أي تغيير بكودها.
// ---------------------------------------------------------------------------
interface RemoteState {
  styles: Record<string, TextStyle>
  selectedId: string | null
  activeTab: any
  zoom: number
  canUndo: boolean
  canRedo: boolean
}

async function uploadDesignImage(file: File): Promise<string> {
  const res = await uploadMedia(file, "design-uploads")
  if (!res.success || !res.url) {
    throw new Error(
      res.bucketMissing
        ? "تخزين الوسائط غير مفعّل بعد بحساب Supabase — راجع تعليمات الإعداد."
        : res.error || "تعذر رفع الصورة، حاول مرة أخرى",
    )
  }
  return res.url
}

export function useDesignBridge(
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
  invitation: Invitation,
  customFonts: CustomFont[],
) {
  const [state, setState] = useState<RemoteState>({
    styles: invitation.textStyles || {},
    selectedId: null,
    activeTab: null,
    zoom: 1,
    canUndo: false,
    canRedo: false,
  })
  const [sections, setSections] = useState<BackgroundSectionOption[]>([])
  const stylesRef = useRef(state.styles)
  stylesRef.current = state.styles

  const post = (msg: any) => iframeRef.current?.contentWindow?.postMessage(msg, window.location.origin)

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      if (e.source !== iframeRef.current?.contentWindow) return
      const d = e.data
      if (d?.type === "design-ready") {
        post({ type: "design-init", invitation: { ...invitation, textStyles: stylesRef.current }, customFonts })
      } else if (d?.type === "design-state") {
        setState(d.state)
      } else if (d?.type === "design-sections") {
        setSections(d.sections || [])
      }
    }
    window.addEventListener("message", onMsg)
    return () => window.removeEventListener("message", onMsg)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invitation.id, customFonts])

  // اختصارات لوحة المفاتيح لما يكون التركيز بالنافذة الأم (بعد ما تضغطين على اللوحة)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.tagName === "INPUT" || t?.tagName === "TEXTAREA" || t?.tagName === "SELECT" || t?.isContentEditable) return
      const mod = e.ctrlKey || e.metaKey
      const isUndo = mod && e.key.toLowerCase() === "z"
      const isArrow = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)
      if (!isUndo && !isArrow) return
      e.preventDefault()
      post({ type: "design-key", key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey })
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const call = (fn: string, ...args: any[]) => post({ type: "design-call", fn, args })

  const value: EditModeValue = {
    editable: true,
    styles: state.styles,
    selectedId: state.selectedId,
    activeTab: state.activeTab,
    zoom: state.zoom,
    canUndo: state.canUndo,
    canRedo: state.canRedo,
    setSelectedId: (id) => call("setSelectedId", id),
    updateStyle: (id, patch) => call("updateStyle", id, patch),
    resetStyle: (id) => call("resetStyle", id),
    duplicateElement: (id) => call("duplicateElement", id),
    setSectionCopies: (k, n, src, empty) => call("setSectionCopies", k, n, src, empty),
    addText: () => call("addText"),
    addImage: (url: string) => call("addImage", url),
    undo: () => call("undo"),
    redo: () => call("redo"),
    setActiveTab: (t) => call("setActiveTab", t),
    setZoom: (z) => call("setZoom", z),
    onUploadImage: uploadDesignImage,
    customFonts: customFonts as any,
    previewReveal: (id, reveal, speed) => call("previewReveal", id, reveal, speed),
  }

  return { styles: state.styles, sections, value }
}

export function RemoteEditProvider({ value, children }: { value: EditModeValue; children: ReactNode }) {
  const v = useMemo(() => value, [value])
  return <EditModeContext.Provider value={v}>{children}</EditModeContext.Provider>
}
