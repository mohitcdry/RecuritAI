# RecuritAI

RecuritAI helps a hiring team go from a pile of resumes to a fair, explained shortlist. It scores resumes with a fixed formula, holds a short voice interview with each invited candidate, and writes a report that quotes what the candidate said. **The AI only suggests. A person makes every decision.**

It is a final year project on AI in Business Intelligence for staff recommendation. It runs on one laptop with Docker and uses only free services.

![Dashboard with the hiring funnel, score bands and fairness check](docs/dashboard.png)

*All people in the pictures are made up.*

## What it does

| | |
| --- | --- |
| ![Ranked candidates for a job](docs/candidates.png) **Ranks resumes.** Upload PDF or Word files, or import them from a talent pool. Each resume gets a score out of 100 with the reasons. | ![A resume opened next to the list](docs/resume.png) **Shows resumes in the app.** Go through them one after another, without downloading. |
| ![AI interview with the candidate's own words shown](docs/interview.png) **Interviews by voice.** The AI asks, listens and asks follow-up questions. Candidates can type instead, correct what was heard, or ask for a human. | ![Interview report with marks for each question](docs/report.png) **Explains the result.** Every mark in the report has a quote behind it. |

It also sends invites with single-use links, plans human interviews, tells candidates the decision and keeps an audit log.

| User | Can do |
| --- | --- |
| Recruiter | Jobs, resumes, invites, reports, final decisions |
| Hiring manager | Reads reports and resumes for their own jobs, recommends and comments |
| Admin | Accounts, audit log, company details |
| Candidate | Opens a secret link, no account needed |

## Fairness and privacy

- A formula sets the resume score: essential skills 45, similarity to the job 25, years of experience 15, education 10, preferred skills 5. A language model can explain the score but never change it.
- Name, contact details, gender, age, photo and college names are not used for the score.
- The dashboard compares invite rates between groups with the four-fifths rule. Groups with fewer than 5 people are hidden.
- The interview clock runs only while the candidate can answer. A pause to think shows a countdown first.
- Candidates give consent before the interview. Video is never saved, and there is no face or emotion analysis. Voice recordings are deleted after 30 days.
- Resumes of real people and all interviews go only to Groq, or stay on your own server. The other AI services get made-up resumes only.

## How it is built

```text
Browser (React, TypeScript, Tailwind)
   |
API (FastAPI) ------ PostgreSQL + pgvector ------ Worker (Procrastinate)
   |                                                 |
   +-- on the server: Kokoro (voice), bge-small (matching), faster-whisper (backup)
   +-- internet:      Groq (interviews, reports, real resumes), Brevo (email)
                      Gemini, NVIDIA, OpenRouter (made-up resumes only)
```

## Start it

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/).

1. Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` (long, letters and numbers only). The other keys can wait.
2. In the project folder, run:

   ```powershell
   docker compose up --build
   ```

   The first build takes some minutes, because it downloads the voice, speech and matching models. The image is about 2 GB.

3. In a second window, make the demo accounts and a demo job:

   ```powershell
   docker compose exec api python -m app.demo
   ```

   It prints one password for `recruiter@demo.local`, `hiring_manager@demo.local` and `admin@demo.local`.

4. Open http://localhost:5173.

Stop it with Ctrl+C. The data is kept. `docker compose down -v` also **deletes all data**. If you change `POSTGRES_PASSWORD` later, the database still has the old one.

### Keys

All of them have a free plan. After changing `.env`, run `docker compose up -d` again.

| Key | With it | Without it |
| --- | --- | --- |
| `GROQ_API_KEY` | Reads resumes of real people, asks follow-up questions, writes reports, fast speech to text | Resumes need a manual look, no follow-ups, no reports, slower offline speech to text |
| `GEMINI_API_KEY`, `NVIDIA_API_KEY`, `OPENROUTER_API_KEY` | Free models for made-up resumes only | Groq does that work |
| `BREVO_API_KEY`, with your own sender in `MAIL_FROM` | Invites, reports, interview dates, decisions and password links are sent | The recruiter copies the link or text. A forgotten password is set by the admin |

**Before a real person uses it**, turn on zero data retention in the Groq console.

### Faster voice with an NVIDIA card (optional)

The interview voice is about three times faster on a card with 2 GB or more, and the processor has less to do. The image gets about 4 GB bigger.

```powershell
Copy-Item docker-compose.gpu.yml docker-compose.override.yml
docker compose up -d --build
```

If the card is missing or full, the processor makes the voice. To go back, delete `docker-compose.override.yml` and run `docker compose up -d`.

### Less memory on Windows (optional)

The app needs about 0.5 GB at rest and at most about 3.5 GB, but Docker on Windows may keep up to half of the computer's memory as file cache. To limit it, put this in `.wslconfig` in your user folder, then run `wsl --shutdown` and start Docker Desktop again. It counts for everything that runs in WSL.

```ini
[wsl2]
memory=5GB
```

### Try everything

1. Sign in as the recruiter, open the job and press **Import from the talent pool** (20 made-up people).
2. Upload a PDF or Word resume. Tick "made-up people" only if that is true.
3. Open a candidate, read the resume, check the score and send an invite.
4. Open the invite link in a private window and do the interview. Use headphones, or the microphone may hear the AI.
5. Read the report, decide, and look at the dashboard.
6. Sign in as the hiring manager and as the admin.

### Real accounts

Make the first admin with `docker compose exec api python -m app.create_user "Your Name" you@example.com admin`. The admin adds the others on the Accounts page, and they choose their own password at the first sign-in. The admin also sets the company name and contact email that candidates see.

## Work on it

| Folder | What |
| --- | --- |
| `backend/app` | One file for each module. `providers.py` is the only file that talks to AI models |
| `backend/migrations` | Database changes |
| `frontend/src/pages` | The screens |
| `frontend/src/ui.tsx`, `frontend/src/index.css` | Shared buttons, cards and tables, and the colours and sizes |

Code changes show up by themselves, except in the worker: `docker compose restart worker`.

```powershell
# Tests (while the app is running). They use their own database and never call a real service
docker compose exec api python -m pytest
docker compose exec web npx tsc

# After changing backend/app/models.py
docker compose exec api alembic revision --autogenerate -m "what changed"
docker compose exec api alembic upgrade head

# After changing requirements.txt or package.json
docker compose up --build --renew-anon-volumes

# How well speech to text understands your accent
docker compose exec api python -m app.voice_test

# A recruiter's own top 10 compared with the system's
docker compose exec api python -m app.agreement JOB_NUMBER data/top10.txt
```

## Where it stands

All planned features work, and 44 automatic tests pass. It is **not ready for real hiring yet**:

- Docker Compose starts development servers. Production containers and HTTPS are still to come.
- It was tested with made-up people only. Real voices and accents, real phones, Safari and Firefox are not tested yet.
- Groq's free limits allow about four 10 minute interviews a day (estimate).

More detail: [plan](plan.md), [milestones](milestone.md), [progress](progress.md) and [the 45 usability problems found and fixed](ux-problems.md).
