import { CircleCheck, TriangleAlert, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { api, useLoad, type Invite, type Job, type Row } from '../api'
import ResumeWindow from '../ResumeWindow'
import {
  Actions, Button, button, Card, Chip, COPY_FIRST, DataTable, Field, Note, notice, PageHead, Problem, Skills, SOURCES, Stage, Tick,
  useAction, useInvites, useLeaveWarning, useParam, useTitle,
} from '../ui'

const stillReading = (rows: Row[]) => rows.some((row) => row.resume_status === 'waiting')

/** The dashboard links use these names too. */
export const FILTERS: Record<string, [string, (row: Row) => boolean]> = {
  needs_decision: ['Needs a decision', (row) => row.stage === 'interviewed' || row.stage === 'human_done'],
  human_requested: ['Wants a human interview', (row) => row.stage === 'human_requested'],
  needs_look: ['Resume needs a manual look', (row) => row.resume_status === 'needs_look'],
  not_emailed: ['Invite email not sent', (row) => row.email_failed],
  not_told: ['Not told about the decision', (row) => !row.told],
  duplicate: ['Added twice', (row) => row.duplicate],
  above: ['Above the invite score', (row) => row.score !== null && row.score > row.invite_score],
  not_invited: ['Not invited yet', (row) => row.stage === 'not_invited'],
  invited: ['Invited, not started', (row) => row.stage === 'invited'],
  started: ['Interview started', (row) => row.stage === 'started'],
  was_invited: ['Everybody who was invited', (row) => row.invited],
  was_interviewed: ['Everybody who was interviewed', (row) => row.interviewed],
  shortlisted: ['Shortlisted', (row) => row.stage === 'shortlisted'],
  hired: ['Hired', (row) => row.stage === 'hired'],
  rejected: ['Rejected', (row) => row.stage === 'rejected'],
  talent_pool: ['Back to talent pool', (row) => row.stage === 'talent_pool'],
}

export function AllCandidates() {
  const { data, error } = useLoad<Row[]>('/applications', stillReading)
  useTitle('Candidates')
  return (
    <>
      <PageHead>
        <h1>Candidates</h1>
      </PageHead>
      <Problem>{error}</Problem>
      {data && <Ranking rows={data} showJob />}
    </>
  )
}

function Ranking({ rows, showJob }: { rows: Row[]; showJob?: boolean }) {
  const [search, setSearch] = useParam('search')
  const [filter, setFilter] = useParam('show')
  const [job, setJob] = useParam('job')
  const [resume, setResume] = useState<{ id: number; ids: number[] }>()
  const { pathname, search: query } = useLocation()
  if (!rows.length) return <p>There are no candidates yet.</p>

  const words = search.trim().toLowerCase()
  const found = rows.filter(
    (row) =>
      (!words || `${row.candidate} ${row.job_title}`.toLowerCase().includes(words)) &&
      (!FILTERS[filter] || FILTERS[filter][1](row)) &&
      (!job || String(row.job_id) === job),
  )
  const jobs = new Map(rows.map((row) => [row.job_id, row.job_title]))
  // The open person gets this list, so Next and Previous follow the same order.
  const link = (row: { id: number }, list: Row[]) => ({
    to: `/candidates/${row.id}`,
    state: { ids: list.map((one) => one.id), from: pathname + query },
  })
  return (
    <Card>
      <div className="flex flex-wrap items-end gap-x-3">
        <Field label="Search" className="mb-4 min-w-60 max-sm:w-full">
          <input type="search" placeholder={showJob ? 'Name or job' : 'Name'} value={search} onChange={(event) => setSearch(event.target.value)} />
        </Field>
        <Field label="Show" className="mb-4 max-sm:w-full">
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="">Everybody ({rows.length})</option>
            {Object.entries(FILTERS).map(([key, [name, fits]]) => {
              const count = rows.filter(fits).length
              return (count > 0 || key === filter) && <option key={key} value={key}>{name} ({count})</option>
            })}
          </select>
        </Field>
        {showJob && jobs.size > 1 && (
          <Field label="Job" className="mb-4 max-sm:w-full">
            <select value={job} onChange={(event) => setJob(event.target.value)}>
              <option value="">All jobs</option>
              {[...jobs].map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
          </Field>
        )}
      </div>
      {!found.length && <p>Nobody fits this search.</p>}
      {found.length > 0 && (
        <DataTable
          rows={found}
          columns={[
            { head: 'Candidate', sort: (row) => row.candidate, cell: (row, all) => <Link {...link(row, all)}>{row.candidate}</Link> },
            {
              head: 'Resume',
              cell: (row, all) => (
                <Button variant="link" aria-label={`View the resume of ${row.candidate}`} onClick={() => setResume({ id: row.id, ids: all.map((one) => one.id) })}>
                  View
                </Button>
              ),
            },
            ...(showJob ? [{ head: 'Job', sort: (row: Row) => row.job_title, cell: (row: Row) => row.job_title }] : []),
            {
              head: 'Score',
              number: true,
              sort: (row) => row.score,
              cell: (row) => (
                <span>
                  {row.score !== null && row.score > row.invite_score && (
                    <CircleCheck className="inline align-[-3px] text-good" size={16} role="img" aria-label="Above the invite score" />
                  )}{' '}
                  {row.score ?? '–'}
                </span>
              ),
            },
            {
              head: 'Essential skills',
              number: true,
              sort: (row) => row.essential && row.essential[0] / row.essential[1],
              cell: (row) => (row.essential ? `${row.essential[0]} of ${row.essential[1]}` : '–'),
            },
            { head: 'Years', number: true, sort: (row) => row.years, cell: (row) => row.years ?? '–' },
            { head: 'Source', sort: (row) => SOURCES[row.source], cell: (row) => SOURCES[row.source] },
            {
              head: 'Status',
              sort: (row) => row.stage,
              cell: (row) => (
                <span>
                  {row.resume_status === 'waiting' && <Chip>Reading the resume</Chip>}
                  {row.resume_status === 'needs_look' && <Chip tone="check" icon={TriangleAlert}>Needs a manual look</Chip>}
                  {row.resume_status !== 'waiting' && <Stage stage={row.email_failed ? 'not_emailed' : row.stage} />}
                  {row.duplicate && <Chip tone="check" icon={Users}>Added twice</Chip>}
                </span>
              ),
            },
          ]}
        />
      )}
      <Note>The score is a suggestion. A recruiter makes every final decision.</Note>
      {resume && (
        <ResumeWindow
          ids={resume.ids}
          start={resume.id}
          onClose={() => setResume(undefined)}
          more={(id) => (
            <Link className={button('primary')} to={`/candidates/${id}`} state={{ ids: resume.ids, from: pathname + query }}>Open candidate</Link>
          )}
        />
      )}
    </Card>
  )
}

export function JobPage() {
  const { id } = useParams()
  const job = useLoad<Job>(`/jobs/${id}`)
  const list = useLoad<Row[]>(`/applications?job_id=${id}`, stillReading)
  const { busy, error, run } = useAction()
  const [message, setMessage] = useState<string[]>()
  const [adding, setAdding] = useState(false)
  const invites = useInvites()
  useLeaveWarning(invites.uncopied, COPY_FIRST)
  useTitle(job.data?.title)
  const ready = list.data?.filter((row) => row.ready).length ?? 0
  const failed = list.data?.filter((row) => row.email_failed).length ?? 0
  const reading = list.data?.filter((row) => row.resume_status === 'waiting').length

  const people = (count: number) => `${count} ${count === 1 ? 'person' : 'people'}`
  const invite = (question: string, again = false) =>
    confirm(question) &&
    run(async () => {
      invites.add(await api<Invite[]>(`/jobs/${id}/invite-all?again=${again}`, 'POST'))
      list.reload()
    })

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    run(async () => {
      setMessage(undefined)
      const result = await api<{ added: number; problems: string[] }>(`/jobs/${id}/resumes`, 'POST', new FormData(form))
      setMessage([`${result.added} added.`, ...result.problems])
      form.reset()
      list.reload()
    })
  }

  if (!job.data) return job.error ? <Problem>{job.error}</Problem> : <p>Loading</p>
  return (
    <>
      <PageHead>
        <div>
          <h1>{job.data.title}</h1>
          <p className="text-soft">{[job.data.department, job.data.is_open ? 'Open' : 'Closed'].filter(Boolean).join(', ')}</p>
        </div>
        <Actions>
          <Link className={button()} to={`/jobs/${id}/edit`}>Change job</Link>
          {job.data.is_open && list.data && list.data.length > 0 && (
            <Button aria-expanded={adding} onClick={() => setAdding(!adding)}>Add resumes</Button>
          )}
          {failed > 0 && (
            <Button
              disabled={busy}
              onClick={() => invite(`The invite email to ${people(failed)} was not sent. Send it again? Links you copied before stop working.`, true)}
            >
              Invite again ({failed})
            </Button>
          )}
          <Button
            variant="primary"
            disabled={busy || !ready}
            onClick={() => invite(`Send an interview invite to ${people(ready)}?`)}
          >
            Invite all above {job.data.invite_score} ({ready})
          </Button>
        </Actions>
      </PageHead>
      <Problem>{error ?? list.error}</Problem>
      {invites.view}
      {message && (
        <div role="status" className={notice()}>
          <ul>{message.map((line, index) => <li key={index}>{line}</li>)}</ul>
        </div>
      )}
      {Boolean(reading) && <p role="status" className={notice()}>Reading {reading} {reading === 1 ? 'resume' : 'resumes'}. The list updates by itself.</p>}
      {!job.data.is_open && <p className="mb-4">This job is closed. Open it again to add resumes.</p>}
      {job.data.is_open && (adding || list.data?.length === 0) && (
        <Card title="Add resumes">
          <div className="grid grid-cols-2 gap-8 max-desk:grid-cols-[1fr]">
            <form onSubmit={upload}>
              <Field label="PDF or Word files, up to 5 MB each">
                <input name="files" type="file" accept=".pdf,.docx" multiple required />
              </Field>
              <Tick type="checkbox" name="is_test" value="true">These are made-up people. Leave this empty for real people.</Tick>
              <Button disabled={busy}>Upload</Button>
            </form>
            <div>
              <p className="mb-4">Or take everybody from the talent pool who is not in this list yet.</p>
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const { added } = await api<{ added: number }>(`/jobs/${id}/import`, 'POST')
                    setMessage([`${added} added from the talent pool.`])
                    list.reload()
                  })
                }
              >
                Import from the talent pool
              </Button>
            </div>
          </div>
        </Card>
      )}
      <Card>
        <details>
          <summary>About this job</summary>
          <p className="my-3 whitespace-pre-line">{job.data.description}</p>
          <Skills name="Essential skills" list={job.data.essential_skills} />
          <Skills name="Preferred skills" list={job.data.preferred_skills} />
          <p>Experience asked for: {job.data.min_years} years. Interview: {job.data.interview_minutes} minutes.</p>
          <p>Hiring manager: {job.data.hiring_manager ?? 'nobody'}</p>
        </details>
      </Card>
      {list.data && <Ranking rows={list.data} />}
    </>
  )
}
