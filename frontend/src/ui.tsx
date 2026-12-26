import {
  ArrowRight,
  CircleCheck,
  CircleX,
  Clock,
  Info,
  Mail,
  TriangleAlert,
  Undo2,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Invite } from './api'

type Tone = 'good' | 'check' | 'problem' | 'plain'

export function Chip({ tone = 'plain', icon: Icon = Info, children }: { tone?: Tone; icon?: LucideIcon; children: ReactNode }) {
  return (
    <span className={`chip ${tone}`}>
      <Icon size={16} aria-hidden />
      {children}
    </span>
  )
}

const STAGES: Record<string, [Tone, LucideIcon, string]> = {
  not_invited: ['plain', Clock, 'Not invited yet'],
  invited: ['plain', Mail, 'Invited'],
  started: ['plain', ArrowRight, 'Interview started'],
  interviewed: ['check', TriangleAlert, 'Needs a decision'],
  human_requested: ['check', UserRound, 'Wants a human interview'],
  shortlisted: ['good', CircleCheck, 'Shortlisted'],
  hired: ['good', CircleCheck, 'Hired'],
  rejected: ['plain', CircleX, 'Rejected'],
  talent_pool: ['plain', Undo2, 'Back to talent pool'],
}

export function Stage({ stage }: { stage: string }) {
  const [tone, icon, words] = STAGES[stage]
  return (
    <Chip tone={tone} icon={icon}>
      {words}
    </Chip>
  )
}

export const SUGGESTIONS: Record<string, string> = {
  direct_hire: 'Direct hire recommendation',
  report_to_recruiter: 'Report to recruiter',
  review: 'Review queue',
  talent_pool: 'Back to talent pool',
}

export const DECISIONS: Record<string, string> = {
  hired: 'Hire',
  shortlisted: 'Shortlist',
  rejected: 'Reject',
  talent_pool: 'Back to talent pool',
}

export const SOURCES: Record<string, string> = { upload: 'Uploaded', talent_pool: 'Talent pool' }

export function Problem({ children }: { children?: ReactNode }) {
  return children ? (
    <p role="alert" className="notice problem">
      <CircleX size={20} aria-hidden />
      <span>{children}</span>
    </p>
  ) : null
}

export function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <div className="card-head">
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

export function Bar({ value, max }: { value: number; max: number }) {
  return (
    <span className="bar" aria-hidden>
      <span style={{ width: `${max ? Math.min(100, (100 * value) / max) : 0}%` }} />
    </span>
  )
}

export function Initials({ name }: { name: string }) {
  const letters = name.split(/\s+/).map((word) => word[0])
  return (
    <span className="initials" aria-hidden>
      {(letters[0] + (letters.length > 1 ? letters.at(-1) : '')).toUpperCase()}
    </span>
  )
}

export const day = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/** Runs an action from a button and keeps its error message and busy state. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

export function InviteResult({ invites }: { invites?: Invite[] }) {
  if (!invites) return null
  const unsent = invites.filter((invite) => !invite.emailed)
  return (
    <div role="status" className="notice">
      <Info size={20} aria-hidden />
      <div>
        <p>
          {invites.length === 0 && 'Nobody new is above the invite score.'}
          {invites.length > unsent.length && `${invites.length - unsent.length} invited by email. `}
          {unsent.length > 0 &&
            'These emails were not sent, because email is not set up or the address is made up. Copy the links now, they are shown only once.'}
        </p>
        {unsent.map((invite) => (
          <label key={invite.application_id} className="field">
            {invite.candidate}
            <input readOnly value={invite.link} onFocus={(event) => event.target.select()} />
          </label>
        ))}
      </div>
    </div>
  )
}
