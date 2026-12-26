import {
  Clock, Ellipsis, Keyboard, Mic, MicOff, PhoneOff, RotateCcw, UserRound, Video, VideoOff, Volume2,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { api, ApiError } from '../api'
import { Logo } from '../App'
import { loudness, record, type Recording } from '../recorder'
import { Problem, useAction } from '../ui'

type Turn = { id: number; number: number; lead_in: string; text: string }
type Interview = {
  state: 'new' | 'running' | 'done' | 'human_requested' | 'other_browser'
  job_title: string
  minutes: number
  keep_audio_days: number
  question_count?: number
  seconds_left?: number
  turn?: Turn
}

export default function InterviewPage() {
  const path = `/interview/${useParams().token}`
  const [interview, setInterview] = useState<Interview>()
  const [error, setError] = useState<string>()
  const [agreed, setAgreed] = useState(false)
  const [stream, setStream] = useState<MediaStream | null>() // null: typing only
  const action = useAction()

  useEffect(() => {
    api<Interview>(path).then(setInterview, (reason) => setError(reason.message))
  }, [path])

  const finished = useCallback(() => {
    stream?.getTracks().forEach((track) => track.stop())
    setInterview((old) => old && { ...old, state: 'done' })
  }, [stream])

  if (!interview) return <Shell>{error ? <Problem>{error}</Problem> : <p>Loading</p>}</Shell>
  const { job_title: job, state } = interview

  if (state === 'done')
    return (
      <Shell job={job}>
        <h1>Your interview is finished</h1>
        <p>Thank you for your time. A recruiter will read your answers and contact you. You can close this page.</p>
      </Shell>
    )
  if (state === 'human_requested')
    return (
      <Shell job={job}>
        <h1>You asked for a human interview</h1>
        <p>The recruiter can see your request and will contact you. This does not lower your chances.</p>
      </Shell>
    )
  if (state === 'other_browser')
    return (
      <Shell job={job}>
        <h1>This interview is open somewhere else</h1>
        <p>It was started in another browser or on another device. Go back there, or ask the recruiter for a new link.</p>
      </Shell>
    )
  if (state === 'running' && stream !== undefined)
    return <Call path={path} interview={interview} stream={stream} onFinished={finished} />
  if (state === 'running' || agreed)
    return (
      <Shell job={job}>
        <DeviceTest
          again={state === 'running'}
          busy={action.busy}
          error={action.error}
          onReady={(devices) =>
            action.run(async () => {
              setInterview(await api<Interview>(`${path}/start`, 'POST'))
              setStream(devices)
            })
          }
        />
      </Shell>
    )
  return (
    <Shell job={job}>
      <Consent
        interview={interview}
        onAgree={() => setAgreed(true)}
        human={
          <button
            disabled={action.busy}
            onClick={() =>
              confirm('Ask for a human interview? The recruiter will contact you, and this link will stop working.') &&
              action.run(async () => setInterview(await api<Interview>(`${path}/human`, 'POST')))
            }
          >
            Ask for a human interview
          </button>
        }
      />
      <Problem>{action.error}</Problem>
    </Shell>
  )
}

function Shell({ job, wide, children }: { job?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className="candidate">
      <header>
        <Logo />
        <span className="soft">{job && `${job} interview`}</span>
      </header>
      <main className={wide ? 'call' : 'column'}>{children}</main>
    </div>
  )
}

function Consent({ interview, onAgree, human }: { interview: Interview; onAgree: () => void; human: ReactNode }) {
  const [ticked, setTicked] = useState(false)
  return (
    <>
      <h1>Before you start</h1>
      <p>
        This is a {interview.minutes} minute interview in English with an AI interviewer, not a person. It asks a question, you
        answer by speaking, and it replies when you pause. You can type instead at any time.
      </p>
      <h2>What happens with your answers</h2>
      <ul>
        <li>Your voice is recorded and turned into text. The recording is deleted after {interview.keep_audio_days} days.</li>
        <li>Your camera is shown only to you. Video is not saved, sent or analysed, and you can turn it off.</li>
        <li>The recording and text are processed by Groq, an AI service, or on our own server.</li>
        <li>AI marks your answers and writes a report. The text and the score are kept.</li>
        <li>The AI only makes a suggestion. A person makes the decision.</li>
        <li>You can ask the recruiter to delete everything about you.</li>
      </ul>
      <p>You need a quiet place, a microphone and about {interview.minutes + 5} minutes. The link works once.</p>
      <label className="tick">
        <input type="checkbox" checked={ticked} onChange={(event) => setTicked(event.target.checked)} />
        I have read this and I agree to do the AI interview.
      </label>
      <div className="actions">
        <button className="primary" disabled={!ticked} onClick={onAgree}>Continue</button>
        {human}
      </div>
    </>
  )
}

function CameraView({ stream }: { stream: MediaStream }) {
  const show = useCallback((video: HTMLVideoElement | null) => { if (video) video.srcObject = stream }, [stream])
  return <video ref={show} autoPlay playsInline muted aria-label="Your camera" />
}

function DeviceTest(props: { again: boolean; busy: boolean; error?: string; onReady: (stream: MediaStream | null) => void }) {
  const [stream, setStream] = useState<MediaStream>()
  const [problem, setProblem] = useState<string>()
  const [level, setLevel] = useState(0)
  const [heard, setHeard] = useState(false)
  const passedOn = useRef(false)

  async function allow() {
    setProblem(undefined)
    try {
      setStream(await navigator.mediaDevices.getUserMedia({ audio: true, video: true }))
    } catch {
      try {
        setStream(await navigator.mediaDevices.getUserMedia({ audio: true })) // no camera, or not allowed
      } catch {
        setProblem('The microphone cannot be used. Allow it in the address bar of your browser and try again, or type your answers.')
      }
    }
  }

  useEffect(() => {
    if (!stream) return
    const meter = loudness(stream)
    const timer = setInterval(() => {
      const now = meter.read()
      setLevel(now)
      if (now > 0.03) setHeard(true)
    }, 100)
    return () => {
      clearInterval(timer)
      meter.close()
      if (!passedOn.current) stream.getTracks().forEach((track) => track.stop())
    }
  }, [stream])

  function go(devices: MediaStream | null) {
    passedOn.current = devices !== null
    props.onReady(devices)
  }

  return (
    <>
      <h1>{props.again ? 'Continue your interview' : 'Test your camera and microphone'}</h1>
      <p>
        {props.again
          ? 'Your answers so far are saved. The clock is still running.'
          : 'Nothing is recorded on this page. The clock starts when you press Start interview.'}
      </p>
      <Problem>{problem ?? props.error}</Problem>
      {stream ? (
        <>
          <div className="test-camera">
            {stream.getVideoTracks().length ? <CameraView stream={stream} /> : <p>No camera found. You can go on without one.</p>}
          </div>
          <label className="field">
            Say something. The bar moves when we can hear you.
            <meter min={0} max={0.2} value={level} />
          </label>
          <p role="status">{heard ? 'Your microphone works.' : 'We have not heard you yet.'}</p>
          <button className="primary" disabled={props.busy} onClick={() => go(stream)}>
            {props.again ? 'Continue interview' : 'Start interview'}
          </button>
        </>
      ) : (
        <button className="primary" onClick={allow}>Turn on camera and microphone</button>
      )}
      <button disabled={props.busy} onClick={() => go(null)}>
        {props.again ? 'Continue by typing' : 'Start and type my answers'}
      </button>
    </>
  )
}

type Phase = 'speaking' | 'listening' | 'thinking'
const PHASES = {
  speaking: { icon: Volume2, words: 'Speaking', hint: 'You can answer when I have finished.' },
  listening: { icon: Mic, words: 'Listening', hint: 'Take your time. I will reply when you pause.' },
  thinking: { icon: Ellipsis, words: 'Thinking', hint: 'Thank you. My reply takes a few seconds.' },
}

function Call(props: { path: string; interview: Interview; stream: MediaStream | null; onFinished: () => void }) {
  const { path, stream, onFinished } = props
  const [interview, setInterview] = useState(props.interview)
  const [round, setRound] = useState(0) // goes up when the same question is played again
  const [phase, setPhase] = useState<Phase>('speaking')
  const [typing, setTyping] = useState(!stream)
  const [muted, setMuted] = useState(false)
  const [camera, setCamera] = useState(Boolean(stream?.getVideoTracks().length))
  const [error, setError] = useState<string>()
  const [unsent, setUnsent] = useState<FormData>()
  const recording = useRef<Recording>(undefined)
  const mutedNow = useRef(false)
  const turn = interview.turn!
  const over = interview.state === 'done'

  const send = useCallback(
    async (body: FormData) => {
      setPhase('thinking')
      setError(undefined)
      setUnsent(undefined)
      try {
        setInterview(await api<Interview>(`${path}/answer`, 'POST', body))
        setRound(0)
      } catch (reason) {
        const { status, message } = reason as ApiError
        setError(message)
        if ([400, 422, 503].includes(status)) setRound((n) => n + 1) // the server could not use it, so listen again
        else setUnsent(body) // the answer may not have arrived, so keep it
      }
    },
    [path],
  )

  // Play the question, then listen. After the closing words the interview is over.
  useEffect(() => {
    let current = true
    const audio = new Audio()
    async function play(part: string) {
      await new Promise<void>((resolve) => {
        audio.onended = audio.onerror = () => resolve()
        audio.src = `/api${path}/speech/${turn.id}/${part}`
        audio.play().catch(() => resolve()) // no sound is fine, the question is on the screen
      })
    }
    async function go() {
      setPhase('speaking')
      if (round === 0) await play('lead_in')
      if (current) await play('text')
      if (!current) return
      if (over) onFinished()
      else setPhase('listening')
    }
    go()
    return () => {
      current = false
      audio.pause()
    }
  }, [path, turn.id, round, over, onFinished])

  useEffect(() => {
    if (phase !== 'listening' || typing || !stream) return
    const mine = record(stream, () => mutedNow.current, (audio) => {
      const body = new FormData()
      body.set('turn_id', String(turn.id))
      body.set('audio', audio, 'answer')
      send(body)
    })
    recording.current = mine
    return mine.cancel
  }, [phase, typing, stream, turn.id, send])

  function sendTyped(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = new FormData(event.currentTarget)
    body.set('turn_id', String(turn.id))
    send(body)
  }

  function toggleMute() {
    mutedNow.current = !muted
    stream?.getAudioTracks().forEach((track) => (track.enabled = muted))
    setMuted(!muted)
  }

  async function toggleCamera() {
    if (!stream) return
    if (camera) {
      stream.getVideoTracks().forEach((track) => {
        track.stop() // also turns the camera light off
        stream.removeTrack(track)
      })
      setCamera(false)
    } else {
      try {
        const video = await navigator.mediaDevices.getUserMedia({ video: true })
        video.getVideoTracks().forEach((track) => stream.addTrack(track))
        setCamera(true)
      } catch {
        setError('The camera cannot be used. You can go on without it.')
      }
    }
  }

  async function end() {
    if (!confirm('End the interview now? Questions you have not answered count as 0.')) return
    try {
      await api(`${path}/end`, 'POST')
      onFinished()
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  const { icon: Icon, words, hint } = PHASES[phase]
  const yourTurn = phase === 'listening'
  return (
    <Shell job={interview.job_title} wide>
      <h1 className="hidden">{interview.job_title} interview</h1>
      <section aria-label="Interview progress">
        <div className="progress-head">
          <strong>Question {turn.number} of {props.interview.question_count}</strong>
          <TimeLeft key={turn.id} seconds={interview.seconds_left ?? 0} minutes={interview.minutes} />
        </div>
        <div className="progress" aria-hidden>
          {Array.from({ length: props.interview.question_count! }, (_, i) => <span key={i} className={i < turn.number ? 'past' : ''} />)}
        </div>
      </section>
      <section aria-label="Video call" className="tiles-call">
        <div className={`tile ${phase === 'speaking' ? 'active' : ''}`}>
          <span className="tile-name">AI interviewer</span>
          <span className={`orb ${phase}`}><Icon size={40} aria-hidden /></span>
          <div role="status">
            <p className="phase">{words}</p>
            <p className="soft">{yourTurn && typing ? 'Type your answer below.' : hint}</p>
          </div>
        </div>
        <div className={`tile camera ${yourTurn ? 'active' : ''}`}>
          {camera && stream ? <CameraView stream={stream} /> : <UserRound size={96} aria-hidden />}
          <span className="tile-name">You</span>
        </div>
      </section>
      <Problem>{error}</Problem>
      {unsent && <button className="primary" onClick={() => send(unsent)}>Send my answer again</button>}
      <section className="card" aria-label="Current question">
        <h2 className="soft">AI interviewer asked</h2>
        <p className="question">{turn.text}</p>
        {typing && !over && (
          <form key={turn.id} onSubmit={sendTyped}>
            <label className="field">
              Your answer
              <textarea name="text" rows={5} maxLength={5000} required />
            </label>
            <button className="primary" disabled={!yourTurn}>Send answer</button>
          </form>
        )}
        {yourTurn && (
          <div className="actions">
            <button className="link" onClick={() => setRound((n) => n + 1)}><RotateCcw size={18} aria-hidden /> Repeat question</button>
            {!typing && <button className="link" onClick={() => recording.current?.finish()}>I have finished my answer</button>}
          </div>
        )}
      </section>
      <section aria-label="Call controls" className="controls">
        <button disabled={!stream || over} onClick={() => setTyping(!typing)}>
          {typing ? <Mic size={22} aria-hidden /> : <Keyboard size={22} aria-hidden />}
          {typing ? 'Speak' : 'Type'}
        </button>
        <button disabled={!stream} onClick={toggleMute}>
          {muted ? <Mic size={22} aria-hidden /> : <MicOff size={22} aria-hidden />}
          {muted ? 'Unmute' : 'Mute'}
        </button>
        <button disabled={!stream} aria-label={camera ? 'Turn camera off' : 'Turn camera on'} onClick={toggleCamera}>
          {camera ? <VideoOff size={22} aria-hidden /> : <Video size={22} aria-hidden />}
          Camera
        </button>
        <button className="danger" disabled={over} aria-label="End interview" onClick={end}>
          <PhoneOff size={22} aria-hidden />
          End
        </button>
      </section>
      <p className="recorded"><span aria-hidden /> Voice is recorded. Video is not saved.</p>
    </Shell>
  )
}

function TimeLeft({ seconds, minutes }: { seconds: number; minutes: number }) {
  const [left, setLeft] = useState(seconds)
  useEffect(() => {
    const ends = Date.now() + seconds * 1000
    const timer = setInterval(() => setLeft(Math.max(0, Math.round((ends - Date.now()) / 1000))), 1000)
    return () => clearInterval(timer)
  }, [seconds])
  return (
    <span className="soft time">
      <Clock size={18} aria-hidden /> {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left of {minutes}:00
    </span>
  )
}
