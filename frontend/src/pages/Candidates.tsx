import { CircleCheck, TriangleAlert } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { api, useLoad, type Invite, type Job, type Row } from '../api'
import { Card, Chip, InviteResult, Problem, SOURCES, Stage, useAction } from '../ui'

const stillReading = (rows: Row[]) => rows.some((row) => row.resume_status === 'waiting')

export function AllCandidates() {
  const { data, error } = useLoad<Row[]>('/applications', stillReading)
  return (
    <>
      <header className="page-head">
        <h1>Candidates</h1>
      </header>
      <Problem>{error}</Problem>
      {data && <Ranking rows={data} showJob />}
    </>
  )
}

function Ranking({ rows, showJob }: { rows: Row[]; showJob?: boolean }) {
  if (!rows.length) return <p>There are no candidates yet.</p>
  return (
    <section className="card">
      <table>
        <thead>
          <tr>
            <th scope="col">Candidate</th>
            {showJob && <th scope="col">Job</th>}
            <th scope="col" className="number">Score</th>
            <th scope="col" className="number">Essential skills</th>
            <th scope="col" className="number">Years</th>
            <th scope="col">Source</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row"><Link to={`/candidates/${row.id}`}>{row.candidate}</Link></th>
              {showJob && <td>{row.job_title}</td>}
              <td className="number">
                {row.score !== null && row.score > row.invite_score && (
                  <CircleCheck className="good-text" size={16} role="img" aria-label="Above the invite score" />
                )}{' '}
                {row.score ?? '–'}
              </td>
              <td className="number">{row.essential ? `${row.essential[0]} of ${row.essential[1]}` : '–'}</td>
              <td className="number">{row.years ?? '–'}</td>
              <td>{SOURCES[row.source]}</td>
              <td className="chips">
                {row.resume_status === 'waiting' && <Chip>Reading the resume</Chip>}
                {row.resume_status === 'needs_look' && <Chip tone="check" icon={TriangleAlert}>Needs a manual look</Chip>}
                {row.resume_status !== 'waiting' && <Stage stage={row.stage} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">The score is a suggestion. A recruiter makes every final decision.</p>
    </section>
  )
}

export function JobPage() {
  const { id } = useParams()
  const job = useLoad<Job>(`/jobs/${id}`)
  const list = useLoad<Row[]>(`/applications?job_id=${id}`, stillReading)
  const { busy, error, run } = useAction()
  const [message, setMessage] = useState<string>()
  const [invites, setInvites] = useState<Invite[]>()
  const ready = list.data?.filter((row) => row.stage === 'not_invited' && row.score !== null && row.score > row.invite_score)

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    run(async () => {
      setMessage(undefined)
      const result = await api<{ added: number; problems: string[] }>(`/jobs/${id}/resumes`, 'POST', new FormData(form))
      setMessage([`${result.added} added.`, ...result.problems].join(' '))
      form.reset()
      list.reload()
    })
  }

  if (!job.data) return <Problem>{job.error}</Problem>
  return (
    <>
      <header className="page-head">
        <h1>{job.data.title}</h1>
        <div className="actions">
          <Link className="button" to={`/jobs/${id}/edit`}>Change job</Link>
          <button
            className="primary"
            disabled={busy || !ready?.length}
            onClick={() =>
              confirm(`Send an interview invite to ${ready?.length} people?`) &&
              run(async () => {
                setInvites(await api<Invite[]>(`/jobs/${id}/invite-all`, 'POST'))
                list.reload()
              })
            }
          >
            Invite all above {job.data.invite_score} ({ready?.length ?? 0})
          </button>
        </div>
      </header>
      <Problem>{error ?? list.error}</Problem>
      <InviteResult invites={invites} />
      {message && <p role="status" className="notice">{message}</p>}
      {job.data.is_open ? (
        <Card title="Add resumes">
          <div className="add-resumes">
            <form onSubmit={upload}>
              <label className="field">
                PDF or Word files, up to 5 MB each
                <input name="files" type="file" accept=".pdf,.docx" multiple required />
              </label>
              <label className="tick">
                <input name="is_test" type="checkbox" value="true" /> These are made-up people. Leave this empty for real people.
              </label>
              <button disabled={busy}>Upload</button>
            </form>
            <div>
              <p>Or take everybody from the talent pool who is not in this list yet.</p>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const { added } = await api<{ added: number }>(`/jobs/${id}/import`, 'POST')
                    setMessage(`${added} added from the talent pool.`)
                    list.reload()
                  })
                }
              >
                Import from the talent pool
              </button>
            </div>
          </div>
        </Card>
      ) : (
        <p>This job is closed. Open it again to add resumes.</p>
      )}
      {list.data && <Ranking rows={list.data} />}
    </>
  )
}
