import { ArrowLeft, Check, CircleCheck, TriangleAlert, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, useLoad, type Detail, type Invite, type Parsed } from '../api'
import { Bar, Card, Chip, day, Initials, InviteResult, Problem, Stage, useAction } from '../ui'
import { DecisionCard } from './Reports'

const PARTS: Record<string, string> = {
  essential: 'Essential skills',
  similarity: 'Similarity to the job description',
  experience: 'Experience',
  education: 'Education and certificates',
  preferred: 'Preferred skills',
}
const EMPTY: Parsed = { skills: [], experience: [], education: [], certificates: [], languages: [] }

export default function CandidatePage() {
  const { id } = useParams()
  const { data, error, reload } = useLoad<Detail>(`/applications/${id}`, (item) => item.resume.status === 'waiting')
  const [invites, setInvites] = useState<Invite[]>()
  const [editing, setEditing] = useState(false)
  const action = useAction()
  const navigate = useNavigate()
  if (!data) return <Problem>{error}</Problem>

  const { candidate, job, score, score_parts: parts, resume, interview } = data
  const invitable = ['not_invited', 'invited', 'started', 'human_requested'].includes(data.stage)

  const invite = () =>
    (!interview || confirm('This makes a new link. The old link and any answers so far will be deleted. Continue?')) &&
    action.run(async () => {
      setInvites([await api<Invite>(`/applications/${id}/invite`, 'POST')])
      reload()
    })

  const remove = () =>
    confirm(`Delete everything about ${candidate.name}: resume, scores, interview and recordings? This cannot be undone.`) &&
    action.run(async () => {
      await api(`/candidates/${candidate.id}`, 'DELETE')
      navigate(`/jobs/${job.id}`)
    })

  return (
    <>
      <Link className="back" to={`/jobs/${job.id}`}>
        <ArrowLeft size={20} aria-hidden /> Candidates for {job.title}
      </Link>
      <header className="page-head">
        <div className="person">
          <Initials name={candidate.name} />
          <div>
            <h1>{candidate.name}</h1>
            <p className="soft">
              Applied for {job.title}, {data.source === 'upload' ? 'uploaded' : 'from the talent pool'}, {day(data.created_at)}
            </p>
            <div className="chips">
              <Stage stage={data.stage} />
              {!resume.is_real && <Chip>Made-up person</Chip>}
            </div>
          </div>
        </div>
        <div className="actions">
          <a className="button" href={`/api/applications/${id}/resume`}>Download resume</a>
          {interview?.completed_at ? (
            <Link className="button primary" to={`/reports/${id}`}>Open interview report</Link>
          ) : (
            invitable && (
              <button className="primary" disabled={action.busy} onClick={invite}>
                {interview ? 'Send a new invite' : 'Send interview invite'}
              </button>
            )
          )}
        </div>
      </header>
      <Problem>{action.error ?? error}</Problem>
      <InviteResult invites={invites} />
      {resume.status === 'needs_look' && (
        <p className="notice check">
          <TriangleAlert size={20} aria-hidden />
          <span>
            This resume could not be read into fields. It may be a scan, or no AI service answered. Open the file and fill in
            the details by hand, then the score is worked out again.
          </span>
        </p>
      )}
      <div className="main-and-side">
        <div>
          <Card title="Resume score">
            {score === null || !parts ? (
              <p>{resume.status === 'waiting' ? 'The resume is being read.' : 'There is no score yet.'}</p>
            ) : (
              <>
                <p className="score">
                  {score} out of 100{' '}
                  {score > job.invite_score ? (
                    <Chip tone="good" icon={CircleCheck}>Above the invite score of {job.invite_score}</Chip>
                  ) : (
                    <Chip>Not above the invite score of {job.invite_score}</Chip>
                  )}
                </p>
                <table className="bars">
                  <tbody>
                    {Object.entries(PARTS).map(([key, words]) => (
                      <tr key={key}>
                        <th scope="row">{words}</th>
                        <td className="wide"><Bar value={parts.marks[key]} max={parts.weights[key]} /></td>
                        <td className="number">{parts.marks[key]} / {parts.weights[key]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="note">
                  A fixed formula sets this score. Name, contact details, gender, age, photo and college names are not used.
                </p>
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
            <Card title="Why this score" aside={<span className="chip plain">Written by AI</span>}>
              <p>{data.explanation}</p>
              <p className="note">This text explains the score. It does not change it.</p>
            </Card>
          )}
          {!interview?.completed_at && <DecisionCard detail={data} onSaved={reload} />}
        </div>
        <div>
          <Card title="Interview invite">
            <dl className="facts">
              <dt>Send to</dt>
              <dd>{candidate.email ?? 'No email yet'}</dd>
              <dt>Interview</dt>
              <dd>AI interview, {job.interview_minutes} minutes</dd>
              <dt>Link</dt>
              <dd>{interview && !interview.completed_at ? `Expires ${day(interview.expires_at)}` : 'Works once, expires after 7 days'}</dd>
            </dl>
            <p className="note">The candidate can ask for a human interview instead.</p>
          </Card>
          <Card
            title="Resume"
            aside={!editing && <button className="link" onClick={() => setEditing(true)}>Correct details</button>}
          >
            {editing ? (
              <DetailsForm detail={data} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); reload() }} />
            ) : (
              <ResumeFields detail={data} />
            )}
          </Card>
          <button className="danger" disabled={action.busy} onClick={remove}>Delete this person</button>
        </div>
      </div>
    </>
  )
}

function Skills({ name, found, missing }: { name: string; found: string[]; missing: string[] }) {
  if (!found.length && !missing.length) return null
  return (
    <>
      <p className="soft">{name}, {found.length} of {found.length + missing.length} matched</p>
      <ul className="chips">
        {found.map((skill) => <li key={skill} className="chip found"><Check size={16} aria-hidden />{skill}</li>)}
        {missing.map((skill) => <li key={skill} className="chip missing"><X size={16} aria-hidden />{skill}, missing</li>)}
      </ul>
    </>
  )
}

function ResumeFields({ detail: { candidate, resume } }: { detail: Detail }) {
  const parsed = resume.parsed ?? EMPTY
  return (
    <dl className="resume">
      <dt>Contact</dt>
      <dd>{[candidate.email, candidate.phone].filter(Boolean).join(', ') || 'Not found'}</dd>
      <dt>Experience</dt>
      {parsed.experience.map((job, index) => (
        <dd key={index}>
          <strong>{[job.title, job.company].filter(Boolean).join(', ')}</strong>
          <span className="soft">{job.start ?? 'Start not stated'} to {job.end ?? 'now'}</span>
          <span className="soft">{job.summary}</span>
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

function DetailsForm({ detail, onCancel, onSaved }: { detail: Detail; onCancel: () => void; onSaved: () => void }) {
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
    <form onSubmit={submit}>
      <label className="field">Name<input name="name" defaultValue={detail.candidate.name} required maxLength={100} /></label>
      <label className="field">Email<input name="email" type="email" defaultValue={detail.candidate.email ?? ''} /></label>
      <label className="field">Phone<input name="phone" defaultValue={detail.candidate.phone ?? ''} maxLength={40} /></label>
      <label className="field">Skills, with commas between them<textarea name="skills" rows={3} defaultValue={parsed.skills.join(', ')} /></label>
      {jobs.map((_, i) => (
        <fieldset key={i}>
          <legend>Job {i + 1}</legend>
          <label className="field">Title<input {...edit(jobs, setJobs, i, 'title')} /></label>
          <label className="field">Company<input {...edit(jobs, setJobs, i, 'company')} /></label>
          <label className="field">Start, such as 2024-03<input pattern="\d{4}(-\d{1,2})?" {...edit(jobs, setJobs, i, 'start')} /></label>
          <label className="field">End, empty if this is the current job<input pattern="\d{4}(-\d{1,2})?" {...edit(jobs, setJobs, i, 'end')} /></label>
          <label className="field">What they did<textarea rows={3} {...edit(jobs, setJobs, i, 'summary')} /></label>
          <button type="button" onClick={() => setJobs(jobs.filter((_, n) => n !== i))}>Remove job {i + 1}</button>
        </fieldset>
      ))}
      <button type="button" onClick={() => setJobs([...jobs, { title: '', company: '', start: null, end: null, summary: '' }])}>
        Add a job
      </button>
      {schools.map((_, i) => (
        <fieldset key={i}>
          <legend>Education {i + 1}</legend>
          <label className="field">Degree<input {...edit(schools, setSchools, i, 'degree')} /></label>
          <label className="field">College<input {...edit(schools, setSchools, i, 'institution')} /></label>
          <label className="field">Year<input {...edit(schools, setSchools, i, 'year')} /></label>
          <button type="button" onClick={() => setSchools(schools.filter((_, n) => n !== i))}>Remove education {i + 1}</button>
        </fieldset>
      ))}
      <button type="button" onClick={() => setSchools([...schools, { degree: '', institution: '', year: '' }])}>Add education</button>
      <label className="field">Certificates, with commas between them<textarea name="certificates" rows={2} defaultValue={parsed.certificates.join(', ')} /></label>
      <label className="field">Languages, with commas between them<input name="languages" defaultValue={parsed.languages.join(', ')} /></label>
      <Problem>{error}</Problem>
      <div className="actions">
        <button className="primary" disabled={busy}>Save details</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}
