import { ArrowLeft, TriangleAlert } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { api, useLoad, type Detail, type User } from '../api'
import { Card, Chip, day, DECISIONS, Initials, Problem, Stage, SUGGESTIONS, useAction } from '../ui'

type ReportRow = {
  id: number
  candidate: string
  job_title: string
  completed_at: string
  report_status: 'writing' | 'done' | 'failed'
  score: number | null
  suggestion: string | null
  stage: string
}

export function Reports() {
  const [band, setBand] = useState('')
  const { data, error } = useLoad<ReportRow[]>('/reports', (rows) => rows.some((row) => row.report_status === 'writing'))
  const rows = data?.filter((row) => !band || row.suggestion === band)
  return (
    <>
      <header className="page-head">
        <h1>Interview reports</h1>
        <select aria-label="Suggestion" value={band} onChange={(event) => setBand(event.target.value)}>
          <option value="">All suggestions</option>
          {Object.entries(SUGGESTIONS).map(([key, words]) => <option key={key} value={key}>{words}</option>)}
        </select>
      </header>
      <Problem>{error}</Problem>
      {rows?.length === 0 && <p>There are no reports here yet.</p>}
      {rows && rows.length > 0 && (
        <section className="card">
          <table>
            <thead>
              <tr>
                <th scope="col">Candidate</th>
                <th scope="col">Job</th>
                <th scope="col">Interviewed</th>
                <th scope="col" className="number">Score</th>
                <th scope="col">Suggestion</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row"><Link to={`/reports/${row.id}`}>{row.candidate}</Link></th>
                  <td>{row.job_title}</td>
                  <td>{day(row.completed_at)}</td>
                  <td className="number">{row.score ?? '–'}</td>
                  <td>
                    {row.suggestion && SUGGESTIONS[row.suggestion]}
                    {row.report_status === 'writing' && <Chip>Report is being written</Chip>}
                    {row.report_status === 'failed' && <Chip tone="check" icon={TriangleAlert}>No report</Chip>}
                  </td>
                  <td><Stage stage={row.stage} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">These are suggestions. A recruiter makes every final decision.</p>
        </section>
      )}
    </>
  )
}

const CRITERIA: Record<string, string> = { relevance: 'Answers the question', evidence: 'Gives a real example', clarity: 'Clear' }

export function ReportPage({ user }: { user: User }) {
  const { id } = useParams()
  const { data, error, reload } = useLoad<Detail>(`/applications/${id}`, (item) => item.interview?.report_status === 'writing')
  const retry = useAction()
  const interview = data?.interview
  if (!data) return <Problem>{error}</Problem>
  if (!interview?.completed_at) return <p>This candidate has not finished an interview.</p>
  return (
    <>
      <Link className="back" to="/reports"><ArrowLeft size={20} aria-hidden /> Interview reports</Link>
      <header className="page-head">
        <div className="person">
          <Initials name={data.candidate.name} />
          <div>
            <h1>{data.candidate.name}</h1>
            <p className="soft">{data.job.title}, interviewed {day(interview.completed_at)}</p>
            <Stage stage={data.stage} />
          </div>
        </div>
        {user.role === 'recruiter' && <Link className="button" to={`/candidates/${id}`}>Open resume and score</Link>}
      </header>
      <Problem>{retry.error ?? error}</Problem>
      <div className="main-and-side">
        <div>
          <Card title="Interview score" aside={interview.summary && <span className="chip plain">Written by AI</span>}>
            {interview.score !== null && (
              <>
                <p className="score">{interview.score} out of 100</p>
                <p>Suggestion: <strong>{SUGGESTIONS[interview.suggestion!]}</strong></p>
                <p>{interview.summary}</p>
              </>
            )}
            {interview.report_status === 'writing' && <p role="status">The report is being written. This page updates by itself.</p>}
            {interview.report_status === 'failed' && (
              <>
                <p>No AI service could write the report. The answers are below, so you can judge them yourself.</p>
                {user.role === 'recruiter' && (
                  <button
                    disabled={retry.busy}
                    onClick={() => retry.run(async () => { await api(`/applications/${id}/report`, 'POST'); reload() })}
                  >
                    Try again
                  </button>
                )}
              </>
            )}
            {interview.ended_early && <p>The candidate ended the interview early. Open questions count as 0.</p>}
            <p className="note">The score is a suggestion. A recruiter makes the final decision.</p>
          </Card>
          {interview.answers.map((item) => (
            <Card key={item.number} title={`${item.number}. ${item.question}`}>
              {item.follow_up && <p className="soft">Follow-up: {item.follow_up}</p>}
              <blockquote>{item.answer || 'No answer'}</blockquote>
              {item.marks && (
                <table>
                  <tbody>
                    {Object.entries(CRITERIA).map(([key, words]) => {
                      const { mark, quote } = item.marks![key]
                      return (
                        <tr key={key}>
                          <th scope="row">{words}</th>
                          <td className="number">{mark} / 5</td>
                          <td className="wide">{quote ? `“${quote}”` : 'No matching quote found, check this mark yourself'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </Card>
          ))}
        </div>
        <div>
          {user.role === 'recruiter' ? <DecisionCard detail={data} onSaved={reload} /> : <PastDecisions detail={data} />}
          <Comments detail={data} onSaved={reload} />
        </div>
      </div>
    </>
  )
}

function PastDecisions({ detail }: { detail: Detail }) {
  return (
    <Card title="Decision">
      {!detail.decisions.length && <p>No decision yet.</p>}
      <DecisionList detail={detail} />
    </Card>
  )
}

function DecisionList({ detail }: { detail: Detail }) {
  return (
    <ul className="log">
      {detail.decisions.map((item, index) => (
        <li key={index}>
          <strong>{DECISIONS[item.decision]}</strong>{item.overrides && ', different from the suggestion'}
          {item.reason && <span>{item.reason}</span>}
          <small>{item.by}, {day(item.at)}</small>
        </li>
      ))}
    </ul>
  )
}

export function DecisionCard({ detail, onSaved }: { detail: Detail; onSaved: () => void }) {
  const { busy, error, run } = useAction()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    run(async () => {
      await api(`/applications/${detail.id}/decision`, 'POST', Object.fromEntries(new FormData(form)))
      form.reset()
      onSaved()
    })
  }
  return (
    <Card title="Your decision">
      <DecisionList detail={detail} />
      <form onSubmit={submit}>
        <fieldset>
          <legend>{detail.decisions.length ? 'Change the decision' : 'Decide'}</legend>
          {Object.entries(DECISIONS).map(([key, words]) => (
            <label key={key} className="tick"><input type="radio" name="decision" value={key} required /> {words}</label>
          ))}
        </fieldset>
        <label className="field">
          Reason, needed if you do not follow the suggestion or there is no report
          <textarea name="reason" rows={3} maxLength={2000} />
        </label>
        <Problem>{error}</Problem>
        <button disabled={busy}>Save decision</button>
      </form>
    </Card>
  )
}

function Comments({ detail, onSaved }: { detail: Detail; onSaved: () => void }) {
  const { busy, error, run } = useAction()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    run(async () => {
      await api(`/applications/${detail.id}/comments`, 'POST', Object.fromEntries(new FormData(form)))
      form.reset()
      onSaved()
    })
  }
  return (
    <Card title="Comments">
      <ul className="log">
        {detail.comments.map((item, index) => (
          <li key={index}>{item.text}<small>{item.by}, {day(item.at)}</small></li>
        ))}
      </ul>
      <form onSubmit={submit}>
        <label className="field">Add a comment<textarea name="text" rows={3} maxLength={2000} required /></label>
        <Problem>{error}</Problem>
        <button disabled={busy}>Save comment</button>
      </form>
    </Card>
  )
}
