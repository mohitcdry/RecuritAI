import { BriefcaseBusiness, ClipboardList, History, LayoutDashboard, LogOut, Users, UsersRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { api, ApiError, type User } from './api'
import { Accounts, Audit } from './pages/Admin'
import CandidatePage from './pages/CandidatePage'
import { AllCandidates, JobPage } from './pages/Candidates'
import Dashboard from './pages/Dashboard'
import InterviewPage from './pages/InterviewPage'
import { JobFormPage, Jobs } from './pages/Jobs'
import Login from './pages/Login'
import { ReportPage, Reports } from './pages/Reports'
import { Initials, Problem } from './ui'

const REPORTS = { to: '/reports', icon: ClipboardList, words: 'Interview reports' }
const MENU = {
  recruiter: [
    { to: '/', icon: LayoutDashboard, words: 'Dashboard' },
    { to: '/jobs', icon: BriefcaseBusiness, words: 'Jobs' },
    { to: '/candidates', icon: UsersRound, words: 'Candidates' },
    REPORTS,
  ],
  hiring_manager: [REPORTS],
  admin: [
    { to: '/accounts', icon: Users, words: 'Accounts' },
    { to: '/audit', icon: History, words: 'Audit log' },
  ],
}
const ROLES = { recruiter: 'Recruiter', admin: 'Admin', hiring_manager: 'Hiring manager' }

export default function App() {
  return (
    <Routes>
      <Route path="/interview/:token" element={<InterviewPage />} />
      <Route path="*" element={<Staff />} />
    </Routes>
  )
}

function Staff() {
  const [user, setUser] = useState<User | null>()
  const [error, setError] = useState<string>()
  const { pathname } = useLocation()

  // Checked again on every page change, so an ended session leads back to the login page.
  useEffect(() => {
    api<User>('/me').then(setUser, (reason: ApiError) =>
      reason.status === 401 ? setUser(null) : setError(reason.message),
    )
  }, [pathname])

  if (user === null) return <Login onLogin={setUser} />
  if (!user) return <main className="content">{error ? <Problem>{error}</Problem> : <p>Loading</p>}</main>

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <Logo />
        <ul>
          {MENU[user.role].map(({ to, icon: Icon, words }) => (
            <li key={to}>
              <NavLink to={to} end={to === '/'}>
                <Icon size={20} aria-hidden />
                {words}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="me">
          <Initials name={user.name} />
          <div>
            {user.name}
            <small>{ROLES[user.role]}</small>
          </div>
          <button className="icon" aria-label="Sign out" onClick={() => api('/logout', 'POST').finally(() => setUser(null))}>
            <LogOut size={20} aria-hidden />
          </button>
        </div>
      </nav>
      <main className="content">
        <Routes>
          {user.role === 'recruiter' && (
            <>
              <Route path="/" element={<Dashboard />} />
              <Route path="/jobs" element={<Jobs />} />
              <Route path="/jobs/new" element={<JobFormPage />} />
              <Route path="/jobs/:id" element={<JobPage />} />
              <Route path="/jobs/:id/edit" element={<JobFormPage />} />
              <Route path="/candidates" element={<AllCandidates />} />
              <Route path="/candidates/:id" element={<CandidatePage />} />
            </>
          )}
          {user.role === 'admin' && (
            <>
              <Route path="/accounts" element={<Accounts me={user} />} />
              <Route path="/audit" element={<Audit />} />
            </>
          )}
          {user.role !== 'admin' && (
            <>
              <Route path="/reports" element={<Reports />} />
              <Route path="/reports/:id" element={<ReportPage user={user} />} />
            </>
          )}
          <Route path="*" element={<Navigate to={MENU[user.role][0].to} replace />} />
        </Routes>
      </main>
    </div>
  )
}

export function Logo() {
  return (
    <div className="logo">
      <span aria-hidden>R</span>RecuritAI
    </div>
  )
}
