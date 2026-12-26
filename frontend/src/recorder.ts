// People stop to think in the middle of an answer. After the first limit they see a countdown, after the second the answer is sent.
const THINK_MS = 2500
const PAUSE_MS = 7000
const LONGEST_MS = 240_000
const NOTHING_SAID_MS = 120_000

export type Recording = { finish: () => void; cancel: () => void }

/**
 * Records one answer and finishes by itself when the person has spoken and then pauses.
 * `onPause` gets the seconds until that happens, or null when the person is talking.
 */
export function record(
  stream: MediaStream,
  isMuted: () => boolean,
  onAnswer: (audio: Blob) => void,
  onPause: (seconds: number | null) => void,
): Recording {
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t))
  const recorder = new MediaRecorder(new MediaStream(stream.getAudioTracks()), { mimeType: type, audioBitsPerSecond: 32_000 })
  const chunks: Blob[] = []
  const meter = loudness(stream)
  const started = Date.now()
  let lastVoice = 0
  let quietest = 1
  let cancelled = false
  let shown: number | null = null

  const timer = setInterval(() => {
    const level = meter.read()
    const now = Date.now()
    // Every room and microphone is different, so "voice" means clearly louder than the quietest recent moment.
    if (!isMuted() && level > 0) quietest = Math.min(quietest * 1.005, level)
    if (level > Math.max(0.01, quietest * 3)) lastVoice = now
    if (isMuted() && lastVoice) lastVoice = now
    const quiet = lastVoice ? now - lastVoice : 0
    const seconds = quiet > THINK_MS ? Math.max(1, Math.ceil((PAUSE_MS - quiet) / 1000)) : null
    if (seconds !== shown) onPause((shown = seconds))
    if (quiet > PAUSE_MS || now - started > (lastVoice ? LONGEST_MS : NOTHING_SAID_MS)) finish()
  }, 100)

  recorder.ondataavailable = (event) => chunks.push(event.data)
  recorder.onstop = () => {
    if (!cancelled) onAnswer(new Blob(chunks, { type: recorder.mimeType }))
  }
  recorder.start()

  function finish() {
    clearInterval(timer)
    if (shown !== null) onPause((shown = null))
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
