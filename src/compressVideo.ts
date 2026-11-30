import { BufferTarget, Quality, Conversion, Input, BlobSource, ALL_FORMATS, Mp4OutputFormat, Output } from "mediabunny"

// ضغط الفيديو داخل المتصفح قبل الرفع (WebCodecs): H.264 + AAC بصيغة mp4،
// نستهدف حجم نهائي ~5.5 MB (بين 5 و6) ونحافظ على الدقة (الضلع الأقصر
// حتى 1080 بكسل) والبت ريت يُحسب من مدة الفيديو. لو المتصفح ما يدعم
// أو فشل الضغط أو طلعت النتيجة أكبر، نرجّع الملف الأصلي بدون ما نكسر الرفع.
export const MIN_SIZE = 6 * 1024 * 1024 // الأصغر من 6 MB ما نلمسه
const TARGET_BYTES = 5.5 * 1024 * 1024
const MAX_OK_BYTES = 6 * 1024 * 1024
const MAX_SHORT_SIDE = 1080
const AUDIO_BITRATE = 96_000

export async function compressVideo(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<File> {
  if (!file.type.startsWith("video/") || file.size < MIN_SIZE) return file
  if (typeof VideoEncoder === "undefined") return file
  try {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
    const duration = Math.max(1, await input.computeDuration())
    let videoBitrate = Math.round(
      Math.min(14_000_000, Math.max(1_200_000, (TARGET_BYTES * 8) / duration - AUDIO_BITRATE)),
    )
    let buf: ArrayBuffer | null = null
    // المرمّز أحياناً يتجاوز البت ريت المطلوب، فنعيد المحاولة (حتى 3 مرات) بعد تعديل البت ريت
    for (let attempt = 0; attempt < 3; attempt++) {
      const output = new Output({
        format: new Mp4OutputFormat({ fastStart: "in-memory" }),
        target: new BufferTarget(),
      })
      const conversion = await Conversion.init({
        input,
        output,
        video: (track) => {
          const w = track.displayWidth
          const h = track.displayHeight
          const short = Math.min(w, h)
          const opts: { codec: "avc"; bitrate: Quality; width?: number; height?: number; fit?: "fill" } = {
            codec: "avc",
            bitrate: new Quality({ bitrate: videoBitrate, bitrateMode: "constant" }),
          }
          if (short > MAX_SHORT_SIDE) {
            const k = MAX_SHORT_SIDE / short
            opts.width = Math.round((w * k) / 2) * 2
            opts.height = Math.round((h * k) / 2) * 2
            opts.fit = "fill"
          }
          return opts
        },
        audio: { codec: "aac", bitrate: AUDIO_BITRATE },
      })
      // لا نفقد الصوت بصمت: لو المتصفح ما يقدر يرمّز الصوت نرفع الأصلي.
      if (conversion.discardedTracks.some((d) => d.track.type === "audio")) return file
      if (!conversion.isValid) return file
      conversion.onProgress = (p) => onProgress?.(Math.round(((attempt + p) / 3) * 100))
      await conversion.execute()
      buf = (output.target as BufferTarget).buffer
      if (!buf || buf.byteLength === 0) return file
      if (buf.byteLength <= MAX_OK_BYTES) break
      videoBitrate = Math.max(800_000, Math.round(videoBitrate * (TARGET_BYTES / buf.byteLength) * 0.95))
    }
    if (!buf || buf.byteLength >= file.size * 0.9) return file
    const name = file.name.replace(/\.[^.]+$/, "") + ".mp4"
    return new File([buf], name, { type: "video/mp4" })
  } catch (e) {
    console.warn("compressVideo failed, uploading original", e)
    return file
  }
}
