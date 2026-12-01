// تحويل الصور إلى WebP داخل المتصفح (canvas). نتجاوز: webp أصلاً، gif (ممكن
// يكون متحرك)، svg. لو الناتج أكبر من الأصلي أو المتصفح ما يدعم WebP نرجّع
// الأصلي. الشفافية محفوظة، والحد الأقصى للضلع الأطول 2560 بكسل.
const MAX_SIDE = 2560

export function isConvertibleImage(f: { type: string; name?: string }) {
  if (/^image\/(jpeg|jpg|png|bmp|tiff|pjpeg|x-png)$/i.test(f.type)) return true
  return !f.type && /\.(jpe?g|png|jfif|bmp|tiff?)$/i.test(f.name || "")
}

export async function convertToWebp(file: File, quality = 0.86): Promise<File> {
  if (!isConvertibleImage(file)) return file
  try {
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * k))
    const h = Math.max(1, Math.round(bmp.height * k))
    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")
    if (!ctx) return file
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/webp", quality))
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file
    const name = file.name.replace(/\.[^.]+$/, "") + ".webp"
    return new File([blob], name, { type: "image/webp" })
  } catch (e) {
    console.warn("convertToWebp failed, using original", e)
    return file
  }
}
