# Progress

Last updated: 26 December 2026

## Done

- Plan, milestones, build plan, workspace.
- Design style approved (23 December). Pages 2, 6 and 11 are in `design/`. The other pages were built directly from `design/style-guide.md`, without a Stitch design first.
- **All features from Sprints 0 to 5 are built** (23 December). How to start and try them is in `README.md`.
- Tested in a throwaway copy with made-up AI answers: see "What was tested".
- Installed graphify on the laptop (26 December). It makes a searchable map of the code for Claude Code. It is a helper tool, not part of the app. The first map of this project is in `graphify-out/` (open `graph.html`); run `/graphify . --update` after big changes.
- Connected Brevo's email campaigns tools to Claude Code (26 December). This is a helper for the owner, not part of the app. The key stays in `.env` and is read by `.claude/brevo_headers.py`. Never put real candidates in it.

## In progress

- First git commit made (26 December). It is only on the laptop, there is no online copy yet.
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

## Not tested yet

- How good the parsing, follow-ups and reports are.
- A real invite email and a real report email.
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
- Invites are sent when a recruiter presses the button, not by themselves.
- Groq's rate limit page lists 100 requests a day for each model. One 10 minute interview uses up to about 9 for speech to text and 9 for follow-ups and the report.
- Emails to `@example.com` are never sent, because the made-up people use those addresses.
- Gender and age group come only from the talent pool. They show up only as totals in the fairness table.
- `APP_SECRET_KEY` is no longer needed. Logins are kept in the database.

## Waiting on the owner

- Decide what to do with facial expressions and whether any video is ever saved (supervisor and ethics first).
- Check the words on the consent page with the supervisor and ethics.
- Replace the Stitch key, because it was pasted in chat.
- Submission date, supervisor scope check, ethics approval.
- AWS course account check.
