import { useState, type FormEvent, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { api, type User } from '../api'
import { Logo } from '../App'
import { Button, button, Card, CARD, Field, notice, PageHead, Problem, useAction, useTitle } from '../ui'

/** The new password twice, checked before it is sent. */
export function NewPassword({ busy, error, before, save, children }: {
  busy: boolean; error?: string; before?: ReactNode; save: (form: FormData) => void; children: ReactNode
}) {
  const [different, setDifferent] = useState(false)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const same = form.get('password') === form.get('again')
    setDifferent(!same)
    if (same) save(form)
  }
  return (
    <form onSubmit={submit}>
      <Problem>{different ? 'The two new passwords are not the same.' : error}</Problem>
      {before}
      <Field label="New password (10 or more characters)">
        <input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={200} required />
      </Field>
      <Field label="The same password again">
        <input name="again" type="password" autoComplete="new-password" required />
      </Field>
      <Button variant="primary" disabled={busy}>{children}</Button>
    </form>
  )
}

export function ChangePassword({ first, onSaved }: { first?: boolean; onSaved: (user: User) => void }) {
  const { busy, error, run } = useAction()
  const [saved, setSaved] = useState(false)
  useTitle('My password')
  const form = saved ? (
    <p role="status">Your password is changed. You are signed out everywhere else.</p>
  ) : (
    <NewPassword
      busy={busy}
      error={error}
      save={(data) =>
        run(async () => {
          onSaved(await api<User>('/me/password', 'POST', { current: data.get('current'), password: data.get('password') }))
          setSaved(true)
        })
      }
      before={
        <Field label="Current password">
          <input name="current" type="password" autoComplete="current-password" required />
        </Field>
      }
    >
      Save password
    </NewPassword>
  )
  if (first)
    return (
      <Alone title="Choose your own password">
        <p className={notice()}>An admin made your current password. Choose one that only you know, then you can start.</p>
        {form}
      </Alone>
    )
  return (
    <div className="max-w-120">
      <PageHead><h1>My password</h1></PageHead>
      <Card>{form}</Card>
    </div>
  )
}

export function ResetPassword() {
  const { token } = useParams()
  const { busy, error, run } = useAction()
  const [saved, setSaved] = useState(false)
  useTitle('New password')
  return (
    <Alone title="Choose a new password">
      {saved ? (
        <>
          <p role="status" className="mb-4">Your password is changed.</p>
          <a className={button('primary')} href="/">Sign in</a>
        </>
      ) : (
        <NewPassword
          busy={busy}
          error={error}
          save={(form) =>
            run(async () => {
              await api('/reset', 'POST', { token, password: form.get('password') })
              setSaved(true)
            })
          }
        >
          Save password
        </NewPassword>
      )}
    </Alone>
  )
}

/** One small card in the middle, for pages before the sign-in. */
export function Alone({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto mt-[12vh] max-w-100 p-4">
      <Logo />
      <section className={`${CARD} my-6 px-6 py-5`}>
        <h1 className="mb-4">{title}</h1>
        {children}
      </section>
    </main>
  )
}
