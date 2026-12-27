import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CircleCheck,
  CircleX,
  Clock,
  Info,
  Mail,
  TriangleAlert,
  Undo2,
  UserCheck,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { useBlocker, useSearchParams } from 'react-router'
import type { Invite } from './api'

/** The words in the browser tab, so several open candidates can be told apart. */
export function useTitle(words?: string) {
  useEffect(() => {
    document.title = words ? `${words} - RecuritAI` : 'RecuritAI'
  }, [words])
}

/** Asks before leaving a page while `active`. Call the function it returns after saving, to leave without a question. */
export function useLeaveWarning(active: boolean, question: string) {
  const asks = useRef(active)
  useEffect(() => {
    asks.current = active
  }, [active])
  const blocker = useBlocker(
    useCallback(({ currentLocation, nextLocation }) => asks.current && currentLocation.pathname !== nextLocation.pathname, []),
  )
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (confirm(question)) blocker.proceed()
    else blocker.reset()
  }, [blocker, question])
  useEffect(() => {
    if (!active) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    addEventListener('beforeunload', ask)
    return () => removeEventListener('beforeunload', ask)
  }, [active])
  return useCallback(() => void (asks.current = false), [])
}

/** A value kept in the address, so Back and a page refresh keep the search, filter and order. */
export function useParam(name: string): [string, (value: string) => void] {
  const [params, setParams] = useSearchParams()
  const change = (value: string) =>
    setParams(
      (old) => {
        if (value) old.set(name, value)
        else old.delete(name)
        return old
      },
      { replace: true },
    )
  return [params.get(name) ?? '', change]
}

type Variant = 'plain' | 'primary' | 'danger' | 'link' | 'icon'
const BUTTONS: Record<Variant, string> = {
  plain: 'min-h-10 border border-line bg-white px-4 text-inherit hover:bg-hover',
  primary: 'min-h-10 border border-teal bg-teal px-4 text-white hover:bg-teal-dark disabled:hover:bg-teal',
  danger: 'min-h-10 border border-problem bg-white px-4 text-problem hover:bg-hover',
  link: 'min-h-6 text-teal',
  icon: 'min-h-10 w-10 text-soft',
}

/** The classes of a button, for links that look like one. */
export const button = (variant: Variant = 'plain') =>
  `inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg font-medium no-underline disabled:cursor-default disabled:opacity-55 ${BUTTONS[variant]}`

export function Button({ variant, className = '', ...rest }: ComponentProps<'button'> & { variant?: Variant }) {
  return <button className={`${button(variant)} ${className}`} {...rest} />
}

/** A label above an input, select or textarea. */
export function Field({ label, className = 'mb-4', children }: { label: ReactNode; className?: string; children: ReactNode }) {
  return (
    <label className={`block font-medium *:mt-1 *:not-[select]:block *:w-full *:font-normal ${className}`}>
      {label}
      {children}
    </label>
  )
}

/** A checkbox or radio button with its words. */
export function Tick({ className = 'mt-2 mb-4', children, ...input }: ComponentProps<'input'>) {
  return (
    <label className={`flex items-center gap-2 ${className}`}>
      <input className="size-4.5 flex-none accent-teal" {...input} /> {children}
    </label>
  )
}

type Tone = 'good' | 'check' | 'problem' | 'plain'
const CHIPS = {
  plain: 'bg-chip text-soft',
  good: 'bg-good-tint text-good',
  check: 'bg-check-tint text-check',
  problem: 'bg-problem-tint text-problem',
  found: 'bg-tint text-inherit',
  missing: 'border border-dashed border-edge text-soft',
}

export const chip = (tone: keyof typeof CHIPS = 'plain') =>
  `inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-note [td_&]:my-0.5 [td_&]:mr-1 ${CHIPS[tone]}`

export function Chip({ tone = 'plain', icon: Icon = Info, children }: { tone?: Tone; icon?: LucideIcon; children: ReactNode }) {
  return (
    <span className={chip(tone)}>
      <Icon size={16} className="flex-none" aria-hidden />
      {children}
    </span>
  )
}

const NOTICES = { plain: 'bg-white', check: 'bg-check-tint text-check', problem: 'bg-problem-tint text-problem' }

export const notice = (tone: keyof typeof NOTICES = 'plain') =>
  `mb-4 flex gap-2 rounded-lg border border-line px-4 py-3 *:[svg]:flex-none ${NOTICES[tone]}`

const STAGES: Record<string, [Tone, LucideIcon, string]> = {
  not_invited: ['plain', Clock, 'Not invited yet'],
  invited: ['plain', Mail, 'Invited'],
  not_emailed: ['problem', TriangleAlert, 'Invite email not sent'],
  started: ['plain', ArrowRight, 'Interview started'],
  interviewed: ['check', TriangleAlert, 'Needs a decision'],
  human_requested: ['check', UserRound, 'Wants a human interview'],
  human_done: ['check', UserCheck, 'Human interview done'],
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
    <p role="alert" className={notice('problem')}>
      <CircleX size={20} aria-hidden />
      <span>{children}</span>
    </p>
  ) : null
}

export const CARD = 'overflow-x-auto rounded-lg border border-line bg-white [&_p+p]:mt-2'

export function Card({ title, aside, children }: { title?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${CARD} mb-6 px-6 py-5`}>
      {title && (
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2>{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

export type Column<Row> = {
  head: string
  /** `rows` is the whole list in the order on the screen. */
  cell: (row: Row, rows: Row[]) => ReactNode
  /** What to sort by. Without it the heading cannot be clicked. */
  sort?: (row: Row) => string | number | null
  number?: boolean
}

/** A table that can be sorted by its headings and turns into cards on a phone. The first column names the row. */
export function DataTable<Row extends { id: number }>({ rows, columns }: { rows: Row[]; columns: Column<Row>[] }) {
  const [order, setOrder] = useParam('sort')
  const down = order.startsWith('-')
  const by = columns.find((column) => column.sort && column.head === order.replace('-', ''))
  const sorted = by
    ? [...rows].sort((a, b) => {
        const [x, y] = [by.sort!(a), by.sort!(b)]
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1 // empty ones always come last
        const difference = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
        return down ? -difference : difference
      })
    : rows
  const click = ({ head, number }: Column<Row>) => {
    if (by?.head === head) setOrder(down ? head : `-${head}`)
    else setOrder(number ? `-${head}` : head) // the highest number first, names from A
  }
  return (
    <>
      <Field label="Sort by" className="mb-2 sm:hidden">
        <select value={order} onChange={(event) => setOrder(event.target.value)}>
          <option value="">Usual order</option>
          {columns.filter((column) => column.sort).map(({ head, number }) => (
            <option key={head} value={number ? `-${head}` : head}>{head}</option>
          ))}
        </select>
      </Field>
      <table className="cards">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.head}
                scope="col"
                className={column.number ? 'number' : ''}
                aria-sort={by === column ? (down ? 'descending' : 'ascending') : undefined}
              >
                {column.sort ? (
                  <button type="button" className="inline-flex cursor-pointer items-center gap-1 hover:text-teal" onClick={() => click(column)}>
                    {column.head}
                    {by === column && (down ? <ArrowDown size={14} aria-hidden /> : <ArrowUp size={14} aria-hidden />)}
                  </button>
                ) : (
                  column.head
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.id}>
              {columns.map(({ head, cell, number }, index) =>
                index ? (
                  <td key={head} data-label={head} className={number ? 'number' : ''}>{cell(row, sorted)}</td>
                ) : (
                  <th key={head} scope="row">{cell(row, sorted)}</th>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

/** A window over the page. Escape closes it. */
export function Dialog({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const open = useCallback((dialog: HTMLDialogElement | null) => { if (dialog && !dialog.open) dialog.showModal() }, [])
  return (
    <dialog
      ref={open}
      onClose={onClose}
      aria-label={title}
      className={
        wide
          ? 'ml-auto h-dvh max-h-none w-full max-w-240 bg-page text-ink open:flex open:flex-col'
          : 'm-auto w-[min(28rem,calc(100%-2rem))] rounded-lg border border-line bg-white px-6 py-5 text-ink'
      }
    >
      {children}
    </dialog>
  )
}

/** What a resume matched and missed, or just the `list` of a job. */
export function Skills({ name, list, found = [], missing = [] }: { name: string; list?: string[]; found?: string[]; missing?: string[] }) {
  if (!list?.length && !found.length && !missing.length) return null
  return (
    <>
      <p className="text-soft">{list ? name : `${name}, ${found.length} of ${found.length + missing.length} matched`}</p>
      <ul className="mt-2 mb-4 flex flex-wrap gap-2">
        {list?.map((skill) => <li key={skill} className={chip()}>{skill}</li>)}
        {found.map((skill) => <li key={skill} className={chip('found')}><Check size={16} className="flex-none" aria-hidden />{skill}</li>)}
        {missing.map((skill) => <li key={skill} className={chip('missing')}><X size={16} className="flex-none" aria-hidden />{skill}, missing</li>)}
      </ul>
    </>
  )
}

export function PageHead({ children }: { children: ReactNode }) {
  return <header className="mb-6 flex flex-wrap items-start justify-between gap-4">{children}</header>
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-4 text-note text-soft">{children}</p>
}

export const BACK = 'mb-4 inline-flex items-center gap-2 font-medium no-underline'
export const SCORE = 'mb-3 flex flex-wrap items-center gap-3 text-2xl font-semibold'
export const LOG = '*:mb-3 *:border-b *:border-line *:pb-3'

/** A table without lines, for rows with a bar. */
export function Bars({ children }: { children: ReactNode }) {
  return (
    <table className="[&_:is(th,td)]:border-0 [&_:is(th,td)]:py-2 [&_:is(th,td)]:pr-2 [&_:is(th,td)]:pl-0 [&_:is(th,td)]:font-normal [&_th]:whitespace-nowrap">
      {children}
    </table>
  )
}

export function Bar({ value, max }: { value: number; max: number }) {
  return (
    <span className="block h-2 overflow-hidden rounded bg-track" aria-hidden>
      <span className="block h-full rounded bg-teal" style={{ width: `${max ? Math.min(100, (100 * value) / max) : 0}%` }} />
    </span>
  )
}

export function Initials({ name, large }: { name: string; large?: boolean }) {
  const letters = name.split(/\s+/).map((word) => word[0])
  return (
    <span
      className={`grid flex-none place-items-center rounded-full bg-tint font-semibold text-teal ${large ? 'size-12' : 'size-9'}`}
      aria-hidden
    >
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
  return { busy, error, run, clear: () => setError(undefined) }
}

export function CopyButton({ text, onCopied, children = 'Copy' }: { text: string; onCopied?: () => void; children?: ReactNode }) {
  const [state, setState] = useState<'done' | 'failed'>()
  return (
    <Button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => { setState('done'); onCopied?.() },
          () => setState('failed'),
        )
      }
    >
      <span role="status">{state === 'done' ? 'Copied' : state === 'failed' ? 'Select and copy by hand' : children}</span>
    </Button>
  )
}

/** Keeps new invites on the page. Links that could not be emailed are shown only here, so leaving asks first. */
export function useInvites() {
  const [invites, setInvites] = useState<Invite[]>()
  const [copied, setCopied] = useState<string[]>([])
  const unsent = invites?.filter((invite) => !invite.emailed) ?? []
  const sent = (invites?.length ?? 0) - unsent.length
  const uncopied = unsent.some((invite) => !copied.includes(invite.link))
  // A new invite for the same person replaces the old link.
  const add = (more: Invite[]) =>
    setInvites((old = []) => [...old.filter((one) => !more.some((new_) => new_.application_id === one.application_id)), ...more])

  const view = invites && (
    <div className={notice()}>
      <Info size={20} aria-hidden />
      <div className="min-w-0 flex-1">
        <p role="status">
          {invites.length === 0 && 'Nobody new is above the invite score.'}
          {sent > 0 && `${sent} invited by email. `}
          {unsent.length > 0 &&
            'These emails were not sent. Email is not set up, the address is made up, or the email service refused it. Copy the links now, they are shown only once. For a real address you can also press Invite again later.'}
        </p>
        {unsent.length > 1 && (
          <div className="mt-3">
            <CopyButton
              text={unsent.map((invite) => `${invite.candidate}: ${invite.link}`).join('\n')}
              onCopied={() => setCopied(unsent.map((invite) => invite.link))}
            >
              Copy all {unsent.length} links
            </CopyButton>
          </div>
        )}
        {unsent.map((invite) => (
          <div key={invite.application_id} className="mt-3 flex items-end gap-2">
            <Field label={invite.candidate} className="min-w-0 flex-1">
              <input readOnly value={invite.link} onFocus={(event) => event.target.select()} />
            </Field>
            <CopyButton text={invite.link} onCopied={() => setCopied((old) => [...old, invite.link])} />
          </div>
        ))}
      </div>
    </div>
  )
  return { add, view, uncopied }
}

export const COPY_FIRST = 'Some interview links are not copied yet. They cannot be shown again. Leave anyway?'
