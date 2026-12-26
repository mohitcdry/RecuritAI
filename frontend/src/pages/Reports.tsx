import { ArrowLeft, Clock, ThumbsDown, ThumbsUp, TriangleAlert } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { api, useLoad, type Answer, type Comment, type Detail, type User } from '../api'
import ResumeWindow from '../ResumeWindow'
import {
  Actions, BACK, Button, button, Card, Chip, chip, DataTable, day, DECISIONS, Field, Initials, LOG, Note, notice, PageHead, Problem, SCORE,
  Skills, Stage, SUGGESTIONS, Tick, useAction, useParam, useTitle,
} from '../ui'
import { TellCard } from './CandidatePage'

type ReportRow = {
  id: number
  candidate: string
  job_title: string
  completed_at: string
  report_status: 'writing' | 'done' | 'failed'
  score: number | null
  suggestion: string | null
  stage: string
  averages: Record<string, number> | null
  answered: number
  planned: number
  commented: boolean
}

const CRITERIA: Record<string, [string, string]> = {
  relevance: ['Answers the question', 'Answers'],
  evidence: ['Gives a real example', 'Example'],
  clarity: ['Clear', 'Clear'],
}

const Unfinished = ({ answered, planned }: { answered: number; planned: number }) =>
  answered < planned && <Chip tone="check" icon={Clock}>Only {answered} of {planned} answered</Chip>

export function Reports({ user }: { user: User }) {
  const [band, setBand] = useParam('suggestion')
  const [job, setJob] = useParam('job')
  const [show, setShow] = useParam('show')
  const { data, error } = useLoad<ReportRow[]>('/reports', (rows) => rows.some((row) => row.report_status === 'writing'))
  useTitle('Interview reports')
  const manager = user.role === 'hiring_manager'
  const open = (row: ReportRow) => row.stage === 'interviewed'
  const waiting = manager ? (data ?? []).filter((row) => open(row) && !row.commented).length : 0
  const rows = data?.filter(
    (row) =>
      (!band || row.suggestion === band) &&
      (!job || row.job_title === job) &&
      (!show || (show === 'open' ? open(row) : show === 'comment' ? open(row) && !row.commented : !open(row))),
  )
  return (
    <>
      <PageHead>
        <h1>Interview reports</h1>
        <Actions>
          <select aria-label="Job" value={job} onChange={(event) => setJob(event.target.value)}>
            <option value="">All jobs</option>
            {[...new Set(data?.map((row) => row.job_title))].sort().map((title) => <option key={title}>{title}</option>)}
          </select>
          <select aria-label="Status" value={show} onChange={(event) => setShow(event.target.value)}>
            <option value="">All statuses</option>
            <option value="open">Needs a decision</option>
            <option value="decided">Decided</option>
            {manager && <option value="comment">Waiting for my comment</option>}
          </select>
          <select aria-label="Suggestion" value={band} onChange={(event) => setBand(event.target.value)}>
            <option value="">All suggestions</option>
            {Object.entries(SUGGESTIONS).map(([key, words]) => <option key={key} value={key}>{words}</option>)}
          </select>
        </Actions>
      </PageHead>
      <Problem>{error}</Problem>
      {waiting > 0 && (
        <p className={notice('check')}>
          <TriangleAlert size={20} aria-hidden />
          <span>{waiting} {waiting === 1 ? 'person waits' : 'people wait'} for a decision and you have not commented yet.</span>
        </p>
      )}
      {rows?.length === 0 && <p>There are no reports here{data?.length ? ' for this filter' : ' yet'}.</p>}
      {rows && rows.length > 0 && (
        <Card>
          <DataTable
            rows={rows}
            columns={[
              { head: 'Candidate', sort: (row) => row.candidate, cell: (row) => <Link to={`/reports/${row.id}`}>{row.candidate}</Link> },
              { head: 'Job', sort: (row) => row.job_title, cell: (row) => row.job_title },
              { head: 'Interviewed', sort: (row) => row.completed_at, cell: (row) => day(row.completed_at) },
              { head: 'Score', number: true, sort: (row) => row.score, cell: (row) => row.score ?? '–' },
              ...Object.entries(CRITERIA).map(([key, [, short]]) => ({
                head: short,
                number: true,
                sort: (row: ReportRow) => row.averages?.[key] ?? null,
                cell: (row: ReportRow) => row.averages?.[key].toFixed(1) ?? '–',
              })),
              {
                head: 'Suggestion',
                sort: (row) => row.suggestion && SUGGESTIONS[row.suggestion],
                cell: (row) => (
                  <span>
                    {row.suggestion && SUGGESTIONS[row.suggestion]}
                    {row.report_status === 'writing' && <Chip>Report is being written</Chip>}
                    {row.report_status === 'failed' && <Chip tone="check" icon={TriangleAlert}>No report</Chip>}
                  </span>
                ),
              },
              { head: 'Status', sort: (row) => row.stage, cell: (row) => <span><Stage stage={row.stage} /><Unfinished {...row} /></span> },
            ]}
          />
          <Note>
            Answers, Example and Clear are the average marks out of 5. These are suggestions. A recruiter makes every final decision.
          </Note>
        </Card>
      )}
    </>
  )
}

export function ReportPage({ user }: { user: User }) {
  const { id } = useParams()
  const { data, error, reload } = useLoad<Detail>(`/applications/${id}`, (item) => item.interview?.report_status === 'writing')
  const [reading, setReading] = useState(false)
  const retry = useAction()
  const interview = data?.interview
  useTitle(data && `Report: ${data.candidate.name}`)
  if (!data) return error ? <Problem>{error}</Problem> : <p>Loading</p>
  if (!interview?.completed_at) return <p>This interview is not finished yet.</p>
  const { candidate, score_parts: parts } = data
  const marked = interview.answers.filter((item) => item.marks)
  return (
    <>
      <Link className={BACK} to="/reports"><ArrowLeft size={20} aria-hidden /> Interview reports</Link>
      <PageHead>
        <div className="flex gap-4">
          <Initials name={candidate.name} large />
          <div>
            <h1>{candidate.name}</h1>
            <p className="text-soft">{data.job.title}, interviewed {day(interview.completed_at)}</p>
            <p className="mb-2 text-soft">{[candidate.email, candidate.phone].filter(Boolean).join(', ')}</p>
            <div className="flex flex-wrap gap-2"><Stage stage={data.stage} /><Unfinished {...interview} /></div>
          </div>
        </div>
        <Actions>
          <Button onClick={() => setReading(true)}>View resume</Button>
          {user.role === 'recruiter' && <Link className={button()} to={`/candidates/${id}`}>Open candidate</Link>}
        </Actions>
      </PageHead>
      {reading && <ResumeWindow ids={[data.id]} start={data.id} onClose={() => setReading(false)} />}
      <Problem>{retry.error ?? error}</Problem>
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(280px,2fr)] gap-6 max-desk:grid-cols-[1fr]">
        <div>
          <Card title="Interview score" aside={interview.summary && <span className={chip()}>Written by AI</span>}>
            {interview.score !== null && (
              <>
                <p className={SCORE}>{interview.score} out of 100</p>
                <p>Suggestion: <strong>{SUGGESTIONS[interview.suggestion!]}</strong></p>
                <p>{interview.summary}</p>
              </>
            )}
            {interview.not_asked.length > 0 && (
              <div className={`${notice('check')} mt-3`}>
                <Clock size={20} aria-hidden />
                <div>
                  The time was up after {interview.answered} of {interview.planned} questions. The score only counts what was
                  answered. Not answered:
                  <ul className="list-disc pl-5">{interview.not_asked.map((question) => <li key={question}>{question}</li>)}</ul>
                </div>
              </div>
            )}
            {marked.length > 0 && (
              <table className="my-3">
                <thead>
                  <tr>
                    <th scope="col">Question</th>
                    {Object.entries(CRITERIA).map(([key, [long, short]]) => <th key={key} scope="col" className="number" title={long}>{short}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {marked.map((item) => (
                    <tr key={item.number}>
                      <th scope="row"><a href={`#answer-${item.number}`}>Question {item.number}</a></th>
                      {Object.keys(CRITERIA).map((key) => <td key={key} className="number">{item.marks![key].mark} / 5</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {interview.report_status === 'writing' && (
              <p role="status">The report is being written. This can take two minutes. This page updates by itself.</p>
            )}
            {interview.report_status === 'failed' && (
              <>
                <p>No AI service could write the report. The answers are below, so you can judge them yourself.</p>
                {user.role === 'recruiter' && (
                  <Button
                    disabled={retry.busy}
                    onClick={() => retry.run(async () => { await api(`/applications/${id}/report`, 'POST'); reload() })}
                  >
                    Try again
                  </Button>
                )}
              </>
            )}
            {interview.ended_early && <p>The candidate ended the interview early. Open questions count as 0.</p>}
            <Note>The score is a suggestion. A recruiter makes the final decision.</Note>
          </Card>
          <Card title="Resume score">
            {data.score === null || !parts ? (
              <p>There is no resume score.</p>
            ) : (
              <>
                <p className={SCORE}>{data.score} out of 100</p>
                <Skills name="Essential skills" found={parts.essential_found} missing={parts.essential_missing} />
                <Skills name="Preferred skills" found={parts.preferred_found} missing={parts.preferred_missing} />
                <p>{parts.years} years of experience</p>
              </>
            )}
          </Card>
          {interview.answers.map((item) => <AnswerCard key={item.number} item={item} />)}
        </div>
        <div className="self-start desk:sticky desk:top-6 desk:max-h-[calc(100dvh-3rem)] desk:overflow-y-auto">
          {user.role === 'recruiter' && <TellCard key={data.decisions.length} detail={data} onSaved={reload} />}
          {user.role === 'recruiter' ? <DecisionCard detail={data} onSaved={reload} /> : <PastDecisions detail={data} />}
          <Comments detail={data} user={user} onSaved={reload} />
        </div>
      </div>
    </>
  )
}

function AnswerCard({ item }: { item: Answer }) {
  const quote = 'my-2 border-l-2 border-line pl-4 whitespace-pre-line'
  return (
    <section id={`answer-${item.number}`} className="scroll-mt-6">
      <Card title={`${item.number}. ${item.question}`}>
        <blockquote className={quote}>{item.answer || 'No answer'}</blockquote>
        {item.follow_up && (
          <>
            <p className="mt-3 font-medium">Follow-up: {item.follow_up}</p>
            {/* Reports from before 26 December 2026 keep both answers together in the first one. */}
            {item.follow_up_answer !== undefined && <blockquote className={quote}>{item.follow_up_answer || 'No answer'}</blockquote>}
          </>
        )}
        {item.corrected && <p className="text-note text-soft">The candidate corrected the text that speech to text wrote.</p>}
        {item.marks && (
          <details className="mt-3">
            <summary>Marks and the words behind them</summary>
            <dl className="mt-2">
              {Object.entries(CRITERIA).map(([key, [words]]) => {
                const { mark, quote: proof } = item.marks![key]
                return (
                  <div key={key} className="mb-2">
                    <dt className="font-medium">{words}: {mark} / 5</dt>
                    <dd className="text-soft">{proof ? `“${proof}”` : 'No matching quote found, check this mark yourself'}</dd>
                  </div>
                )
              })}
            </dl>
          </details>
        )}
      </Card>
    </section>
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
    <ul className={LOG}>
      {detail.decisions.map((item, index) => (
        <li key={index}>
          <strong>{DECISIONS[item.decision]}</strong>{item.overrides && ', different from the suggestion'}
          {item.reason && <span className="block">{item.reason}</span>}
          <small>{item.by}, {day(item.at)}</small>
        </li>
      ))}
    </ul>
  )
}

export function DecisionCard({ detail, onSaved }: { detail: Detail; onSaved: () => void }) {
  const { busy, error, run } = useAction()
  const [chosen, setChosen] = useState('')
  const report = detail.interview?.score != null
  const different = report && chosen !== '' && !detail.interview!.follows.includes(chosen)
  const hint = !report ? 'needed, because there is no interview report' : different ? 'needed, because this is different from the suggestion' : 'optional'
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    run(async () => {
      await api(`/applications/${detail.id}/decision`, 'POST', Object.fromEntries(new FormData(form)))
      form.reset()
      setChosen('')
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
            <Tick key={key} className="my-1" type="radio" name="decision" value={key} onChange={() => setChosen(key)} required>{words}</Tick>
          ))}
        </fieldset>
        <Field label={`Reason (${hint})`}>
          <textarea name="reason" rows={3} maxLength={2000} required={!report || different} />
        </Field>
        <Problem>{error}</Problem>
        <Button disabled={busy}>Save decision</Button>
      </form>
    </Card>
  )
}

const RECOMMEND = { yes: 'I recommend this person', no: 'I do not recommend this person' }

function Comments({ detail, user, onSaved }: { detail: Detail; user: User; onSaved: () => void }) {
  const [editing, setEditing] = useState<number>()
  const { busy, error, run } = useAction()
  const remove = (comment: Comment) =>
    confirm('Delete your comment?') &&
    run(async () => {
      await api(`/comments/${comment.id}`, 'DELETE')
      onSaved()
    })
  return (
    <Card title="Comments">
      <Problem>{error}</Problem>
      <ul className={LOG}>
        {detail.comments.map((item) =>
          item.id === editing ? (
            <li key={item.id}>
              <CommentForm
                user={user}
                old={item}
                path={`/comments/${item.id}`}
                onSaved={() => { setEditing(undefined); onSaved() }}
                onCancel={() => setEditing(undefined)}
              />
            </li>
          ) : (
            <li key={item.id}>
              {item.recommend && (
                <p className="mb-1">
                  {item.recommend === 'yes' ? <Chip tone="good" icon={ThumbsUp}>Recommends</Chip> : <Chip tone="check" icon={ThumbsDown}>Does not recommend</Chip>}
                </p>
              )}
              <p className="whitespace-pre-line">{item.text}</p>
              <small>{item.by}, {day(item.at)}{item.edited && ', changed later'}</small>
              {item.mine && (
                <span className="flex gap-4">
                  <Button variant="link" onClick={() => setEditing(item.id)}>Edit</Button>
                  <Button variant="link" disabled={busy} onClick={() => remove(item)}>Delete</Button>
                </span>
              )}
            </li>
          ),
        )}
      </ul>
      {!editing && <CommentForm user={user} path={`/applications/${detail.id}/comments`} onSaved={onSaved} />}
    </Card>
  )
}

function CommentForm({ user, old, path, onSaved, onCancel }: {
  user: User; old?: Comment; path: string; onSaved: () => void; onCancel?: () => void
}) {
  const { busy, error, run } = useAction()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    run(async () => {
      await api(path, old ? 'PUT' : 'POST', Object.fromEntries(new FormData(form)))
      form.reset()
      onSaved()
    })
  }
  return (
    <form onSubmit={submit}>
      {user.role === 'hiring_manager' && (
        <fieldset>
          <legend>My advice</legend>
          {Object.entries(RECOMMEND).map(([key, words]) => (
            <Tick key={key} className="my-1" type="radio" name="recommend" value={key} defaultChecked={old?.recommend === key} required>{words}</Tick>
          ))}
        </fieldset>
      )}
      <Field label={old ? 'Change your comment' : 'Add a comment'}>
        <textarea name="text" rows={3} maxLength={2000} defaultValue={old?.text} required />
      </Field>
      <Problem>{error}</Problem>
      <Actions>
        <Button disabled={busy}>Save comment</Button>
        {onCancel && <Button type="button" onClick={onCancel}>Cancel</Button>}
      </Actions>
    </form>
  )
}
