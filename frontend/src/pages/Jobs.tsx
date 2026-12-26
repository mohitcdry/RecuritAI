import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, useLoad, type Job } from '../api'
import { Card, Problem, useAction } from '../ui'

export function Jobs() {
  const { data, error } = useLoad<Job[]>('/jobs')
  return (
    <>
      <header className="page-head">
        <h1>Jobs</h1>
        <Link className="button primary" to="/jobs/new">Add a job</Link>
      </header>
      <Problem>{error}</Problem>
      {data?.length === 0 && <p>There are no jobs yet.</p>}
      {data && data.length > 0 && (
        <section className="card">
          <table>
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Department</th>
                <th scope="col">Status</th>
                <th scope="col" className="number">Invite score</th>
                <th scope="col" className="number">Resumes</th>
              </tr>
            </thead>
            <tbody>
              {data.map((job) => (
                <tr key={job.id}>
                  <th scope="row"><Link to={`/jobs/${job.id}`}>{job.title}</Link></th>
                  <td>{job.department || 'Not set'}</td>
                  <td>{job.is_open ? 'Open' : 'Closed'}</td>
                  <td className="number">Above {job.invite_score}</td>
                  <td className="number">{job.resumes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}

export function JobFormPage() {
  const { id } = useParams()
  return id ? <EditJob id={id} /> : <JobForm />
}

function EditJob({ id }: { id: string }) {
  const { data, error } = useLoad<Job>(`/jobs/${id}`)
  return data ? <JobForm job={data} /> : <Problem>{error}</Problem>
}

const lines = (value: FormDataEntryValue | null) =>
  String(value ?? '').split('\n').map((line) => line.trim()).filter(Boolean)

function JobForm({ job }: { job?: Job }) {
  const managers = useLoad<{ id: number; name: string }[]>('/hiring-managers').data
  const { busy, error, run } = useAction()
  const navigate = useNavigate()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body = {
      title: form.get('title'),
      department: form.get('department'),
      description: form.get('description'),
      essential_skills: lines(form.get('essential_skills')),
      preferred_skills: lines(form.get('preferred_skills')),
      core_questions: lines(form.get('core_questions')),
      min_years: Number(form.get('min_years')),
      invite_score: Number(form.get('invite_score')),
      interview_minutes: Number(form.get('interview_minutes')),
      hiring_manager_id: Number(form.get('hiring_manager_id')) || null,
      is_open: form.get('is_open') === 'on',
    }
    run(async () => {
      const saved = await api<Job>(job ? `/jobs/${job.id}` : '/jobs', job ? 'PUT' : 'POST', body)
      navigate(`/jobs/${saved.id}`)
    })
  }

  if (!managers) return null
  return (
    <form className="narrow" onSubmit={submit}>
      <header className="page-head">
        <h1>{job ? 'Change job' : 'Add a job'}</h1>
      </header>
      <Card title="The job">
        <label className="field">
          Job title
          <input name="title" defaultValue={job?.title} maxLength={300} required />
        </label>
        <label className="field">
          Department
          <input name="department" defaultValue={job?.department} maxLength={100} />
        </label>
        <label className="field">
          Description
          <textarea name="description" rows={6} defaultValue={job?.description} maxLength={10000} required />
        </label>
        <label className="field">
          Essential skills, one on each line
          <textarea name="essential_skills" rows={5} defaultValue={job?.essential_skills.join('\n')} required />
        </label>
        <label className="field">
          Preferred skills, one on each line
          <textarea name="preferred_skills" rows={4} defaultValue={job?.preferred_skills.join('\n')} />
        </label>
        <label className="field">
          Years of experience asked for
          <input name="min_years" type="number" min={0} max={40} defaultValue={job?.min_years ?? 0} required />
        </label>
      </Card>
      <Card title="The interview">
        <label className="field">
          Invite people who score above
          <input name="invite_score" type="number" min={0} max={100} defaultValue={job?.invite_score ?? 80} required />
        </label>
        <label className="field">
          Length
          <select name="interview_minutes" defaultValue={job?.interview_minutes ?? 10}>
            <option value={10}>10 minutes: 3 core and 2 resume questions, with follow-ups</option>
            <option value={5}>5 minutes: 2 core and 1 resume question</option>
          </select>
        </label>
        <label className="field">
          Core questions, one on each line (up to 3, everybody gets the same ones)
          <textarea name="core_questions" rows={4} defaultValue={job?.core_questions.join('\n')} />
        </label>
        <label className="field">
          Hiring manager, who can read the reports
          <select name="hiring_manager_id" defaultValue={job?.hiring_manager_id ?? ''}>
            <option value="">Nobody</option>
            {managers.map((manager) => (
              <option key={manager.id} value={manager.id}>{manager.name}</option>
            ))}
          </select>
        </label>
        <label className="tick">
          <input name="is_open" type="checkbox" defaultChecked={job?.is_open ?? true} /> Open for new resumes
        </label>
      </Card>
      <Problem>{error}</Problem>
      <button className="primary" disabled={busy}>Save job</button>
    </form>
  )
}
