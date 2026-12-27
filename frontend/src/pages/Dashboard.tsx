import { CircleCheck, Info, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useLoad, type Job, type Row } from '../api'
import { Actions, Bar, Bars, Card, CARD, Chip, Note, PageHead, Problem, SOURCES, SUGGESTIONS, useTitle } from '../ui'
import { FILTERS } from './Candidates'

// A very small group has no numbers, because they would say something about one person.
type Group = { group: string | null; resumes: number | null; invited: number; rate: number; ratio: number | null; ok: boolean | null }
type Numbers = Record<
  | 'open_jobs' | 'resumes' | 'above_invite_score' | 'invited' | 'started' | 'interviewed' | 'human_requested'
  | 'shortlisted' | 'hired' | 'decided' | 'overridden' | 'dropped_off'
  | 'direct_hire' | 'report_to_recruiter' | 'review' | 'talent_pool',
  number
> & {
  days_to_hire: number | null
  sources: { source: string; resumes: number; invited: number; hired: number }[]
  gender: Group[]
  age: Group[]
}

const GROUPS: Record<string, string> = {
  woman: 'Women',
  man: 'Men',
  other: 'Other',
  under_30: 'Under 30',
  '30_to_44': '30 to 44',
  '45_and_over': '45 and over',
}
const BANDS = [
  ['direct_hire', '86 to 100'],
  ['report_to_recruiter', '71 to 85'],
  ['review', '50 to 70'],
  ['talent_pool', 'Below 50'],
] as const
const percent = (part: number, whole: number) => (whole ? `${Math.round((100 * part) / whole)}%` : '0%')

export default function Dashboard() {
  const [filters, setFilters] = useState({ job_id: '', department: '', days: '90' })
  const jobs = useLoad<Job[]>('/jobs').data ?? []
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value))
  const { data, error } = useLoad<Numbers>(`/dashboard?${query}`)
  const departments = [...new Set(jobs.map((job) => job.department).filter(Boolean))].sort()
  useTitle('Dashboard')
  const change = (name: string) => (event: { target: { value: string } }) =>
    setFilters({ ...filters, [name]: event.target.value })

  return (
    <>
      <PageHead>
        <h1>Dashboard</h1>
        <Actions>
          <select aria-label="Job" value={filters.job_id} onChange={change('job_id')}>
            <option value="">All jobs</option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title}
              </option>
            ))}
          </select>
          <select aria-label="Department" value={filters.department} onChange={change('department')}>
            <option value="">All departments</option>
            {departments.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <select aria-label="Resumes received in" value={filters.days} onChange={change('days')}>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="365">Last 12 months</option>
            <option value="">All time</option>
          </select>
        </Actions>
      </PageHead>
      <Problem>{error}</Problem>
      <Attention />
      {data && <Charts data={data} job={filters.job_id} />}
    </>
  )
}

/** What waits for the recruiter now, in all jobs. */
function Attention() {
  const { data } = useLoad<Row[]>('/applications')
  if (!data) return null
  const waiting = ['needs_decision', 'human_requested', 'needs_look', 'not_emailed', 'not_told', 'duplicate']
    .map((key) => ({ key, words: FILTERS[key][0], count: data.filter(FILTERS[key][1]).length }))
    .filter(({ count }) => count > 0)
  return (
    <Card title="Needs your attention">
      {!waiting.length && <p>Nothing is waiting for you.</p>}
      <ul className="flex flex-wrap gap-3">
        {waiting.map(({ key, words, count }) => (
          <li key={key}>
            <Link
              to={`/candidates?show=${key}`}
              className="flex items-center gap-2 rounded-lg border border-line bg-check-tint px-4 py-2 text-check no-underline hover:border-check"
            >
              <TriangleAlert size={18} aria-hidden /> <strong className="text-lg">{count}</strong> {words}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Charts({ data, job }: { data: Numbers; job: string }) {
  const people = (show: string) => `/candidates?${new URLSearchParams({ ...(job && { job }), ...(show && { show }) })}`
  const funnel = [
    ['Resumes', data.resumes],
    ['Above the invite score', data.above_invite_score],
    ['Invited', data.invited],
    ['Interviewed', data.interviewed],
    ['Shortlisted', data.shortlisted],
    ['Hired', data.hired],
  ] as const
  const widest = Math.max(...BANDS.map(([name]) => data[name]))
  const tiles = [
    ['Open jobs', data.open_jobs, '/jobs'],
    ['Resumes', data.resumes, people('')],
    ['Invited', data.invited, people('was_invited')],
    ['Interviewed', data.interviewed, people('was_interviewed')],
    ['Hired', data.hired, people('hired')],
    ['Avg. time to hire', data.days_to_hire === null ? 'None yet' : `${data.days_to_hire} days`, ''],
  ] as const
  return (
    <>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-x-4">
        {tiles.map(([name, value, to]) => (
          <div key={name} className={`${CARD} relative mb-6 p-4 ${to && 'hover:border-teal'}`}>
            {/* The link covers the whole tile */}
            <dt className="text-soft">{to ? <Link to={to} className="after:absolute after:inset-0">{name}</Link> : name}</dt>
            <dd className="text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(400px,1fr))] gap-x-6 max-desk:grid-cols-[1fr]">
        <Card title="Hiring funnel">
          <p className="text-soft">Share of all resumes</p>
          <Bars>
            <tbody>
              {funnel.map(([name, value]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td className="w-[45%]">
                    <Bar value={value} max={data.resumes} />
                  </td>
                  <td className="number">{value}</td>
                  <td className="number text-soft">{percent(value, data.resumes)}</td>
                </tr>
              ))}
            </tbody>
          </Bars>
        </Card>
        <Card title="Interview score bands">
          <p className="text-soft">{BANDS.reduce((sum, [name]) => sum + data[name], 0)} interview reports</p>
          <Bars>
            <tbody>
              {BANDS.map(([name, range]) => (
                <tr key={name}>
                  <th scope="row">{range}</th>
                  <td className="text-soft">{SUGGESTIONS[name]}</td>
                  <td className="w-[45%]">
                    <Bar value={data[name]} max={widest} />
                  </td>
                  <td className="number">{data[name]}</td>
                </tr>
              ))}
            </tbody>
          </Bars>
          <Note>These are suggestions. A recruiter makes every final decision.</Note>
        </Card>
        <Card title="Where people come from">
          <table>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col" className="number">Resumes</th>
                <th scope="col" className="number">Invited</th>
                <th scope="col" className="number">Hired</th>
              </tr>
            </thead>
            <tbody>
              {data.sources.map((row) => (
                <tr key={row.source}>
                  <th scope="row">{SOURCES[row.source]}</th>
                  <td className="number">{row.resumes}</td>
                  <td className="number">{row.invited}</td>
                  <td className="number">{row.hired}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Drop-off and overrides">
          <table>
            <tbody>
              <tr>
                <th scope="row">Invited but did not finish in time</th>
                <td className="number">{data.dropped_off} of {data.invited}</td>
              </tr>
              <tr>
                <th scope="row">Asked for a human interview</th>
                <td className="number">{data.human_requested} of {data.invited}</td>
              </tr>
              <tr>
                <th scope="row">Decisions different from the suggestion</th>
                <td className="number">{data.overridden} of {data.decided}</td>
              </tr>
            </tbody>
          </table>
        </Card>
      </div>
      <Card title="Fairness check">
        <p className="text-soft">Compares invite rates between groups. A ratio below 0.80 needs a closer look (four-fifths rule).</p>
        <table className="cards">
          <thead>
            <tr>
              <th scope="col">Group</th>
              <th scope="col" className="number">Resumes</th>
              <th scope="col" className="number">Invited</th>
              <th scope="col" className="number">Invite rate</th>
              <th scope="col" className="number">Ratio to highest group</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <Groups title="Gender" rows={data.gender} />
          <Groups title="Age" rows={data.age} />
        </table>
        <Note>
          <Info size={16} className="inline align-[-3px]" aria-hidden /> Candidates choose whether to share this information. It is never used for scoring.
          Groups with fewer than 5 people are left out, because one person would change the result.
        </Note>
      </Card>
    </>
  )
}

function Groups({ title, rows }: { title: string; rows: Group[] }) {
  return (
    <tbody>
      <tr>
        <th className="bg-hover text-note font-semibold" scope="rowgroup" colSpan={6}>{title}</th>
      </tr>
      {rows.map((row) => (
        <tr key={row.group}>
          <th scope="row">{row.group ? GROUPS[row.group] : 'Not stated'}</th>
          {row.resumes === null ? (
            <td colSpan={5} className="text-soft">Fewer than 5 people, not shown</td>
          ) : (
            <>
              <td className="number" data-label="Resumes">{row.resumes}</td>
              <td className="number" data-label="Invited">{row.invited}</td>
              <td className="number" data-label="Invite rate">{(100 * row.rate).toFixed(1)}%</td>
              <td className="number" data-label="Ratio to highest group">{row.ratio === null ? '–' : row.ratio.toFixed(2)}</td>
              <td data-label="Result">
                {row.ok === null && 'Not compared'}
                {row.ok === true && <Chip tone="good" icon={CircleCheck}>OK</Chip>}
                {row.ok === false && <Chip tone="check" icon={TriangleAlert}>Needs a look</Chip>}
              </td>
            </>
          )}
        </tr>
      ))}
    </tbody>
  )
}
