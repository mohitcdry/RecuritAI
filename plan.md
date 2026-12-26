# RecuritAI: project plan

Final year project: AI in Business Intelligence for Staff Recommendation.
Based on "RecuritAI: the complete plan" (version 2, 22 December 2026). Dates and done criteria are in [milestone.md](milestone.md), current state in [progress.md](progress.md).

## What it does

1. HR adds a job (description, essential and preferred skills, invite score, core questions, interview length).
2. The system gets resumes from our own talent pool API or a manual upload, parses them and scores each out of 100.
3. Candidates above the invite score (default "above 80") get an email with a secret, single-use, expiring link.
4. They do a 5 or 10 minute voice interview in English.
5. The system writes a report and suggests a next step.
6. A person makes the final decision.
7. A dashboard shows how hiring is going.

## Users

| Role | Can do | Login |
| --- | --- | --- |
| Recruiter | Jobs, uploads, ranked list, invites, reports, decisions | Yes |
| Admin | Accounts, permissions, settings | Yes |
| Hiring manager | Read reports for their own jobs and comment | Yes, view only |
| Candidate | Consent, do the interview, or ask for a human one | No, secret link only |

## Architecture

One FastAPI application split into modules, plus a background worker.

```
Browser (React + TypeScript)
   |  HTTPS
API (FastAPI) ---- PostgreSQL + pgvector ---- Worker
   |                                            |
   +---- file storage (resumes, recordings) ----+
   |
   +-- on our server: bge-small (matching), Kokoro (voice)
   +-- internet: Groq, OpenRouter (GLM), Gemini, Brevo, talent pool API
```

| Module | Job |
| --- | --- |
| auth | Login and roles |
| jobs | Job details, skills, score limit, questions, interview length |
| talent | Talent pool connector, resume files and parsing |
| screening | Scoring and ranking |
| outreach | Emails and secret links |
| interview | Consent, voice conversation, transcripts |
| decisions | Reports, suggestions, overrides |
| reporting | Dashboard numbers |
| audit | Who did what and when |
| providers | Swappable plugs for AI models, talent pool and email |

## Stack

| Part | Choice |
| --- | --- |
| Back end | Python + FastAPI |
| Front end | React + TypeScript |
| Database | PostgreSQL + pgvector |
| Worker queue | Procrastinate (kept in the database) |
| Resume text | pdfplumber, python-docx |
| Matching | bge-small, on our server |
| Speech to text | Groq Whisper, faster-whisper as offline backup |
| AI voice | Kokoro, on our server |
| Email | Brevo, from mohitchaudhary.com.np (DNS on Cloudflare) |
| Packaging | Docker Compose |
| Hosting | AWS for the demo, Lenovo LOQ as fallback, Dell Vostro as spare |

Everything is free. There is no dollar card, so no paid services.

## Which model does which job

| Job | Test data | Real people | Fallback |
| --- | --- | --- | --- |
| Parsing resumes | Gemini Flash-Lite | Groq | GLM 5.3 free (test only), then Groq |
| Explaining a score | GLM 5.3 free | Groq | Groq |
| Planning questions | GLM 5.3 free | Groq | Groq |
| Live follow-ups | Groq | Groq | Next planned question |
| Interview report | Groq | Groq | "Try again" button, recruiter reads the transcript |
| Speech to text | Groq Whisper | Groq Whisper | faster-whisper |
| AI voice | Kokoro | Kokoro | Show questions as text |
| Matching | bge-small | bge-small | None |

**Data rule.** Real people's data (including voice) goes only to Groq, with zero data retention switched on, or stays on our server. GLM free and Gemini free get only made-up or name-removed data. In code, every resume carries a test/real flag, every interview counts as real (a real person is talking), and the `providers` module refuses to send real data anywhere else.

GLM 5.3 free allows about 50 requests a day and is slow, so it only does background work. These limits can change.

## Scoring

The formula sets the score. A language model never changes it, it only explains it.

| Part | Marks |
| --- | --- |
| Essential skills | 45 |
| Meaning similarity (bge-small) | 25 |
| Experience | 15 |
| Education and certificates | 10 |
| Preferred skills | 5 |

- Name and contacts are removed before text leaves the server.
- Name, gender, age, photo and college names are hidden from scoring.
- A scanned resume with no text is marked "needs a manual look".
- The weights are starting values to tune. Target: 80% agreement with a recruiter's own top 10.

## Interview

- Like a Zoom call: the candidate sees their own live camera next to the AI interviewer. They talk, pause, and the AI replies (target 3 seconds). Typing is the backup.
- The camera can be turned off. For now the video is only shown live on the candidate's own screen. It is not saved, sent anywhere or analysed.
- 10 minutes: welcome, 3 core questions, 2 resume questions, closing, at most 1 follow-up per answer.
- 5 minutes: welcome, 2 core and 1 resume question, closing.
- Consent first, with the option to ask for a human interview.
- Facial expressions: **not decided yet** (see "Still to confirm"). Until then, no face or emotion analysis.
- The candidate's words are treated as answers, never as instructions.
- Capacity is roughly 4 ten-minute real interviews a day on Groq's free limit (estimate).

## Report and suggestion

Each answer is marked against a rubric and every mark quotes the candidate's words.

| Interview score | Suggestion |
| --- | --- |
| 86 to 100 | Direct hire recommendation, a recruiter must confirm |
| 71 to 85 | Email the report to the recruiter |
| 50 to 70 | Review queue |
| Below 50 | Back to the talent pool, not an automatic rejection |

A recruiter can override any suggestion and must write why. It goes in the audit log.

## Dashboard

Inside the React app: open jobs, resumes, invited, interviewed, hiring funnel, score bands, fairness table (four-fifths rule, optional group data, never used for scoring), applicant sources, overrides, drop-off, time to hire, filters by job, department and date.

## Protection

Hashed passwords, a role check on every page, single-use expiring links, voice audio deleted after 30 days (transcript and score stay), consent recorded, delete on request.

## Still to confirm

- Exact submission date in February. If it is mid February, finish features by 7 February and keep the dashboard small.
- AWS course account: can it host a public website until the demo?
- Supervisor's view on the simpler data warehouse (saved database views) and the simple fairness table.
- Ethics approval before recording anyone, and the date on the current ethics form (it is after the interviews).
- What the free GLM 5.3 provider keeps.
- Camera (changed 23 December 2026): what, if anything, to do with facial expressions, and whether any video is ever saved. Settle this with the supervisor and ethics approval first, because the consent text depends on it.

## Links

- Notion hub: https://app.notion.com/p/43ed8f0b533d81a8a0a1e0cd87ceeac5 (the HTML plan wins if they differ)
