import { useCallback, useEffect, useState } from 'react'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const isForm = body instanceof FormData
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'The server cannot be reached. Check your connection.')
  }
  const text = await response.text()
  let data
  try {
    data = text ? JSON.parse(text) : undefined
  } catch {
    data = undefined
  }
  if (!response.ok) {
    const detail = data?.detail
    const message = Array.isArray(detail)
      ? detail.map((item) => `${item.loc.at(-1)}: ${item.msg}`).join('. ')
      : (detail ?? 'Something went wrong. Please try again.')
    throw new ApiError(response.status, message)
  }
  return data as T
}

/** Loads a path, and again every few seconds while `pollWhile` says something is still being worked on. */
export function useLoad<T>(path: string, pollWhile?: (data: T) => boolean) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path })
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!path) return // nothing to load yet
    let current = true
    api<T>(path).then(
      (data) => current && setState({ path, data }),
      (error) => current && setState((old) => ({ ...(old.path === path ? old : { path }), error: error.message })),
    )
    return () => {
      current = false
    }
  }, [path, version])

  const fresh = state.path === path ? state : { path }
  const working = fresh.data !== undefined && pollWhile?.(fresh.data)
  useEffect(() => {
    if (!working) return
    const timer = setTimeout(reload, 3000)
    return () => clearTimeout(timer)
  })
  return { data: fresh.data, error: fresh.error, reload }
}

export type User = { id: number; name: string; email: string; role: 'recruiter' | 'admin' | 'hiring_manager'; active: boolean; must_change_password: boolean }

export type Company = { name: string; contact_email: string | null; reply_days: number }

export type Job = {
  id: number
  title: string
  department: string
  description: string
  essential_skills: string[]
  preferred_skills: string[]
  min_years: number
  invite_score: number
  core_questions: string[]
  interview_minutes: 5 | 10
  hiring_manager_id: number | null
  is_open: boolean
  resumes: number
  hiring_manager?: string | null
}

export type Row = {
  id: number
  job_id: number
  job_title: string
  invite_score: number
  candidate: string
  source: string
  score: number | null
  essential: [number, number] | null
  years: number | null
  resume_status: 'waiting' | 'done' | 'needs_look'
  stage: string
  duplicate: boolean
  ready: boolean
  invited: boolean
  email_failed: boolean
  interviewed: boolean
  human_at: string | null
  told: boolean
}

export type Parsed = {
  skills: string[]
  experience: { title: string; company: string; start: string | null; end: string | null; summary: string }[]
  education: { degree: string; institution: string; year: string }[]
  certificates: string[]
  languages: string[]
}

export type Answer = {
  number: number
  question: string
  follow_up: string | null
  answer: string
  follow_up_answer?: string
  corrected?: boolean
  marks?: Record<string, Mark> | null
}

export type Comment = { id: number; text: string; recommend: 'yes' | 'no' | null; by: string; at: string; edited: boolean; mine: boolean }

export type Mark = { mark: number; quote: string | null }

export type Detail = {
  id: number
  candidate: { id: number; name: string; email?: string | null; phone?: string | null }
  job: { id: number; title: string; invite_score: number; interview_minutes: number }
  stage: string
  email_failed: boolean
  source: string
  created_at: string
  score: number | null
  score_parts: {
    marks: Record<string, number>
    weights: Record<string, number>
    years: number
    essential_found: string[]
    essential_missing: string[]
    preferred_found: string[]
    preferred_missing: string[]
  } | null
  explanation: string | null
  resume: { status: Row['resume_status']; parsed: Parsed | null; is_real: boolean }
  interview: {
    expires_at: string
    completed_at: string | null
    ended_early: boolean
    report_status: 'none' | 'writing' | 'done' | 'failed'
    score: number | null
    suggestion: string | null
    follows: string[]
    answered: number
    planned: number
    not_asked: string[]
    human: { at: string | null; done_at: string | null; notes: string } | null
    summary: string | null
    answers: Answer[]
  } | null
  decisions: { decision: string; overrides: boolean; reason: string; by: string; at: string; told_at: string | null }[]
  comments: Comment[]
  same_person: number[]
}

export type Invite = { application_id: number; candidate: string; link: string; emailed: boolean }
