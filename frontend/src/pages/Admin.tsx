import { useState, type FormEvent } from 'react'
import { api, useLoad, type Company, type User } from '../api'
import { Actions, Button, Card, DataTable, Dialog, Field, Note, notice, PageHead, Problem, useAction, useTitle } from '../ui'
import { NewPassword } from './Password'

const ROLES = { recruiter: 'Recruiter', hiring_manager: 'Hiring manager', admin: 'Admin' }
const options = Object.entries(ROLES).map(([key, words]) => <option key={key} value={key}>{words}</option>)

export function Accounts({ me }: { me: User }) {
  const { data, error, reload } = useLoad<User[]>('/users')
  const action = useAction()
  const [message, setMessage] = useState<string>()
  const [open, setOpen] = useState<{ user: User; what: 'edit' | 'password' }>()
  useTitle('Accounts')

  const change = (user: User, body: object, words: string) =>
    action.run(async () => {
      setMessage(undefined)
      const saved = await api<User>(`/users/${user.id}`, 'PATCH', body)
      setMessage(`${saved.name}: ${words}`)
      setOpen(undefined)
      reload()
    })

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    action.run(async () => {
      setMessage(undefined)
      const user = await api<User>('/users', 'POST', Object.fromEntries(new FormData(form)))
      setMessage(`${user.name}: account added`)
      form.reset()
      reload()
    })
  }

  function edit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    change(open!.user, Object.fromEntries(new FormData(event.currentTarget)), 'name and email saved')
  }

  const show = (user: User, what: 'edit' | 'password') => {
    action.clear()
    setOpen({ user, what })
  }

  return (
    <>
      <PageHead><h1>Accounts</h1></PageHead>
      <Problem>{(!open && action.error) || error}</Problem>
      {message && <p role="status" className={notice()}>{message}</p>}
      {data && (
        <Card>
          <DataTable
            rows={data}
            columns={[
              { head: 'Name', cell: (user) => user.name, sort: (user) => user.name },
              { head: 'Email', cell: (user) => user.email, sort: (user) => user.email },
              {
                head: 'Role',
                sort: (user) => user.role,
                cell: (user) => (
                  <select
                    aria-label={`Role of ${user.name}`}
                    value={user.role}
                    disabled={user.id === me.id || action.busy}
                    onChange={(event) => {
                      const role = event.target.value as User['role']
                      if (confirm(`Change ${user.name} from ${ROLES[user.role]} to ${ROLES[role]}?`)) change(user, { role }, 'role changed')
                    }}
                  >
                    {options}
                  </select>
                ),
              },
              {
                head: 'Status',
                cell: (user) => (
                  <span>
                    {user.active ? 'Active ' : 'Turned off '}
                    {user.id !== me.id && (
                      <Button
                        variant="link"
                        aria-label={`${user.active ? 'Turn off' : 'Turn on'} ${user.name}`}
                        disabled={action.busy}
                        onClick={() =>
                          (!user.active || confirm(`Turn off ${user.name}? They will be signed out and cannot sign in.`)) &&
                          change(user, { active: !user.active }, user.active ? 'turned off' : 'turned on')
                        }
                      >
                        {user.active ? 'Turn off' : 'Turn on'}
                      </Button>
                    )}
                  </span>
                ),
              },
              {
                head: 'Change',
                cell: (user) => (
                  <span className="flex gap-4">
                    <Button variant="link" aria-label={`Edit ${user.name}`} onClick={() => show(user, 'edit')}>Edit</Button>
                    {user.id !== me.id && (
                      <Button variant="link" aria-label={`Set a new password for ${user.name}`} onClick={() => show(user, 'password')}>
                        New password
                      </Button>
                    )}
                  </span>
                ),
              },
            ]}
          />
        </Card>
      )}
      {open && (
        <Dialog title={open.what === 'edit' ? 'Edit account' : 'New password'} onClose={() => setOpen(undefined)}>
          <h2 className="mb-3">{open.what === 'edit' ? `Edit ${open.user.name}` : `New password for ${open.user.name}`}</h2>
          {open.what === 'edit' ? (
            <form onSubmit={edit}>
              <Problem>{action.error}</Problem>
              <Field label="Name"><input name="name" defaultValue={open.user.name} required maxLength={100} /></Field>
              <Field label="Email, also used to sign in"><input name="email" type="email" defaultValue={open.user.email} required /></Field>
              <Button variant="primary" disabled={action.busy}>Save</Button>
            </form>
          ) : (
            <NewPassword
              busy={action.busy}
              error={action.error}
              save={(form) => change(open.user, { password: form.get('password') }, 'password changed')}
              before={<p className="mb-4 text-soft">They are signed out now, and choose their own password at the next sign-in.</p>}
            >
              Save password
            </NewPassword>
          )}
          <Button className="mt-3" onClick={() => setOpen(undefined)}>Cancel</Button>
        </Dialog>
      )}
      <form className="max-w-160" onSubmit={add}>
        <Card title="Add an account">
          <Field label="Name"><input name="name" required maxLength={100} /></Field>
          <Field label="Email"><input name="email" type="email" required /></Field>
          <Field label="First password (10 or more characters)">
            <input name="password" type="password" autoComplete="new-password" minLength={10} required />
          </Field>
          <Field label="Role"><select name="role">{options}</select></Field>
          <Button variant="primary" disabled={action.busy}>Add account</Button>
          <Note>They choose their own password at the first sign-in.</Note>
        </Card>
      </form>
    </>
  )
}

type Entry = { id: number; at: string; user: string; action: string; subject: string; details: Record<string, unknown> }
const NO_FILTER = { user_id: '', action: '', from: '', to: '' }

export function Audit() {
  const [before, setBefore] = useState<number>()
  const [filter, setFilter] = useState(NO_FILTER)
  const people = useLoad<User[]>('/users').data ?? []
  const actions = useLoad<string[]>('/audit/actions').data ?? []
  useTitle('Audit log')

  const query = new URLSearchParams()
  if (before) query.set('before', String(before))
  if (filter.user_id) query.set('user_id', filter.user_id)
  if (filter.action) query.set('action', filter.action)
  if (filter.from) query.set('since', new Date(`${filter.from}T00:00`).toISOString())
  if (filter.to) {
    const end = new Date(`${filter.to}T00:00`)
    end.setDate(end.getDate() + 1)
    query.set('until', end.toISOString())
  }
  const { data, error } = useLoad<Entry[]>(`/audit?${query}`)
  const change = (name: keyof typeof NO_FILTER) => (event: { target: { value: string } }) => {
    setBefore(undefined)
    setFilter({ ...filter, [name]: event.target.value })
  }
  return (
    <>
      <PageHead><h1>Audit log</h1></PageHead>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Who">
          <select value={filter.user_id} onChange={change('user_id')}>
            <option value="">Everybody</option>
            {people.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select>
        </Field>
        <Field label="What">
          <select value={filter.action} onChange={change('action')}>
            <option value="">Everything</option>
            {actions.map((name) => <option key={name}>{name}</option>)}
          </select>
        </Field>
        <Field label="From"><input type="date" value={filter.from} onChange={change('from')} /></Field>
        <Field label="To"><input type="date" value={filter.to} onChange={change('to')} /></Field>
        {Object.values(filter).some(Boolean) && (
          <Button className="mb-4" onClick={() => { setBefore(undefined); setFilter(NO_FILTER) }}>Clear</Button>
        )}
      </div>
      <Problem>{error}</Problem>
      {data?.length === 0 && <p>Nothing found.</p>}
      {data && data.length > 0 && (
        <Card>
          <DataTable
            rows={data}
            columns={[
              { head: 'When', cell: (entry) => <span className="font-normal">{new Date(entry.at).toLocaleString('en-GB')}</span> },
              { head: 'Who', cell: (entry) => entry.user },
              { head: 'What', cell: (entry) => entry.action },
              { head: 'About', cell: (entry) => entry.subject },
              { head: 'Details', cell: (entry) => details(entry.details) },
            ]}
          />
        </Card>
      )}
      <Actions>
        {before && <Button onClick={() => setBefore(undefined)}>Newest</Button>}
        {data?.length === 100 && <Button onClick={() => setBefore(data.at(-1)!.id)}>Older</Button>}
      </Actions>
    </>
  )
}

const details = (all: Record<string, unknown>) =>
  Object.entries(all)
    .filter(([, value]) => value !== null && value !== false)
    .map(([key, value]) => (value === true ? key : `${key}: ${value}`).replaceAll('_', ' '))
    .join(', ')

export function CompanyPage() {
  const { data, error } = useLoad<Company>('/company')
  const action = useAction()
  const [saved, setSaved] = useState(false)
  useTitle('Company')

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setSaved(false)
    action.run(async () => {
      await api('/company', 'PUT', {
        name: form.get('name'),
        contact_email: form.get('contact_email') || null,
        reply_days: Number(form.get('reply_days')),
      })
      setSaved(true)
    })
  }

  return (
    <div className="max-w-160">
      <PageHead><h1>Company</h1></PageHead>
      <Problem>{action.error ?? error}</Problem>
      {saved && <p role="status" className={notice()}>Saved.</p>}
      {data && (
        <form onSubmit={save}>
          <Card title="What candidates see">
            <Field label="Company name"><input name="name" defaultValue={data.name} maxLength={100} /></Field>
            <Field label="Email for questions. Empty: the email of the recruiter">
              <input name="contact_email" type="email" defaultValue={data.contact_email ?? ''} maxLength={200} />
            </Field>
            <Field label="Candidates hear from you within this many days">
              <input name="reply_days" type="number" min={1} max={90} defaultValue={data.reply_days} required />
            </Field>
            <Button variant="primary" disabled={action.busy}>Save</Button>
            <Note>This is on the interview pages and in the invite email.</Note>
          </Card>
        </form>
      )}
    </div>
  )
}
