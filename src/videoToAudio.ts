// تحويل فيديو إلى ملف صوتي MP3 داخل المتصفح قبل الرفع: ناخذ الصوت بس ونرفعه،
// والفيديو ما ينرفع أبداً (فما ياخذ مساحة بالتخزين).
const MAX_VIDEO_MB = 400

export const isVideoFile = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(f.name)

export async function decodeVideoAudio(file: File, onStatus?: (t: string) => void): Promise<AudioBuffer> {
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`الفيديو كبير (أكثر من ${MAX_VIDEO_MB} ميجا)، قصّيه أو صغّريه قبل الرفع`)
  const Ctx: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext
  if (!Ctx) throw new Error("المتصفح ما يدعم تحويل الصوت")
  onStatus?.("جاري استخراج الصوت من الفيديو...")
  const ctx = new Ctx()
  try {
    const data = await file.arrayBuffer()
    return await new Promise<AudioBuffer>((res, rej) => ctx.decodeAudioData(data, res, rej))
  } catch {
    throw new Error("ما قدرت أستخرج الصوت من هذا الفيديو (صيغته غير مدعومة بالمتصفح). جربي متصفح ثاني أو حوّليه لصوت قبل الرفع")
  } finally {
    ctx.close().catch(() => {})
  }
}

// يرمّز المقطع المختار (من start إلى end بالثواني) إلى MP3
export async function encodeMp3(
  buf: AudioBuffer,
  fileName: string,
  start = 0,
  end = buf.duration,
  onStatus?: (t: string) => void,
): Promise<File> {
  onStatus?.("جاري تحويل الصوت إلى MP3...")
  const { Mp3Encoder } = await import("@breezystack/lamejs")
  const ch = Math.min(2, buf.numberOfChannels)
  const enc = new Mp3Encoder(ch, buf.sampleRate, 128)
  const a = Math.max(0, Math.floor(start * buf.sampleRate))
  const b = Math.min(buf.length, Math.ceil(end * buf.sampleRate))
  const toI16 = (f: Float32Array) => {
    const o = new Int16Array(f.length)
    for (let i = 0; i < f.length; i++) {
      const s = Math.max(-1, Math.min(1, f[i]))
      o[i] = s < 0 ? s * 0x8000 : s * 0x7fff
    }
    return o
  }
  const left = toI16(buf.getChannelData(0).subarray(a, b))
  const right = ch === 2 ? toI16(buf.getChannelData(1).subarray(a, b)) : undefined
  const parts: Uint8Array[] = []
  const BLOCK = 1152 * 40
  for (let i = 0; i < left.length; i += BLOCK) {
    const out = right
      ? enc.encodeBuffer(left.subarray(i, i + BLOCK), right.subarray(i, i + BLOCK))
      : enc.encodeBuffer(left.subarray(i, i + BLOCK))
    if (out.length) parts.push(new Uint8Array(out))
    if ((i / BLOCK) % 25 === 0) {
      onStatus?.(`جاري تحويل الصوت إلى MP3... ${Math.round((i / left.length) * 100)}%`)
      await new Promise((r) => setTimeout(r, 0)) // نخلي الصفحة تتنفس
    }
  }
  const endBuf = enc.flush()
  if (endBuf.length) parts.push(new Uint8Array(endBuf))
  const base = fileName.replace(/\.[^.]+$/, "") || "music"
  return new File(parts as BlobPart[], `${base}.mp3`, { type: "audio/mpeg" })
}

export async function videoToMp3(file: File, onStatus?: (t: string) => void): Promise<File> {
  const buf = await decodeVideoAudio(file, onStatus)
  return encodeMp3(buf, file.name, 0, buf.duration, onStatus)
}

export const fmtTime = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`
