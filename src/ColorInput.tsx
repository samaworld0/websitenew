import { useEffect, useState } from "react"
import type { CSSProperties, InputHTMLAttributes } from "react"

// بديل <input type="color">: المربع الملوّن + خانة كود اللون (HEX مثل #D4AF37) بدل أرقام RGB.
// نفس خصائص input العادي (value / onChange(e) مع e.target.value / style / disabled)، فيستبدل مكانه مباشرة.
const norm = (v: string): string | null => {
  let t = v.trim().replace(/^#?/, "")
  if (/^[0-9a-fA-F]{3}$/.test(t)) t = t.split("").map((c) => c + c).join("")
  return /^[0-9a-fA-F]{6}$/.test(t) ? `#${t.toLowerCase()}` : null
}

export function ColorInput({ value, onChange, style, disabled, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  const cur = String(value ?? "#000000")
  const [draft, setDraft] = useState(cur)
  useEffect(() => setDraft(cur), [cur])
  const emit = (v: string) => onChange?.({ target: { value: v }, currentTarget: { value: v } } as any)
  const wrap: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, verticalAlign: "middle" }
  return (
    <span style={wrap}>
      <input {...rest} type="color" value={cur.length === 7 ? cur : (norm(cur) || "#000000")} disabled={disabled} onChange={(e) => emit(e.target.value)} style={style} />
      <input
        type="text"
        dir="ltr"
        spellCheck={false}
        maxLength={7}
        disabled={disabled}
        value={draft}
        placeholder="#RRGGBB"
        onChange={(e) => {
          setDraft(e.target.value)
          const n = norm(e.target.value)
          if (n) emit(n)
        }}
        onBlur={() => setDraft(cur)}
        style={{
          width: 78,
          height: 28,
          padding: "0 6px",
          fontFamily: "ui-monospace, monospace",
          fontSize: 12,
          textTransform: "uppercase",
          background: "transparent",
          color: "inherit",
          border: "1px solid rgba(128,128,128,.5)",
          borderRadius: 6,
          opacity: disabled ? 0.4 : 1,
        }}
      />
    </span>
  )
}
