# RecuritAI

Final year project: AI in Business Intelligence for Staff Recommendation. What it does and why is in [plan.md](plan.md).

## Start it

1. Start Docker Desktop.
2. Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` (long, letters and numbers only).
3. In PowerShell, in the project folder:

```powershell
docker compose up --build
```

The first build takes some minutes, because it downloads the voice, speech and matching models (the image is about 2 GB).

4. In a second window, make three demo accounts and a job. It prints the password:

```powershell
docker compose exec api python -m app.demo
```

5. Open http://localhost:5173.

For real accounts, make the first admin with `docker compose exec api python -m app.create_user "Your Name" you@example.com admin`. The admin adds the others on the Accounts page.

Stop it with Ctrl+C. The database and files are kept. `docker compose down -v` also **deletes all data**.
If you change `POSTGRES_PASSWORD` later, the database still has the old one.

## What each key turns on

After changing `.env`, run `docker compose up -d` again.

| Key | With it | Without it |
| --- | --- | --- |
| `GROQ_API_KEY` | Resume parsing for real people, follow-up questions, reports, fast speech to text | Resumes need a manual look, no follow-ups, no reports, slower offline speech to text |
| `GEMINI_API_KEY`, `NVIDIA_API_KEY`, `OPENROUTER_API_KEY` | Free models for made-up resumes only | Groq does that work |
| `BREVO_API_KEY` | Invites and report emails are sent | The invite link is shown to the recruiter to copy |

Before a real person uses the app, turn on zero data retention in the Groq console.

## Try everything

1. Sign in as `recruiter@demo.local`, open the job and press **Import from the talent pool** (20 made-up people).
2. Upload a PDF or Word resume. Tick "made-up people" only if that is true.
3. Open a candidate, check the score, correct the details, send an invite.
4. Open the invite link in a private window and do the interview. Use headphones, or the microphone may hear the AI.
5. Read the report, decide, and look at the dashboard.
6. Sign in as `hiring_manager@demo.local` (reads and comments on reports) and `admin@demo.local` (accounts and audit log).

## Measure it

```powershell
# Word error rate for your accent. Prints the 20 sentences and where to save the recordings
docker compose exec api python -m app.voice_test

# A recruiter's own top 10 compared with the system's
docker compose exec api python -m app.agreement JOB_NUMBER data/top10.txt
```

## Work on it

| Folder | What |
| --- | --- |
| `backend/app` | One file for each module in [plan.md](plan.md). `providers.py` is the only file that talks to AI models |
| `backend/migrations` | Database changes |
| `frontend/src/pages` | The screens. `recorder.ts` notices when the candidate pauses |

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
```
