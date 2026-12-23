import type React from "react"

// نماذج الأسهم (تنختار من التصميم المباشر). كلها تتلوّن بلون السهم (currentColor).
export const ARROW_SHAPES: { id: string; label: string; vb: [number, number]; k: number; body: React.ReactNode }[] = [
  { id: "ring", k: 1.35, label: "سهم بدائرة (الافتراضي)", vb: [36, 36], body: <g stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" fill="none"><circle cx="18" cy="18" r="15.8" /><path d="M18 8.5 L18 25" /><path d="M11.5 19 L18 25.5 L24.5 19" /></g> },
  { id: "chevron", k: 1, label: "سهم رفيع", vb: [30, 18], body: <path d="M3 3 L15 15 L27 3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" /> },
  { id: "double", k: 1, label: "سهم مزدوج", vb: [30, 26], body: <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none"><path d="M3 3 L15 13 L27 3" /><path d="M3 13 L15 23 L27 13" /></g> },
  { id: "long", k: 0.5, label: "سهم بخط", vb: [20, 40], body: <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none"><path d="M10 3 L10 35" /><path d="M3 28 L10 36 L17 28" /></g> },
  { id: "circle", k: 0.9, label: "سهم بدائرة", vb: [36, 36], body: <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"><circle cx="18" cy="18" r="15.5" /><path d="M11 15 L18 22 L25 15" /></g> },
  { id: "triangle", k: 0.85, label: "مثلث", vb: [26, 18], body: <path d="M2 3 L24 3 L13 16 Z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /> },
  { id: "mouse", k: 0.55, label: "ماوس", vb: [24, 38], body: <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none"><rect x="2.5" y="2.5" width="19" height="33" rx="9.5" /><path d="M12 9 L12 15" /></g> },
]
export function ArrowShapeSvg({ shape, width, label }: { shape?: string; width: number; label?: boolean }) {
  const sh = ARROW_SHAPES.find((x) => x.id === shape) || ARROW_SHAPES[0]
  const w = width * sh.k // نوحّد الحجم الظاهري بين الأشكال الطويلة والعريضة
  return (
    <svg width={w} height={(w * sh.vb[1]) / sh.vb[0]} viewBox={`0 0 ${sh.vb[0]} ${sh.vb[1]}`} fill="none" aria-hidden={label ? undefined : true}>
      {sh.body}
    </svg>
  )
}

