import type { FormEvent } from 'react'
import { api, type User } from '../api'
import { Logo } from '../App'
import { Problem, useAction } from '../ui'

export default function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const { busy, error, run } = useAction()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    run(async () => onLogin(await api<User>('/login', 'POST', body)))
  }

  return (
    <main className="login">
      <Logo />
      <form className="card" onSubmit={submit}>
        <h1>Sign in</h1>
        <Problem>{error}</Problem>
        <label className="field">
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label className="field">
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button className="primary" disabled={busy}>
          Sign in
        </button>
      </form>
    </main>
  )
}
