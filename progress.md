# Progress

Last updated: 26 December 2026

## Done

- Plan, milestones, build plan, workspace.
- Design style approved (23 December). Pages 2, 6 and 11 are in `design/`. The other pages were built directly from `design/style-guide.md`, without a Stitch design first.
- **All features from Sprints 0 to 5 are built** (23 December). How to start and try them is in `README.md`.
- Tested in a throwaway copy with made-up AI answers: see "What was tested".
- Installed graphify on the laptop (26 December). It makes a searchable map of the code for Claude Code. It is a helper tool, not part of the app. The first map of this project is in `graphify-out/` (open `graph.html`); run `/graphify . --update` after big changes.
- Connected Brevo's email campaigns tools to Claude Code (26 December). This is a helper for the owner, not part of the app. The key stays in `.env` and is read by `.claude/brevo_headers.py`. Never put real candidates in it.
- The website is now styled with Tailwind CSS (26 December), at the owner's request. The design is the same. Colours and sizes are set once in `frontend/src/index.css`, and shared buttons, cards and labels are in `frontend/src/ui.tsx`. The packages changed, so other copies need `docker compose up -d --build -V` once.
- **All 45 UX problems are fixed** (26 December). What was done for each is in `ux-problems.md`. The biggest changes: resumes open inside the app, the interview clock stops while the AI speaks or thinks, a pause no longer cuts people off, human interviews can be planned, and candidates can be told the decision. Hiring managers see phone number and email (owner's decision). The database got new columns, so other copies need `docker compose up -d` once.
- All dropdowns have a list in the app's own style (26 December). It is a small block in `frontend/src/index.css`, no new package. Browsers that cannot style it yet show their own list.
- Lighter on the laptop (27 December). Making the voice uses 2 processor cores, not 4, and takes 6.7 seconds for three questions (before 6.4). At rest all containers use about 350 MB of memory and 2% of one core (before 8%). Also fixed: with several fast interviews at once the server ran out of database connections and answered with an error after 30 seconds. Seven at once now work.
- Docker's memory on the owner's laptop is limited to 5 GB (27 December, `.wslconfig` in the user folder, works after a restart of Docker). It held 8.5 GB, of which 8.3 GB was only file cache. With every AI model loaded at once the app needs about 3.5 GB. The voice stays on Kokoro (owner's decision): Groq's voice lists 100 requests a day and 200 characters each.
- The interview voice runs on the laptop's MX450 card (27 December), about three times faster: usual questions under 1 second, a very long one 4 seconds (processor: 13 to 16). It is switched on by `docker-compose.override.yml`, which is not in git. The worker stays on the processor, because two voices at once do not fit on 2 GB. Without a card the processor takes over.

## In progress

- The code is public at https://github.com/mohitcdry/RecuritAI (26 December). Only `main` is there. Check for keys and real people's data before every push.
- The app runs on the laptop with real keys (26 December). Demo accounts and the demo job are made.
- Owner tests everything by hand.

## What was tested

- 36 of 36 automatic tests pass. One test follows a person from upload to hired, with a real database, the real voice and the real offline speech to text. The language model answers are made up.
- The site was driven in Chrome with a fake camera and microphone: a spoken answer was heard, the pause was noticed, the next question came, a page refresh kept the interview, and the rest was typed to the end.
- All of this ran without any keys, so the offline and "no AI" paths are the ones that were really used.

## Checked with real keys (26 December, made-up data only)

- Both Groq models and Gemini answer a small test (1 to 2 seconds). Groq speech to text works on a computer voice (0.4 seconds).
- Free models compared on the app's own three tasks. Made-up data now uses three Gemini models, then six fallbacks (three from NVIDIA, three from OpenRouter), and real people's data has a third Groq model. The order and marks are in `plan.md`. GLM 5.3 was dropped because it was always busy.
- Brevo: the domain `mohitchaudhary.com.np` is confirmed (4 DNS records in Cloudflare) and `hr@mohitchaudhary.com.np` is an active sender. Brevo accepted a test email sent with the app's own email code. Replies to it are forwarded to the owner's Gmail by Cloudflare Email Routing.
- 36 of 36 automatic tests pass again, and all three demo accounts can sign in.

## Checked after the switch to Tailwind (26 December)

- 25 page states, with made-up data, were compared with the old look at four screen sizes in Chrome. Nothing is missing. Tick boxes sit up to 5 pixels higher, some forms are 2 to 3 pixels shorter, and the empty part of the interview progress bar is slightly lighter.
- The type check, the production build and a fresh rebuild of the website container work.

## Used as each of the four users (26 December)

- The app was used as recruiter, candidate, hiring manager and admin, in a separate copy with made-up people. 45 UX problems were found and listed in `ux-problems.md`.
- After the fixes the same work was repeated in a new separate copy, at laptop and phone size. A played voice was used for the spoken interview. The voice starts after about 1 second alone, and 1 to 8 seconds with four people at once (before: 22 to 42).
- 44 automatic tests, the type check and the production build pass. A start with an empty database works.

## Not tested yet

- How good the parsing, follow-ups and reports are.
- Real emails from the app: invite, report, human interview date, decision and forgotten password.
- How long the AI takes to reply with Groq (target 3 seconds).
- A real voice and accent, a real camera, Safari and phones.

## Next

1. Follow "Try everything" in `README.md`.
2. Voice accent test with your own voice: `python -m app.voice_test`.
3. Tune the similarity limits in `backend/app/screening.py` against a recruiter's shortlist: `python -m app.agreement`.
4. Sprint 6: user testing, production containers and HTTPS on AWS (browsers allow the microphone only on HTTPS or localhost), report.

## Good to know

- Interviews always count as real data, even with a made-up resume, because a real person is talking. So follow-ups and reports only use Groq. This is stricter than the table in `plan.md`.
- Resumes count as real unless marked as made up when they are uploaded.
- Invites and decision messages are sent when a recruiter presses the button, not by themselves.
- Groq's rate limit page lists 100 requests a day for each model. One 10 minute interview uses up to about 9 for speech to text and 9 for follow-ups and the report.
- Emails to `@example.com` are never sent, because the made-up people use those addresses.
- Gender and age group come only from the talent pool. They show up only as totals in the fairness table.
- `APP_SECRET_KEY` is no longer needed. Logins are kept in the database.

## Waiting on the owner

- On the Company page (sign in as admin): the real company name, contact email and reply time (now 7 days).
- Decide what to do with facial expressions and whether any video is ever saved (supervisor and ethics first).
- Check the words on the consent page with the supervisor and ethics.
- Replace the Stitch key.
- Replace `GITHUB_PAT` with a key that can only change this one repository.
- Submission date, supervisor scope check, ethics approval.
- AWS course account check.
