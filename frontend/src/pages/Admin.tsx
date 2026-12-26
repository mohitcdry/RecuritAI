import { useState, type FormEvent } from 'react'
import { api, useLoad, type User } from '../api'
import { Card, Problem, useAction } from '../ui'

const ROLES = { recruiter: 'Recruiter', hiring_manager: 'Hiring manager', admin: 'Admin' }
const options = Object.entries(ROLES).map(([key, words]) => <option key={key} value={key}>{words}</option>)

export function Accounts({ me }: { me: User }) {
  const { data, error, reload } = useLoad<User[]>('/users')
  const action = useAction()
  const [message, setMessage] = useState<string>()

  const change = (user: User, body: object, words: string) =>
    action.run(async () => {
      setMessage(undefined)
      await api(`/users/${user.id}`, 'PATCH', body)
      setMessage(`${user.name}: ${words}`)
      reload()
    })

  function newPassword(user: User) {
    const password = prompt(`New password for ${user.name} (10 or more characters). They will be signed out.`)
    if (password) change(user, { password }, 'password changed')
  }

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

  return (
    <>
      <header className="page-head"><h1>Accounts</h1></header>
      <Problem>{action.error ?? error}</Problem>
      {message && <p role="status" className="notice">{message}</p>}
      <section className="card">
        <table>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">Role</th>
              <th scope="col">Status</th>
              <th scope="col">Password</th>
            </tr>
          </thead>
          <tbody>
            {data?.map((user) => (
              <tr key={user.id}>
                <th scope="row">{user.name}</th>
                <td>{user.email}</td>
                <td>
                  <select
                    aria-label={`Role of ${user.name}`}
                    value={user.role}
                    disabled={user.id === me.id || action.busy}
                    onChange={(event) => change(user, { role: event.target.value }, 'role changed')}
                  >
                    {options}
                  </select>
                </td>
                <td>
                  {user.active ? 'Active ' : 'Turned off '}
                  {user.id !== me.id && (
                    <button
                      className="link"
                      aria-label={`${user.active ? 'Turn off' : 'Turn on'} ${user.name}`}
                      disabled={action.busy}
                      onClick={() => change(user, { active: !user.active }, user.active ? 'turned off' : 'turned on')}
                    >
                      {user.active ? 'Turn off' : 'Turn on'}
                    </button>
                  )}
                </td>
                <td>
                  <button className="link" aria-label={`Set a new password for ${user.name}`} disabled={action.busy} onClick={() => newPassword(user)}>
                    Set a new one
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <form className="narrow" onSubmit={add}>
        <Card title="Add an account">
          <label className="field">Name<input name="name" required maxLength={100} /></label>
          <label className="field">Email<input name="email" type="email" required /></label>
          <label className="field">
            First password (10 or more characters)
            <input name="password" type="password" autoComplete="new-password" minLength={10} required />
          </label>
          <label className="field">Role<select name="role">{options}</select></label>
          <button className="primary" disabled={action.busy}>Add account</button>
        </Card>
      </form>
    </>
  )
}

type Entry = { id: number; at: string; user: string; action: string; subject: string; details: Record<string, unknown> }

export function Audit() {
  const [before, setBefore] = useState<number>()
  const { data, error } = useLoad<Entry[]>(`/audit${before ? `?before=${before}` : ''}`)
  return (
    <>
      <header className="page-head"><h1>Audit log</h1></header>
      <Problem>{error}</Problem>
      {data && (
        <section className="card">
          <table>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">What</th>
                <th scope="col">About</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {data.map((entry) => (
                <tr key={entry.id}>
                  <td>{new Date(entry.at).toLocaleString('en-GB')}</td>
                  <td>{entry.user}</td>
                  <td>{entry.action}</td>
                  <td>{entry.subject}</td>
                  <td>
                    {Object.entries(entry.details)
                      .filter(([, value]) => value !== null)
                      .map(([key, value]) => `${key}: ${value}`.replaceAll('_', ' '))
                      .join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <div className="actions">
        {before && <button onClick={() => setBefore(undefined)}>Newest</button>}
        {data?.length === 100 && <button onClick={() => setBefore(data.at(-1)!.id)}>Older</button>}
      </div>
    </>
  )
}
