import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, useLoad, type Job } from '../api'
import {
  Actions, Button, button, Card, DataTable, Field, PageHead, Problem, Tick, useAction, useLeaveWarning, useTitle,
} from '../ui'

export function Jobs() {
  const { data, error } = useLoad<Job[]>('/jobs')
  useTitle('Jobs')
  return (
    <>
      <PageHead>
        <h1>Jobs</h1>
        <Link className={button('primary')} to="/jobs/new">Add a job</Link>
      </PageHead>
      <Problem>{error}</Problem>
      {data?.length === 0 && <p>There are no jobs yet.</p>}
      {data && data.length > 0 && (
        <Card>
          <DataTable
            rows={data}
            columns={[
              { head: 'Job', cell: (job) => <Link to={`/jobs/${job.id}`}>{job.title}</Link>, sort: (job) => job.title },
              { head: 'Department', cell: (job) => job.department || 'Not set', sort: (job) => job.department || null },
              { head: 'Status', cell: (job) => (job.is_open ? 'Open' : 'Closed'), sort: (job) => (job.is_open ? 0 : 1) },
              { head: 'Invite score', number: true, cell: (job) => `Above ${job.invite_score}`, sort: (job) => job.invite_score },
              { head: 'Resumes', number: true, cell: (job) => job.resumes, sort: (job) => job.resumes },
            ]}
          />
        </Card>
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

const split = (value: FormDataEntryValue | null, at: string | RegExp) =>
  String(value ?? '').split(at).map((part) => part.trim()).filter(Boolean)
const SKILLS = /[,\n]/

function JobForm({ job }: { job?: Job }) {
  const managers = useLoad<{ id: number; name: string }[]>('/hiring-managers').data
  const { busy, error, run } = useAction()
  const navigate = useNavigate()
  const [changed, setChanged] = useState(false)
  const leaveFreely = useLeaveWarning(changed, 'Your changes to this job are not saved. Leave anyway?')
  useTitle(job ? `Change ${job.title}` : 'Add a job')

  const remove = () =>
    confirm(`Delete the job ${job!.title}?`) &&
    run(async () => {
      await api(`/jobs/${job!.id}`, 'DELETE')
      leaveFreely()
      navigate('/jobs')
    })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body = {
      title: form.get('title'),
      department: form.get('department'),
      description: form.get('description'),
      essential_skills: split(form.get('essential_skills'), SKILLS),
      preferred_skills: split(form.get('preferred_skills'), SKILLS),
      core_questions: split(form.get('core_questions'), '\n'),
      min_years: Number(form.get('min_years')),
      invite_score: Number(form.get('invite_score')),
      interview_minutes: Number(form.get('interview_minutes')),
      hiring_manager_id: Number(form.get('hiring_manager_id')) || null,
      is_open: form.get('is_open') === 'on',
    }
    run(async () => {
      const saved = await api<Job>(job ? `/jobs/${job.id}` : '/jobs', job ? 'PUT' : 'POST', body)
      leaveFreely()
      navigate(`/jobs/${saved.id}`)
    })
  }

  if (!managers) return null
  return (
    <form className="max-w-160" onSubmit={submit} onChange={() => setChanged(true)}>
      <PageHead>
        <h1>{job ? 'Change job' : 'Add a job'}</h1>
      </PageHead>
      <Card title="The job">
        <Field label="Job title">
          <input name="title" defaultValue={job?.title} maxLength={300} required />
        </Field>
        <Field label="Department">
          <input name="department" defaultValue={job?.department} maxLength={100} />
        </Field>
        <Field label="Description">
          <textarea name="description" rows={6} defaultValue={job?.description} maxLength={10000} required />
        </Field>
        <Field label="Essential skills, with commas or one on each line">
          <textarea name="essential_skills" rows={5} defaultValue={job?.essential_skills.join('\n')} required />
        </Field>
        <Field label="Preferred skills, with commas or one on each line">
          <textarea name="preferred_skills" rows={4} defaultValue={job?.preferred_skills.join('\n')} />
        </Field>
        <Field label="Years of experience asked for">
          <input name="min_years" type="number" min={0} max={40} defaultValue={job?.min_years ?? 0} required />
        </Field>
      </Card>
      <Card title="The interview">
        <Field label="Invite people who score above">
          <input name="invite_score" type="number" min={0} max={100} defaultValue={job?.invite_score ?? 80} required />
        </Field>
        <Field label="Length">
          <select name="interview_minutes" defaultValue={job?.interview_minutes ?? 10}>
            <option value={10}>10 minutes: 3 core and 2 resume questions, with follow-ups</option>
            <option value={5}>5 minutes: 2 core and 1 resume question</option>
          </select>
        </Field>
        <Field label="Core questions, one on each line (up to 3, everybody gets the same ones)">
          <textarea name="core_questions" rows={4} defaultValue={job?.core_questions.join('\n')} />
        </Field>
        <Field label="Hiring manager, who can read the reports">
          <select name="hiring_manager_id" defaultValue={job?.hiring_manager_id ?? ''}>
            <option value="">Nobody</option>
            {managers.map((manager) => (
              <option key={manager.id} value={manager.id}>{manager.name}</option>
            ))}
          </select>
        </Field>
        <Tick type="checkbox" name="is_open" defaultChecked={job?.is_open ?? true}>Open for new resumes</Tick>
      </Card>
      <Problem>{error}</Problem>
      <Actions>
        <Button variant="primary" disabled={busy}>Save job</Button>
        <Link className={button()} to={job ? `/jobs/${job.id}` : '/jobs'}>Cancel</Link>
        {job?.resumes === 0 && <Button type="button" variant="danger" disabled={busy} onClick={remove}>Delete job</Button>}
      </Actions>
    </form>
  )
}
