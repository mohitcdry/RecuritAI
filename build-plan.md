# Initial build plan (Sprint 0, 23 to 27 December)

Goal: the whole app skeleton starts with one command, and we know how well speech to text handles your accent.

## This computer

Dell Vostro 15 5510: i7-11390H, 24 GB memory, NVIDIA MX450, 73 GB free on C:. Enough for the whole app. The same Docker setup can later run on the Lenovo.

| Tool | State |
| --- | --- |
| Git 2.54 | Installed |
| GitHub CLI 2.93 | Installed |
| Node 24.16 and npm 12 | Installed |
| Python 3.14.5 | Installed, but not used. The project runs Python 3.12 inside Docker |
| Docker 29.8 and Compose 5.5 | Installed |
| WSL 2 | Installed (used by Docker) |
| VS Code | Installed |
| uv | Not needed, Python and its packages run inside Docker (decided 23 December) |
| cloudflared (temporary public link) | Missing, needed only for the laptop demo |
| AWS CLI | Missing, optional, only if we deploy from the command line |
| PostgreSQL, ffmpeg | Not needed on Windows, they run inside Docker or come with the Python packages |

Nothing needs installing on Windows now.

## Steps in order

| # | Step | Result |
| --- | --- | --- |
| 1 | Start Docker Desktop | Tools ready |
| 2 | You fill in `.env` | Keys available to the app |
| 3 | Make the folders: `backend/`, `frontend/`, `docker-compose.yml` | Empty skeleton |
| 4 | Add PostgreSQL with pgvector (official `pgvector/pgvector` image) | Database runs |
| 5 | FastAPI app with settings and an `/api/health` check | API answers |
| 6 | First tables with Alembic: users, jobs, candidates, resumes | Database structure |
| 7 | Procrastinate worker with one test task | Background work runs |
| 8 | React + TypeScript (Vite) page that shows the health check | Website talks to the API |
| 9 | Voice accent test script | Word error rate for both speech to text options |
| 10 | Tests, README, update `progress.md` | Sprint 0 done |

## Voice accent test

- Read about 20 interview-style sentences and record them.
- Run them through Groq Whisper and faster-whisper and count wrong words.
- Start with **your own voice only**. Get ethics approval before recording anyone else.
- If the results are poor, typing and "please repeat" matter more in Sprint 3.

## What you need to do

1. Fill in `.env` (never paste keys in chat):
   - `POSTGRES_PASSWORD` (**needed now**, the app does not start without it)
   - `GROQ_API_KEY`
   - `BREVO_API_KEY` (needed in Sprint 2)
   - `OPENROUTER_API_KEY` (Sprint 1)
   - `GEMINI_API_KEY` (Sprint 1, free AI Studio key)
2. In the Groq console, turn on zero data retention before any real person uses the app.
3. Ask your supervisor about the submission date, the scope and ethics approval.
4. Check whether your AWS course account can host a public website.
