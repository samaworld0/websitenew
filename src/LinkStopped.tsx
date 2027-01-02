// صفحة الضيف لما تكون الدعوة موقوفة من لوحة التحكم
export default function LinkStopped() {
  return (
    <div dir="rtl" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, padding: 24, textAlign: "center", background: "#fefcf8", color: "#4A2B32" }}>
      <div style={{ fontSize: 44 }} aria-hidden>🔒</div>
      <h1 style={{ fontSize: 24, fontWeight: 700, fontFamily: "Amiri, serif" }}>الرابط متوقف</h1>
      <p style={{ color: "#8a7561" }}>هذي الدعوة غير متاحة حالياً</p>
    </div>
  )
}
