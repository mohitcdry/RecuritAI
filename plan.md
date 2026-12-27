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
| Admin | Accounts, permissions, audit log, company name and contact | Yes |
| Hiring manager | Read reports, resumes and contact details of interviewed people for their own jobs, recommend yes or no, comment | Yes, view only |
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
   +-- internet: Groq, Gemini, NVIDIA, OpenRouter, Brevo, talent pool API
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
| Front end | React + TypeScript, styled with Tailwind CSS |
| Database | PostgreSQL + pgvector |
| Worker queue | Procrastinate (kept in the database) |
| Resume text | pdfplumber, python-docx |
| Matching | bge-small, on our server |
| Speech to text | Groq Whisper, faster-whisper as offline backup |
| AI voice | Kokoro, on our server. In interviews on the NVIDIA card if there is one |
| Email | Brevo, from mohitchaudhary.com.np (DNS on Cloudflare) |
| Packaging | Docker Compose |
| Hosting | AWS for the demo, Lenovo LOQ as fallback, Dell Vostro as spare |

Everything is free. There is no dollar card, so no paid services.

## Which model does which job

| Job | Test data | Real people | Fallback |
| --- | --- | --- | --- |
| Parsing resumes | Gemini | Groq | Test data: the six free models below, then Groq |
| Explaining a score | Gemini | Groq | Same |
| Planning questions | Gemini | Groq | Same |
| Live follow-ups | Groq | Groq | Next planned question |
| Interview report | Groq | Groq | "Try again" button, recruiter reads the transcript |
| Speech to text | Groq Whisper | Groq Whisper | faster-whisper |
| AI voice | Kokoro | Kokoro | Show questions as text |
| Matching | bge-small | bge-small | None |

**Data rule.** Real people's data (including voice) goes only to Groq, with zero data retention switched on, or stays on our server. Gemini, NVIDIA and OpenRouter get only made-up data. NVIDIA's trial terms forbid personal data and let NVIDIA use what is sent to improve its models. In code, every resume carries a test/real flag, every interview counts as real (a real person is talking), and the `providers` module refuses to send real data anywhere else.

**Gemini for made-up data.** Three models in order: 3.5 Flash-Lite (about 5 s), 3.1 Flash-Lite (about 1 s), 3.5 Flash (17 to 31 s). All got 20 out of 20. The API key is on Google's free plan. The owner's Google AI Pro subscription does not change that, so the Pro models are not available.

**Free fallbacks for made-up data**, best first (tested 26 December 2026 on our own three tasks; resume marks are out of 20):

| Order | Service | Model | Resume marks | Usual time |
| --- | --- | --- | --- | --- |
| 1 | NVIDIA | Nemotron 3.5 Super VL 120B | 20 | 10 to 28 s |
| 2 | OpenRouter | Nemotron 3.5 Super VL (free) | 20 | 6 to 38 s |
| 3 | NVIDIA | Laguna XS 2.1 | 20 | 2 to 10 s |
| 4 | NVIDIA | Qwen4 35B | 20 | 29 to 65 s |
| 5 | OpenRouter | Nemotron 3 Nano Omni 30B (free) | 19 | 6 to 17 s |
| 6 | OpenRouter | Flint 1.1 (free) | 19 | 42 to 231 s |

Real people's data uses three Groq models in order: GPT-OSS 120B, GPT-OSS 20B, Qwen3.8 27B.

OpenRouter allows 50 free requests a day. NVIDIA is free for testing only, not for a live product. GLM 5.3 free was dropped because it was busy every time. These limits can change.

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
- The clock runs only while the candidate can answer. 7 seconds of silence end an answer, with a countdown before that. The candidate can correct what speech to text wrote, for 90 seconds after the answer.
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
| 71 to 85 | Report to the recruiter |
| 50 to 70 | Review queue |
| Below 50 | Back to the talent pool, not an automatic rejection |

The recruiter and the hiring manager get an email for every finished interview.
A recruiter can override any suggestion and must write why. It goes in the audit log.

## Dashboard

Inside the React app: open jobs, resumes, invited, interviewed, hiring funnel, score bands, fairness table (four-fifths rule, optional group data, never used for scoring, groups under 5 people are not shown), applicant sources, overrides, drop-off, time to hire, filters by job, department and date.

## Protection

Hashed passwords, a role check on every page, single-use expiring links, voice audio deleted after 30 days (transcript and score stay), consent recorded, delete on request.

## Still to confirm

- Exact submission date in February. If it is mid February, finish features by 7 February and keep the dashboard small.
- AWS course account: can it host a public website until the demo?
- Supervisor's view on the simpler data warehouse (saved database views) and the simple fairness table.
- Ethics approval before recording anyone, and the date on the current ethics form (it is after the interviews).
- What the free OpenRouter providers keep.
- Camera (changed 23 December 2026): what, if anything, to do with facial expressions, and whether any video is ever saved. Settle this with the supervisor and ethics approval first, because the consent text depends on it.

## Links

- Notion hub: https://app.notion.com/p/43ed8f0b533d81a8a0a1e0cd87ceeac5 (the HTML plan wins if they differ)
