import {
  BriefcaseBusiness, Building2, ClipboardList, History, KeyRound, LayoutDashboard, LogOut, Menu, Users, UsersRound, X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { api, ApiError, type User } from './api'
import { Accounts, Audit, CompanyPage } from './pages/Admin'
import CandidatePage from './pages/CandidatePage'
import { AllCandidates, JobPage } from './pages/Candidates'
import Dashboard from './pages/Dashboard'
import InterviewPage from './pages/InterviewPage'
import { JobFormPage, Jobs } from './pages/Jobs'
import Login from './pages/Login'
import { ChangePassword, ResetPassword } from './pages/Password'
import { ReportPage, Reports } from './pages/Reports'
import { Button, button, Initials, Problem } from './ui'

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
    { to: '/company', icon: Building2, words: 'Company' },
  ],
}
const ROLES = { recruiter: 'Recruiter', admin: 'Admin', hiring_manager: 'Hiring manager' }

export default function App() {
  return (
    <Routes>
      <Route path="/interview/:token" element={<InterviewPage />} />
      <Route path="/reset/:token" element={<ResetPassword />} />
      <Route path="*" element={<Staff />} />
    </Routes>
  )
}

/** A new page starts at the top. Back returns to the place in the list where the person was. */
function useKeepPlace() {
  const { key, pathname } = useLocation()
  const last = useRef('')
  useEffect(() => {
    const save = () => sessionStorage.setItem(`place ${key}`, String(scrollY))
    let timer: number | undefined
    if (last.current !== pathname) {
      const place = Number(sessionStorage.getItem(`place ${key}`))
      let tries = 40 // the list has to load before the page is long enough
      timer = setInterval(() => {
        scrollTo(0, place)
        if (Math.abs(scrollY - place) < 2 || !--tries) clearInterval(timer)
      }, 50)
    }
    last.current = pathname
    addEventListener('scrollend', save)
    return () => {
      clearInterval(timer)
      removeEventListener('scrollend', save)
    }
  }, [key, pathname])
}

function Staff() {
  const [user, setUser] = useState<User | null>()
  const [error, setError] = useState<string>()
  const [menu, setMenu] = useState(false) // only on small screens, where the menu is folded away
  const { pathname } = useLocation()
  useKeepPlace()

  // Checked again on every page change, so an ended session leads back to the login page.
  useEffect(() => {
    api<User>('/me').then(setUser, (reason: ApiError) =>
      reason.status === 401 ? setUser(null) : setError(reason.message),
    )
  }, [pathname])
  useEffect(() => setMenu(false), [pathname])

  if (user === null) return <Login onLogin={setUser} />
  if (!user) return <main className="p-8 max-desk:p-4">{error ? <Problem>{error}</Problem> : <p>Loading</p>}</main>
  if (user.must_change_password) return <ChangePassword first onSaved={setUser} />

  return (
    <div className="grid min-h-screen grid-cols-[240px_minmax(0,1fr)] max-desk:block">
      <nav
        className="sticky top-0 flex h-screen flex-col border-r border-line bg-white px-4 py-6 max-desk:static max-desk:h-auto max-desk:border-r-0 max-desk:border-b max-desk:py-3"
        aria-label="Main"
      >
        <div className="flex items-center justify-between">
          <Logo />
          <Button className="desk:hidden" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            {menu ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />} Menu
          </Button>
        </div>
        <ul className={`mt-6 flex-1 max-desk:my-3 ${menu ? '' : 'max-desk:hidden'}`}>
          {MENU[user.role].map(({ to, icon: Icon, words }) => (
            <li key={to} className="mb-1">
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 no-underline ${isActive ? 'bg-tint font-semibold text-teal' : 'text-soft hover:bg-hover'}`
                }
              >
                <Icon size={20} aria-hidden />
                {words}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className={`flex items-center gap-1 border-t border-line pt-4 ${menu ? '' : 'max-desk:hidden'}`}>
          <Initials name={user.name} />
          <div className="ml-1 min-w-0 flex-1 wrap-anywhere">
            {user.name}
            <small>{ROLES[user.role]}</small>
          </div>
          <NavLink to="/password" className={button('icon')} aria-label="Change my password" title="Change my password">
            <KeyRound size={20} aria-hidden />
          </NavLink>
          <Button variant="icon" aria-label="Sign out" title="Sign out" onClick={() => api('/logout', 'POST').finally(() => setUser(null))}>
            <LogOut size={20} aria-hidden />
          </Button>
        </div>
      </nav>
      <main className="p-8 max-desk:p-4">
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
              <Route path="/company" element={<CompanyPage />} />
            </>
          )}
          {user.role !== 'admin' && (
            <>
              <Route path="/reports" element={<Reports user={user} />} />
              <Route path="/reports/:id" element={<ReportPage user={user} />} />
            </>
          )}
          <Route path="/password" element={<ChangePassword onSaved={setUser} />} />
          <Route path="*" element={<Navigate to={MENU[user.role][0].to} replace />} />
        </Routes>
      </main>
    </div>
  )
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5 text-base font-semibold">
      <span className="grid size-7 place-items-center rounded-lg bg-teal text-sm text-white" aria-hidden>R</span>RecuritAI
    </div>
  )
}
