const PAUSE_MS = 2500
const LONGEST_MS = 120_000

export type Recording = { finish: () => void; cancel: () => void }

/** Records one answer and finishes by itself when the person has spoken and then pauses. */
export function record(stream: MediaStream, isMuted: () => boolean, onAnswer: (audio: Blob) => void): Recording {
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t))
  const recorder = new MediaRecorder(new MediaStream(stream.getAudioTracks()), { mimeType: type, audioBitsPerSecond: 32_000 })
  const chunks: Blob[] = []
  const meter = loudness(stream)
  const started = Date.now()
  let lastVoice = 0
  let quietest = 1
  let cancelled = false

  const timer = setInterval(() => {
    const level = meter.read()
    const now = Date.now()
    // Every room and microphone is different, so "voice" means clearly louder than the quietest recent moment.
    if (!isMuted() && level > 0) quietest = Math.min(quietest * 1.005, level)
    if (level > Math.max(0.01, quietest * 3)) lastVoice = now
    if (isMuted() && lastVoice) lastVoice = now
    if ((lastVoice && now - lastVoice > PAUSE_MS) || now - started > LONGEST_MS) finish()
  }, 100)

  recorder.ondataavailable = (event) => chunks.push(event.data)
  recorder.onstop = () => {
    if (!cancelled) onAnswer(new Blob(chunks, { type: recorder.mimeType }))
  }
  recorder.start()

  function finish() {
    clearInterval(timer)
    meter.close()
    if (recorder.state !== 'inactive') recorder.stop()
  }
  return {
    finish,
    cancel: () => {
      cancelled = true
      finish()
    },
  }
}

/** The loudness of the microphone right now, from 0 to 1. */
export function loudness(stream: MediaStream) {
  const context = new AudioContext()
  const analyser = context.createAnalyser()
  const samples = new Float32Array(analyser.fftSize)
  context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(analyser)
  return {
    read: () => {
      analyser.getFloatTimeDomainData(samples)
      return Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)
    },
    close: () => void (context.state !== 'closed' && context.close()),
  }
}
