import {
  Clock, Ellipsis, Keyboard, Mic, MicOff, PhoneOff, RotateCcw, UserRound, Video, VideoOff, Volume2, VolumeX,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { api, ApiError, useLoad, type Company } from '../api'
import { Logo } from '../App'
import { loudness, record, type Recording } from '../recorder'
import { Actions, Button, CARD, day, Field, notice, Problem, Tick, useAction, useTitle } from '../ui'

type Turn = { id: number; number: number; lead_in: string; text: string }
type Heard = { turn_id: number; text: string }
type Interview = {
  state: 'new' | 'running' | 'done' | 'human_requested' | 'other_browser'
  job_title: string
  minutes: number
  keep_audio_days: number
  company: string
  contact: string
  reply_days: number
  heard: Heard | null // the last spoken answer, while it can still be corrected
  human_at?: string | null
  can_undo?: boolean
  question_count?: number
  seconds_left?: number
  clock_runs?: boolean
  turn?: Turn
}

export default function InterviewPage() {
  const path = `/interview/${useParams().token}`
  const [interview, setInterview] = useState<Interview>()
  const [error, setError] = useState<string>()
  const [agreed, setAgreed] = useState(false)
  const [stream, setStream] = useState<MediaStream | null>() // null: typing only
  const action = useAction()
  useTitle(interview && `${interview.job_title} interview`)

  useEffect(() => {
    api<Interview>(path).then(setInterview, (reason) => setError(reason.message))
  }, [path])

  const finished = useCallback(() => {
    stream?.getTracks().forEach((track) => track.stop())
    setInterview((old) => old && { ...old, state: 'done' })
    api<Interview>(path).then(setInterview, () => undefined) // brings the last answer, to check it
  }, [stream, path])

  if (!interview) return <Shell>{error ? <><Problem>{error}</Problem><Contact /></> : <p>Loading</p>}</Shell>
  const { job_title: job, state, company, reply_days } = interview
  const questions = <p>Questions? Write to <a href={`mailto:${interview.contact}`}>{interview.contact}</a>.</p>

  if (state === 'done')
    return (
      <Shell job={job} company={company}>
        <h1>Your interview is finished</h1>
        <p>
          Thank you for your time. A recruiter will read your answers. You should hear from {company || 'us'} within {reply_days}{' '}
          {reply_days === 1 ? 'day' : 'days'}.
        </p>
        {interview.heard && (
          <section className={`${CARD} w-full px-6 py-5`}>
            <p className="mb-2">You can still correct your last answer for about a minute.</p>
            <LastAnswer path={path} heard={interview.heard} onSaved={setInterview} />
          </section>
        )}
        {questions}
        <p>You can close this page.</p>
      </Shell>
    )
  if (state === 'human_requested')
    return (
      <Shell job={job} company={company}>
        <h1>You asked for a human interview</h1>
        {interview.human_at ? (
          <p>
            Your interview is planned for{' '}
            <strong>
              {day(interview.human_at)}, {new Date(interview.human_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
            </strong>.
          </p>
        ) : (
          <p>The recruiter has your request. You should hear from {company || 'us'} within {reply_days} {reply_days === 1 ? 'day' : 'days'}.</p>
        )}
        <p>This does not lower your chances.</p>
        {questions}
        <Problem>{action.error}</Problem>
        {interview.can_undo && (
          <>
            <p>Changed your mind? Until a date is set, you can do the AI interview instead.</p>
            <Button disabled={action.busy} onClick={() => action.run(async () => setInterview(await api<Interview>(`${path}/human/undo`, 'POST')))}>
              Do the AI interview
            </Button>
          </>
        )}
      </Shell>
    )
  if (state === 'other_browser')
    return (
      <Shell job={job} company={company}>
        <h1>This interview is open somewhere else</h1>
        <p>It was started in another browser or on another device. Go back there, or ask the recruiter for a new link.</p>
        {questions}
      </Shell>
    )
  if (state === 'running' && stream !== undefined)
    return <Call path={path} interview={interview} stream={stream} onFinished={finished} />
  if (state === 'running' || agreed)
    return (
      <Shell job={job} company={company}>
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
    <Shell job={job} company={company}>
      <Consent
        interview={interview}
        onAgree={() => setAgreed(true)}
        human={
          <Button
            disabled={action.busy}
            onClick={() =>
              confirm('Ask for a human interview? The recruiter will contact you to plan it.') &&
              action.run(async () => setInterview(await api<Interview>(`${path}/human`, 'POST')))
            }
          >
            Ask for a human interview
          </Button>
        }
      />
      {questions}
      <Problem>{action.error}</Problem>
    </Shell>
  )
}

/** For a dead link, where the server cannot say which recruiter sent it. */
function Contact() {
  const { data } = useLoad<Company>('/company')
  if (!data?.contact_email) return <p>The address of the recruiter is in your invite email.</p>
  return <p>Write to {data.name || 'us'}: <a href={`mailto:${data.contact_email}`}>{data.contact_email}</a></p>
}

function Shell({ job, company, wide, children }: { job?: string; company?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className="text-base [&_[role=alert]]:mb-0 [&_[role=alert]]:w-full [&_button]:min-h-12">
      <header className="flex items-center justify-between border-b border-line bg-white px-6 py-3">
        <Logo />
        <span className="text-right text-soft">{[job && `${job} interview`, company].filter(Boolean).join(', ')}</span>
      </header>
      <main className={`mx-auto grid px-4 ${wide ? 'max-w-268 gap-5 py-6' : 'max-w-160 justify-items-start gap-4 py-10'}`}>{children}</main>
    </div>
  )
}

function Consent({ interview, onAgree, human }: { interview: Interview; onAgree: () => void; human: ReactNode }) {
  const [ticked, setTicked] = useState(false)
  return (
    <>
      <h1>Before you start</h1>
      <p>
        {interview.company || 'We'} would like to interview you for {interview.job_title}. This is a {interview.minutes} minute interview
        in English with an AI interviewer, not a person. It asks a question, you answer by speaking, and it replies when you
        pause. Take time to think: a countdown shows before your answer is sent. You can type instead at any time.
      </p>
      <p>The clock runs only while you answer, not while the AI speaks or thinks.</p>
      <h2>What happens with your answers</h2>
      <ul className="list-disc pl-5 *:mb-2">
        <li>Your voice is recorded and turned into text. The recording is deleted after {interview.keep_audio_days} days.</li>
        <li>Your camera is shown only to you. Video is not saved, sent or analysed, and you can turn it off.</li>
        <li>The recording and text are processed by Groq, an AI service, or on our own server.</li>
        <li>AI marks your answers and writes a report. The text and the score are kept.</li>
        <li>The AI only makes a suggestion. A person makes the decision.</li>
        <li>You can ask the recruiter to delete everything about you.</li>
      </ul>
      <p>You need a quiet place, a microphone and about {2 * interview.minutes} minutes. The link works once.</p>
      <Tick type="checkbox" className="" checked={ticked} onChange={(event) => setTicked(event.target.checked)}>
        I have read this and I agree to do the AI interview.
      </Tick>
      <Actions>
        <Button variant="primary" disabled={!ticked} onClick={onAgree}>Continue</Button>
        {human}
      </Actions>
    </>
  )
}

function CameraView({ stream, className }: { stream: MediaStream; className: string }) {
  const show = useCallback((video: HTMLVideoElement | null) => { if (video) video.srcObject = stream }, [stream])
  return <video ref={show} autoPlay playsInline muted aria-label="Your camera" className={`w-full -scale-x-100 object-cover ${className}`} />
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
          ? 'Your answers so far are saved. The clock may still be running.'
          : 'Nothing is recorded on this page. The clock starts after the first question.'}
      </p>
      <Problem>{problem ?? props.error}</Problem>
      {stream ? (
        <>
          <div className="w-full">
            {stream.getVideoTracks().length ? (
              <CameraView stream={stream} className="max-h-90 rounded-lg bg-camera" />
            ) : (
              <p>No camera found. You can go on without one.</p>
            )}
          </div>
          <Field label="Say something. The bar moves when we can hear you." className="w-full">
            <meter min={0} max={0.2} value={level} />
          </Field>
          <p role="status">{heard ? 'Your microphone works.' : 'We have not heard you yet.'}</p>
          <Button variant="primary" disabled={props.busy} onClick={() => go(stream)}>
            {props.again ? 'Continue interview' : 'Start interview'}
          </Button>
        </>
      ) : (
        <Button variant="primary" onClick={allow}>Turn on camera and microphone</Button>
      )}
      <Button disabled={props.busy} onClick={() => go(null)}>
        {props.again ? 'Continue by typing' : 'Start and type my answers'}
      </Button>
    </>
  )
}

const TILE = 'flex flex-col items-center justify-center overflow-hidden rounded-lg text-center'
const edge = (active: boolean) => (active ? 'border-2 border-teal' : 'border border-line')

type Phase = 'preparing' | 'speaking' | 'listening' | 'thinking'
const PHASES = {
  preparing: { icon: Ellipsis, words: 'Getting ready to speak', hint: 'You can read the question already. Your clock is paused.' },
  speaking: { icon: Volume2, words: 'Speaking', hint: 'You can answer when I have finished. Your clock is paused.' },
  listening: { icon: Mic, words: 'Listening', hint: 'Take your time. I will reply when you pause.' },
  thinking: { icon: Ellipsis, words: 'Thinking', hint: 'Thank you. My reply takes a few seconds. Your clock is paused.' },
}

function Call(props: { path: string; interview: Interview; stream: MediaStream | null; onFinished: () => void }) {
  const { path, stream, onFinished } = props
  const [interview, setInterview] = useState(props.interview)
  const [round, setRound] = useState(0) // goes up when the same question is played again
  const [phase, setPhase] = useState<Phase>('preparing')
  const [voice, setVoice] = useState(true)
  const [pause, setPause] = useState<number | null>(null) // seconds until a silent answer is sent
  const [correcting, setCorrecting] = useState(false)
  const [typing, setTyping] = useState(!stream)
  const [muted, setMuted] = useState(false)
  const [camera, setCamera] = useState(Boolean(stream?.getVideoTracks().length))
  const [error, setError] = useState<string>()
  const [unsent, setUnsent] = useState<FormData>()
  const recording = useRef<Recording>(undefined)
  const mutedNow = useRef(false)
  const voiceNow = useRef(true)
  const hush = useRef(() => {}) // stops the voice without going on to the next step
  const turn = interview.turn!
  const over = interview.state === 'done'

  const send = useCallback(
    async (body: FormData) => {
      hush.current()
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

  /** The candidate's turn. This also starts the clock on the server. */
  const listen = useCallback(() => {
    if (over) return onFinished()
    setPhase('listening')
    const body = new FormData()
    body.set('turn_id', String(turn.id))
    api<Interview>(`${path}/ready`, 'POST', body).then(
      (now) => setInterview((old) => (old.turn?.id === now.turn?.id ? now : old)), // an answer may have been faster
      () => undefined, // the server starts the clock by itself after a while
    )
  }, [path, turn.id, over, onFinished])

  // Play the question, then listen. After the closing words the interview is over.
  useEffect(() => {
    let current = true
    const audio = new Audio()
    async function play(part: string) {
      await new Promise<void>((resolve) => {
        audio.onended = audio.onerror = () => resolve()
        setPhase('preparing')
        audio.onplaying = () => current && setPhase('speaking')
        audio.src = `/api${path}/speech/${turn.id}/${part}`
        audio.play().catch(() => resolve()) // no sound is fine, the question is on the screen
      })
    }
    async function go() {
      if (round === 0 && voiceNow.current) await play('lead_in')
      if (current && voiceNow.current) await play('text')
      if (current) listen()
    }
    hush.current = () => {
      current = false
      audio.pause()
    }
    go()
    return () => hush.current()
  }, [path, turn.id, round, listen])

  function toggleVoice() {
    voiceNow.current = !voice
    setVoice(!voice)
    if (voice && (phase === 'preparing' || phase === 'speaking')) {
      hush.current()
      listen()
    }
  }

  useEffect(() => {
    if (phase !== 'listening' || typing || correcting || !stream) return
    const answered = (audio: Blob) => {
      const body = new FormData()
      body.set('turn_id', String(turn.id))
      body.set('audio', audio, 'answer')
      send(body)
    }
    const mine = record(stream, () => mutedNow.current, answered, setPause)
    recording.current = mine
    return mine.cancel
  }, [phase, typing, correcting, stream, turn.id, send])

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
  const left = useTimeLeft(interview, yourTurn)
  const lastSeconds = !over && left <= 60
  // Small boxes while typing, so the answer and its button stay on the screen of a laptop.
  const height = typing ? 'h-44' : 'h-62 max-sm:h-58'
  return (
    <Shell job={interview.job_title} company={interview.company} wide>
      <h1 className="sr-only">{interview.job_title} interview</h1>
      <section aria-label="Interview progress">
        <div className="mb-2 flex justify-between">
          <strong>Question {turn.number} of {props.interview.question_count}</strong>
          {!over && <span className={`inline-flex items-center gap-1.5 ${lastSeconds ? 'font-semibold text-check' : 'text-soft'}`}>
            <Clock size={18} aria-hidden /> {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left of {interview.minutes}:00
            {!yourTurn && ', paused'}
          </span>}
        </div>
        <div className="flex gap-1.5" aria-hidden>
          {Array.from({ length: props.interview.question_count! }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-[3px] ${i < turn.number ? 'bg-teal' : 'bg-track'}`} />
          ))}
        </div>
      </section>
      {lastSeconds && (
        <p role="status" className={notice('check').replace('mb-4 ', '')}>
          <Clock size={20} aria-hidden />
          {left > 0 ? 'Less than one minute left.' : 'Your time is up, but you can finish this answer. It is your last one.'}
        </p>
      )}
      <section aria-label="Video call" className="relative grid grid-cols-2 gap-4 max-sm:grid-cols-[1fr]">
        <div className={`${TILE} ${height} relative bg-white p-4 ${typing ? 'gap-2' : 'gap-4'} ${edge(phase === 'speaking')}`}>
          <span className="absolute top-3 left-3 font-semibold text-soft max-sm:w-20 max-sm:text-left max-sm:leading-tight">AI interviewer</span>
          <span
            className={`grid flex-none place-items-center rounded-full bg-teal text-white ${typing ? 'size-14' : 'size-28 max-sm:size-20'} ${phase === 'speaking' || yourTurn ? 'animate-ring motion-reduce:animate-none' : ''}`}
          >
            <Icon size={typing ? 24 : 40} aria-hidden />
          </span>
          <div role="status">
            <p className={`font-semibold ${typing ? 'text-lg' : 'text-2xl'}`}>{words}</p>
            <p className="text-soft">
              {typing && phase !== 'thinking'
                ? 'Type your answer below. You do not have to wait for my voice.'
                : pause === null
                  ? hint
                  : `Still thinking? I send your answer in ${pause}. Go on talking to stop this.`}
            </p>
          </div>
        </div>
        <div
          className={`${TILE} ${height} relative bg-camera text-camera-icon max-sm:absolute max-sm:top-3 max-sm:right-3 max-sm:h-27! max-sm:w-21 ${typing ? 'max-sm:hidden' : ''} ${edge(yourTurn)}`}
        >
          {camera && stream ? <CameraView stream={stream} className="h-full" /> : <UserRound size={typing ? 64 : 96} className="max-sm:w-12" aria-hidden />}
          <span className="absolute bottom-3 left-3 rounded-md bg-white px-2 py-0.5 font-semibold text-ink max-sm:bottom-1.5 max-sm:left-1.5">You</span>
        </div>
      </section>
      <Problem>{error}</Problem>
      {unsent && <Button variant="primary" onClick={() => send(unsent)}>Send my answer again</Button>}
      <section className={`${CARD} px-6 py-5`} aria-label="Current question">
        <h2 className="text-soft">AI interviewer asked</h2>
        <p className="mt-1 mb-3 text-lg">{turn.text}</p>
        {typing && !over && (
          <form key={turn.id} onSubmit={sendTyped}>
            <Field label="Your answer">
              <textarea name="text" rows={3} maxLength={5000} required />
            </Field>
            <Button variant="primary" disabled={phase === 'thinking'}>Send answer</Button>
          </form>
        )}
        <div className="flex flex-wrap gap-x-6">
          {yourTurn && voice && (
            <Button variant="link" onClick={() => setRound((n) => n + 1)}><RotateCcw size={18} aria-hidden /> Repeat question</Button>
          )}
          {yourTurn && !typing && <Button variant="link" onClick={() => recording.current?.finish()}>I have finished my answer</Button>}
          <Button variant="link" onClick={toggleVoice}>
            {voice ? <VolumeX size={18} aria-hidden /> : <Volume2 size={18} aria-hidden />} Turn the AI voice {voice ? 'off' : 'on'}
          </Button>
        </div>
      </section>
      {interview.heard && !over && (
        <section className={`${CARD} px-6 py-4`} aria-label="Your last answer">
          <LastAnswer
            key={interview.heard.turn_id}
            path={path}
            heard={interview.heard}
            onOpen={setCorrecting}
            onSaved={(now) => setInterview((old) => (old.turn?.id === now.turn?.id ? now : old))}
          />
        </section>
      )}
      <section
        aria-label="Call controls"
        className="sticky bottom-0 grid grid-cols-4 gap-3 bg-page py-2 max-sm:gap-2 max-sm:[&_button]:min-h-15 max-sm:[&_button]:flex-col max-sm:[&_button]:gap-0 max-sm:[&_button]:p-1"
      >
        <Button disabled={!stream || over} onClick={() => setTyping(!typing)}>
          {typing ? <Mic size={22} aria-hidden /> : <Keyboard size={22} aria-hidden />}
          {typing ? 'Speak' : 'Type'}
        </Button>
        <Button disabled={!stream} onClick={toggleMute}>
          {muted ? <Mic size={22} aria-hidden /> : <MicOff size={22} aria-hidden />}
          {muted ? 'Unmute' : 'Mute'}
        </Button>
        <Button disabled={!stream} aria-label={camera ? 'Turn camera off' : 'Turn camera on'} onClick={toggleCamera}>
          {camera ? <VideoOff size={22} aria-hidden /> : <Video size={22} aria-hidden />}
          Camera
        </Button>
        <Button variant="danger" disabled={over} aria-label="End interview" onClick={end}>
          <PhoneOff size={22} aria-hidden />
          End
        </Button>
      </section>
      <p className="text-center text-soft">
        <span className="inline-block size-2.5 rounded-full bg-problem" aria-hidden /> Voice is recorded. Video is not saved.
      </p>
    </Shell>
  )
}

/** Counts down from what the server said last, but only while the candidate can answer. */
function useTimeLeft(interview: Interview, runs: boolean) {
  const seconds = interview.seconds_left ?? 0
  const [passed, setPassed] = useState(0)
  useEffect(() => {
    setPassed(0)
    if (!runs) return
    const began = Date.now()
    const timer = setInterval(() => setPassed(Math.round((Date.now() - began) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [interview, runs])
  return Math.max(0, seconds - passed)
}

/** What speech to text wrote. Speech to text makes mistakes, and the candidate is marked on these words. */
function LastAnswer(props: { path: string; heard: Heard; onSaved: (now: Interview) => void; onOpen?: (open: boolean) => void }) {
  const { path, heard, onSaved, onOpen } = props
  const [open, setOpen] = useState(false)
  const { busy, error, run } = useAction()
  const show = (value: boolean) => {
    setOpen(value)
    onOpen?.(value) // nothing is recorded while the candidate corrects the text
  }
  useEffect(() => () => onOpen?.(false), [onOpen])

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = new FormData(event.currentTarget)
    body.set('turn_id', String(heard.turn_id))
    run(async () => {
      onSaved(await api<Interview>(`${path}/correct`, 'POST', body))
      show(false)
    })
  }

  if (!open)
    return (
      <>
        <p className="text-soft">What I heard in your last answer</p>
        <p className="my-1">“{heard.text}”</p>
        <Button variant="link" onClick={() => show(true)}>Correct the words</Button>
      </>
    )
  return (
    <form onSubmit={save}>
      <Problem>{error}</Problem>
      <Field label="Correct what I heard">
        <textarea name="text" rows={4} maxLength={5000} defaultValue={heard.text} required autoFocus />
      </Field>
      <Actions>
        <Button variant="primary" disabled={busy}>Save</Button>
        <Button type="button" onClick={() => show(false)}>Cancel</Button>
      </Actions>
    </form>
  )
}
