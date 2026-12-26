import { useState, type FormEvent } from 'react'
import { api, type User } from '../api'
import { Button, Field, Problem, useAction, useTitle } from '../ui'
import { Alone } from './Password'

export default function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const { busy, error, run } = useAction()
  const [forgot, setForgot] = useState<'asking' | 'sent'>()
  useTitle(forgot ? 'Forgot password' : 'Sign in')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    run(async () => {
      if (!forgot) return onLogin(await api<User>('/login', 'POST', body))
      await api('/forgot', 'POST', body)
      setForgot('sent')
    })
  }

  if (forgot === 'sent')
    return (
      <Alone title="Look in your email">
        <p role="status" className="mb-4">
          If this address has an account, we sent a link. It works for one hour. No email after a few minutes? Ask your admin to
          set a new password.
        </p>
        <Button onClick={() => setForgot(undefined)}>Back to sign in</Button>
      </Alone>
    )
  return (
    <Alone title={forgot ? 'Forgot your password?' : 'Sign in'}>
      <form onSubmit={submit}>
        <Problem>{error}</Problem>
        <Field label="Email">
          <input name="email" type="email" autoComplete="username" required />
        </Field>
        {!forgot && (
          <Field label="Password">
            <input name="password" type="password" autoComplete="current-password" required />
          </Field>
        )}
        <Button variant="primary" className="mb-4 w-full" disabled={busy}>{forgot ? 'Send me a link' : 'Sign in'}</Button>
        <Button type="button" variant="link" onClick={() => setForgot(forgot ? undefined : 'asking')}>
          {forgot ? 'Back to sign in' : 'Forgot your password?'}
        </Button>
      </form>
    </Alone>
  )
}
