import { BufferTarget, Conversion, Input, BlobSource, ALL_FORMATS, Mp4OutputFormat, Output } from "mediabunny"

// ضغط الفيديو داخل المتصفح قبل الرفع (WebCodecs): H.264 + AAC بصيغة mp4،
// الضلع الأقصر بحد أقصى 720 بكسل وبت ريت ~1.6 ميغابت. لو المتصفح ما يدعم
// أو فشل الضغط أو طلعت النتيجة أكبر، نرجّع الملف الأصلي بدون ما نكسر الرفع.
const MIN_SIZE = 3 * 1024 * 1024
const MAX_SHORT_SIDE = 720

export async function compressVideo(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<File> {
  if (!file.type.startsWith("video/") || file.size < MIN_SIZE) return file
  if (typeof VideoEncoder === "undefined") return file
  try {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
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
        const opts: { codec: "avc"; bitrate: number; width?: number; height?: number; fit?: "fill" } = {
          codec: "avc",
          bitrate: 1_600_000,
        }
        if (short > MAX_SHORT_SIDE) {
          const k = MAX_SHORT_SIDE / short
          opts.width = Math.round((w * k) / 2) * 2
          opts.height = Math.round((h * k) / 2) * 2
          opts.fit = "fill"
        }
        return opts
      },
      audio: { codec: "aac", bitrate: 96_000 },
    })
    // لا نفقد الصوت بصمت: لو المتصفح ما يقدر يرمّز الصوت نرفع الأصلي.
    if (conversion.discardedTracks.some((d) => d.track.type === "audio")) return file
    if (!conversion.isValid) return file
    conversion.onProgress = (p) => onProgress?.(Math.round(p * 100))
    await conversion.execute()
    const buf = (output.target as BufferTarget).buffer
    if (!buf || buf.byteLength === 0 || buf.byteLength >= file.size * 0.9) return file
    const name = file.name.replace(/\.[^.]+$/, "") + ".mp4"
    return new File([buf], name, { type: "video/mp4" })
  } catch (e) {
    console.warn("compressVideo failed, uploading original", e)
    return file
  }
}
