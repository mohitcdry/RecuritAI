import { ArrowLeft, ChevronLeft, ChevronRight, CircleCheck, TriangleAlert, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { api, useLoad, type Company, type Detail, type Invite, type Parsed, type Row } from '../api'
import ResumeWindow from '../ResumeWindow'
import {
  Actions, BACK, Bar, Bars, Button, button, Card, Chip, chip, COPY_FIRST, CopyButton, day, Field, Initials, Note, notice, PageHead,
  Problem, SCORE, Skills, Stage, useAction, useInvites, useLeaveWarning, useTitle,
} from '../ui'
import { DecisionCard } from './Reports'

const PARTS: Record<string, string> = {
  essential: 'Essential skills',
  similarity: 'Similarity to the job description',
  experience: 'Years of experience',
  education: 'Education and certificates',
  preferred: 'Preferred skills',
}
const EMPTY: Parsed = { skills: [], experience: [], education: [], certificates: [], languages: [] }

/** A new person is a new page, so nothing typed for one person stays for the next. */
export default function CandidatePage() {
  const { id } = useParams()
  return <Candidate key={id} id={Number(id)} />
}

function Candidate({ id }: { id: number }) {
  const { data, error, reload } = useLoad<Detail>(`/applications/${id}`, (item) => item.resume.status === 'waiting')
  const [editing, setEditing] = useState(false)
  const [changed, setChanged] = useState(false)
  const [reading, setReading] = useState(false)
  const action = useAction()
  const invites = useInvites()
  const navigate = useNavigate()
  // Set by the list this person was opened from. Without it, the order is the one of the job.
  const { state } = useLocation() as { state: { ids: number[]; from: string } | null }
  const list = useLoad<Row[]>(state || !data ? '' : `/applications?job_id=${data.job.id}`)
  useTitle(data?.candidate.name)
  useLeaveWarning(
    (editing && changed) || invites.uncopied,
    editing && changed ? 'Your corrections are not saved. Leave anyway?' : COPY_FIRST,
  )
  if (!data) return error ? <Problem>{error}</Problem> : <p>Loading</p>

  const { candidate, job, score, score_parts: parts, resume, interview } = data
  const invitable = ['not_invited', 'invited', 'started', 'human_requested'].includes(data.stage)
  const wantsHuman = data.stage === 'human_requested'
  const ids = state?.ids ?? list.data?.map((row) => row.id) ?? []
  const place = ids.indexOf(id)

  const invite = () =>
    (!interview || confirm(data.email_failed ? 'Send the invite again? A link you copied before stops working.' : 'This makes a new link. The old link and any answers so far will be deleted. Continue?')) &&
    (!data.same_person.length || confirm('The same email is in this job twice. Send this person an invite anyway?')) &&
    action.run(async () => {
      invites.add([await api<Invite>(`/applications/${id}/invite`, 'POST')])
      reload()
    })

  const remove = () =>
    confirm(`Delete everything about ${candidate.name}: resume, scores, interview and recordings? This cannot be undone.`) &&
    action.run(async () => {
      await api(`/candidates/${candidate.id}`, 'DELETE')
      navigate(`/jobs/${job.id}`)
    })

  const step = (by: number, words: string) => {
    const to = ids[place + by]
    const inside = by < 0 ? <><ChevronLeft size={18} aria-hidden /> {words}</> : <>{words} <ChevronRight size={18} aria-hidden /></>
    if (place < 0 || to === undefined) return <Button disabled>{inside}</Button>
    // The step replaces this page, so Back always returns to the list.
    return <Link className={button()} to={`/candidates/${to}`} state={state} replace>{inside}</Link>
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link
          className={BACK.replace('mb-4 ', '')}
          to={state?.from ?? `/jobs/${job.id}`}
          onClick={(event) => {
            if (!state?.from) return
            event.preventDefault()
            navigate(-1) // keeps the place in the list
          }}
        >
          <ArrowLeft size={20} aria-hidden /> {state?.from.startsWith('/candidates') ? 'All candidates' : `Candidates for ${job.title}`}
        </Link>
        {ids.length > 1 && (
          <Actions>
            {step(-1, 'Previous')}
            <span className="text-soft">{place + 1} of {ids.length}</span>
            {step(1, 'Next')}
          </Actions>
        )}
      </div>
      <PageHead>
        <div className="flex gap-4">
          <Initials name={candidate.name} large />
          <div>
            <h1>{candidate.name}</h1>
            <p className="text-soft">
              Applied for {job.title}, {data.source === 'upload' ? 'uploaded' : 'from the talent pool'}, {day(data.created_at)}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Stage stage={data.email_failed ? 'not_emailed' : data.stage} />
              {!resume.is_real && <Chip>Made-up person</Chip>}
            </div>
          </div>
        </div>
        <Actions>
          <Button onClick={() => setReading(true)}>View resume</Button>
          {interview?.completed_at ? (
            <Link className={button('primary')} to={`/reports/${id}`}>Open interview report</Link>
          ) : (
            invitable && (
              <Button variant={wantsHuman ? 'plain' : 'primary'} disabled={action.busy} onClick={invite}>
                {wantsHuman ? 'Send an AI interview instead' : data.email_failed ? 'Invite again' : interview ? 'Send a new invite' : 'Send interview invite'}
              </Button>
            )
          )}
        </Actions>
      </PageHead>
      {reading && <ResumeWindow ids={[id]} start={id} onClose={() => setReading(false)} />}
      <Problem>{action.error ?? error}</Problem>
      {invites.view}
      {data.same_person.length > 0 && (
        <p className={notice('check')}>
          <Users size={20} aria-hidden />
          <span>
            Somebody with the same email is already in this job.{' '}
            {data.same_person.map((other) => <Link key={other} to={`/candidates/${other}`}>Open the other one</Link>)}. Invite
            only one of them, and delete the one you do not need.
          </span>
        </p>
      )}
      {resume.status === 'needs_look' && (
        <p className={notice('check')}>
          <TriangleAlert size={20} aria-hidden />
          <span>
            This resume could not be read into fields. It may be a scan, or no AI service answered. View it and fill in
            the details by hand, then the score is worked out again.
          </span>
        </p>
      )}
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(280px,2fr)] gap-6 max-desk:grid-cols-[1fr]">
        <div>
          <Card title="Resume score">
            {score === null || !parts ? (
              <p>{resume.status === 'waiting' ? 'The resume is being read.' : 'There is no score yet.'}</p>
            ) : (
              <>
                <p className={SCORE}>
                  {score} out of 100{' '}
                  {score > job.invite_score ? (
                    <Chip tone="good" icon={CircleCheck}>Above the invite score of {job.invite_score}</Chip>
                  ) : (
                    <Chip>Not above the invite score of {job.invite_score}</Chip>
                  )}
                </p>
                <Bars>
                  <tbody>
                    {Object.entries(PARTS).map(([key, words]) => (
                      <tr key={key}>
                        <th scope="row">{words}</th>
                        <td className="w-[45%]"><Bar value={parts.marks[key]} max={parts.weights[key]} /></td>
                        <td className="number">{parts.marks[key]} / {parts.weights[key]}</td>
                      </tr>
                    ))}
                  </tbody>
                </Bars>
                <Note>
                  A fixed formula sets this score. Name, contact details, gender, age, photo and college names are not used.
                  Experience counts years only, not if the work was similar.
                </Note>
              </>
            )}
          </Card>
          {parts && (
            <Card title="Skills">
              <Skills name="Essential" found={parts.essential_found} missing={parts.essential_missing} />
              <Skills name="Preferred" found={parts.preferred_found} missing={parts.preferred_missing} />
            </Card>
          )}
          {data.explanation && (
            <Card title="Why this score" aside={<span className={chip()}>Written by AI</span>}>
              <p>{data.explanation}</p>
              <Note>This text explains the score. It does not change it.</Note>
            </Card>
          )}
        </div>
        <div>
          {interview?.human && <HumanCard detail={data} onSaved={reload} />}
          <TellCard key={data.decisions.length} detail={data} onSaved={reload} />
          {!interview?.completed_at && <DecisionCard detail={data} onSaved={reload} />}
          <Card title="Interview invite">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 [&>dd]:text-right [&>dd]:wrap-anywhere [&>dt]:text-soft">
              <dt>Send to</dt>
              <dd>{candidate.email ?? 'No email yet'}</dd>
              <dt>Interview</dt>
              <dd>AI interview, {job.interview_minutes} minutes</dd>
              <dt>Link</dt>
              <dd>{interview && !interview.completed_at ? `Expires ${day(interview.expires_at)}` : 'Works once, expires after 7 days'}</dd>
            </dl>
            <Note>The candidate can ask for a human interview instead.</Note>
          </Card>
          <Card
            title="Resume"
            aside={!editing && <Button variant="link" onClick={() => { setChanged(false); setEditing(true) }}>Correct details</Button>}
          >
            {editing ? (
              <DetailsForm detail={data} onChange={() => setChanged(true)} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); reload() }} />
            ) : (
              <ResumeFields detail={data} />
            )}
          </Card>
          <Button variant="danger" disabled={action.busy} onClick={remove}>Delete this person</Button>
        </div>
      </div>
    </>
  )
}

/** 2027-01-05T10:00 with the time zone of this computer, so the email shows the same time. */
function withZone(local: string) {
  const minutes = -new Date(local).getTimezoneOffset()
  const two = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0')
  return `${local}:00${minutes < 0 ? '-' : '+'}${two(minutes / 60)}:${two(minutes % 60)}`
}
function localTime(value: string) {
  const at = new Date(value)
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function HumanCard({ detail, onSaved }: { detail: Detail; onSaved: () => void }) {
  const human = detail.interview!.human!
  const [at, setAt] = useState(human.at ? localTime(human.at) : '')
  const [notes, setNotes] = useState(human.notes)
  const [message, setMessage] = useState<string>()
  const { busy, error, run } = useAction()
  const save = (done: boolean) =>
    run(async () => {
      const body = { at: at ? withZone(at) : null, notes, done }
      const { emailed } = await api<{ emailed: boolean | null }>(`/applications/${detail.id}/human`, 'PUT', body)
      setMessage(emailed === null ? 'Saved.' : emailed ? 'Saved, and the date is emailed.' : 'Saved. The email was not sent, so tell the candidate the date yourself.')
      if (done || emailed) onSaved()
    })
  if (human.done_at)
    return (
      <Card title="Human interview">
        <p>Done on {day(human.done_at)}</p>
        <p className="whitespace-pre-line">{human.notes}</p>
      </Card>
    )
  return (
    <Card title="Human interview">
      <p className="mb-3">This candidate asked to talk to a person. Plan it, then write down how it went.</p>
      <Problem>{error}</Problem>
      {message && <p role="status" className={notice()}>{message}</p>}
      <Field label="Date and time"><input type="datetime-local" value={at} onChange={(event) => setAt(event.target.value)} /></Field>
      <Button disabled={busy || !at} onClick={() => save(false)}>Save and email the date</Button>
      <Field label="Notes from the interview" className="mt-4 mb-4">
        <textarea rows={3} maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>
      <Button variant="primary" disabled={busy || !notes.trim()} onClick={() => save(true)}>The interview is done</Button>
    </Card>
  )
}

const MESSAGES: Record<string, string> = {
  hired: 'We are happy to tell you that we would like to offer you the job. We will contact you about the next steps.',
  shortlisted: 'You are on our shortlist. We will contact you about the next step.',
  rejected: 'Thank you for your time. We decided to go on with other candidates for this job. We wish you all the best.',
  talent_pool: 'Thank you for your time. We do not have the right job for you now, but we would like to keep your details and contact you when we do.',
}

export function TellCard({ detail, onSaved }: { detail: Detail; onSaved: () => void }) {
  const last = detail.decisions.at(-1)
  const company = useLoad<Company>('/company').data
  const [text, setText] = useState<string>()
  const [failed, setFailed] = useState(false)
  const { busy, error, run } = useAction()
  if (!last || !company) return null
  if (last.told_at) return <Card title="Tell the candidate"><p>Told on {day(last.told_at)}</p></Card>

  const first = `Dear ${detail.candidate.name},\n\nAbout your application for ${detail.job.title}: `
  const words = text ?? `${first}${MESSAGES[last.decision]}\n\nKind regards,\n${company.name || 'The hiring team'}`
  const tell = (by_hand: boolean) =>
    run(async () => {
      const { emailed } = await api<{ emailed: boolean }>(`/applications/${detail.id}/tell`, 'POST', { text: words, by_hand })
      setFailed(!emailed && !by_hand)
      if (emailed || by_hand) onSaved()
    })
  return (
    <Card title="Tell the candidate">
      <p className="mb-3">The candidate does not know the decision yet. Read the message first, you can change it.</p>
      <Problem>{error}</Problem>
      {failed && <p role="status" className={notice()}>The email was not sent. Email is not set up, the address is made up, or the email service refused it. Copy the text and send it yourself.</p>}
      <Field label={`Message to ${detail.candidate.email ?? 'the candidate, who has no email here'}`}>
        <textarea rows={9} maxLength={5000} value={words} onChange={(event) => setText(event.target.value)} />
      </Field>
      <Actions>
        <Button variant="primary" disabled={busy || !detail.candidate.email} onClick={() => confirm(`Send this email to ${detail.candidate.email}?`) && tell(false)}>
          Send email
        </Button>
        <CopyButton text={words}>Copy text</CopyButton>
        <Button variant="link" disabled={busy} onClick={() => tell(true)}>I told them myself</Button>
      </Actions>
    </Card>
  )
}

function ResumeFields({ detail: { candidate, resume } }: { detail: Detail }) {
  const parsed = resume.parsed ?? EMPTY
  return (
    <dl className="[&_dd]:mt-1 [&_dd]:wrap-anywhere [&_dd>*]:block [&_dt]:mt-4 [&_dt]:text-note [&_dt]:font-semibold [&_dt]:text-soft [&_strong]:font-medium">
      <dt>Contact</dt>
      <dd>{[candidate.email, candidate.phone].filter(Boolean).join(', ') || 'Not found'}</dd>
      <dt>Experience</dt>
      {parsed.experience.map((job, index) => (
        <dd key={index}>
          <strong>{[job.title, job.company].filter(Boolean).join(', ')}</strong>
          <span className="text-soft">{job.start ?? 'Start not stated'} to {job.end ?? 'now'}</span>
          <span className="text-soft">{job.summary}</span>
        </dd>
      ))}
      {!parsed.experience.length && <dd>Not found</dd>}
      <dt>Skills</dt>
      <dd>{parsed.skills.join(', ') || 'Not found'}</dd>
      <dt>Education</dt>
      {parsed.education.map((item, index) => (
        <dd key={index}>{[item.degree, item.institution, item.year].filter(Boolean).join(', ')}</dd>
      ))}
      {!parsed.education.length && <dd>Not found</dd>}
      <dt>Certificates</dt>
      <dd>{parsed.certificates.join(', ') || 'Not found'}</dd>
      <dt>Languages</dt>
      <dd>{parsed.languages.join(', ') || 'Not found'}</dd>
    </dl>
  )
}

const split = (value: FormDataEntryValue | null) => String(value ?? '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean)

function DetailsForm({ detail, onChange, onCancel, onSaved }: {
  detail: Detail; onChange: () => void; onCancel: () => void; onSaved: () => void
}) {
  const parsed = detail.resume.parsed ?? EMPTY
  const [jobs, setJobs] = useState(parsed.experience)
  const [schools, setSchools] = useState(parsed.education)
  const { busy, error, run } = useAction()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body = {
      name: form.get('name'),
      email: form.get('email') || null,
      phone: form.get('phone') || null,
      parsed: {
        skills: split(form.get('skills')),
        certificates: split(form.get('certificates')),
        languages: split(form.get('languages')),
        experience: jobs.map((job) => ({ ...job, start: job.start || null, end: job.end || null })),
        education: schools,
      },
    }
    run(async () => {
      await api(`/applications/${detail.id}/details`, 'PUT', body)
      onSaved()
    })
  }

  function edit<T>(list: T[], set: (list: T[]) => void, index: number, name: keyof T) {
    return {
      value: (list[index][name] as string | null) ?? '',
      onChange: (event: { target: { value: string } }) =>
        set(list.map((item, i) => (i === index ? { ...item, [name]: event.target.value } : item))),
    }
  }

  return (
    // Buttons that add or remove a row change the form too.
    <form onSubmit={submit} onChange={onChange} onClick={(event) => (event.target as HTMLElement).closest('fieldset button, .adds') && onChange()}>
      <Field label="Name"><input name="name" defaultValue={detail.candidate.name} required maxLength={100} /></Field>
      <Field label="Email"><input name="email" type="email" defaultValue={detail.candidate.email ?? ''} /></Field>
      <Field label="Phone"><input name="phone" defaultValue={detail.candidate.phone ?? ''} maxLength={40} /></Field>
      <Field label="Skills, with commas between them"><textarea name="skills" rows={3} defaultValue={parsed.skills.join(', ')} /></Field>
      {jobs.map((_, i) => (
        <fieldset key={i}>
          <legend>Job {i + 1}</legend>
          <Field label="Title"><input {...edit(jobs, setJobs, i, 'title')} /></Field>
          <Field label="Company"><input {...edit(jobs, setJobs, i, 'company')} /></Field>
          <Field label="Start, such as 2024-03"><input pattern="\d{4}(-\d{1,2})?" {...edit(jobs, setJobs, i, 'start')} /></Field>
          <Field label="End, empty if this is the current job"><input pattern="\d{4}(-\d{1,2})?" {...edit(jobs, setJobs, i, 'end')} /></Field>
          <Field label="What they did"><textarea rows={3} {...edit(jobs, setJobs, i, 'summary')} /></Field>
          <Button type="button" onClick={() => setJobs(jobs.filter((_, n) => n !== i))}>Remove job {i + 1}</Button>
        </fieldset>
      ))}
      <Button type="button" className="adds mr-3 mb-4" onClick={() => setJobs([...jobs, { title: '', company: '', start: null, end: null, summary: '' }])}>
        Add a job
      </Button>
      {schools.map((_, i) => (
        <fieldset key={i}>
          <legend>Education {i + 1}</legend>
          <Field label="Degree"><input {...edit(schools, setSchools, i, 'degree')} /></Field>
          <Field label="College"><input {...edit(schools, setSchools, i, 'institution')} /></Field>
          <Field label="Year"><input {...edit(schools, setSchools, i, 'year')} /></Field>
          <Button type="button" onClick={() => setSchools(schools.filter((_, n) => n !== i))}>Remove education {i + 1}</Button>
        </fieldset>
      ))}
      <Button type="button" className="adds mr-3 mb-4" onClick={() => setSchools([...schools, { degree: '', institution: '', year: '' }])}>Add education</Button>
      <Field label="Certificates, with commas between them"><textarea name="certificates" rows={2} defaultValue={parsed.certificates.join(', ')} /></Field>
      <Field label="Languages, with commas between them"><input name="languages" defaultValue={parsed.languages.join(', ')} /></Field>
      <Problem>{error}</Problem>
      <Actions>
        <Button variant="primary" disabled={busy}>Save details</Button>
        <Button type="button" onClick={onCancel}>Cancel</Button>
      </Actions>
    </form>
  )
}
