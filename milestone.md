# Milestones

Core features done by **14 February 2027**. Testing and write-up to **28 February 2027**.
Write that part of the report at the end of each sprint.

| Sprint | Dates | Builds | Done when | Status |
| --- | --- | --- | --- | --- |
| 0 | 23 to 27 Dec | Setup, database, voice accent test | The app starts with one command | Built. Voice accent test needs your recordings |
| 1 | 28 Dec to 10 Jan | Talent pool connector, resume parsing, scoring | Agreement with recruiter is measured | Built, waiting for the owner's test |
| 2 | 11 to 17 Jan | Login and roles, HR screens, email invites | A candidate receives a working link | Built, waiting for the owner's test |
| 3 | 18 to 31 Jan | AI voice interview | A full spoken interview works | Built, waiting for the owner's test |
| 4 | 1 to 7 Feb | Report, suggestions, overrides | Every score band goes to the right place | Built, waiting for the owner's test |
| 5 | 8 to 14 Feb | Dashboard, hiring manager view | Job to dashboard works end to end | Built, waiting for the owner's test |
| 6 | 15 to 28 Feb | User testing, fixes, AWS, report, demo practice | Demo runs twice without errors | Started: first UX round done (45 fixes) |

## Checklists

### Sprint 0 (23 to 27 Dec)
- [x] Screen designs: 3 in Stitch, the rest built directly from the style guide
- [x] Project skeleton (API, web, worker, database) starts with `docker compose up`
- [x] First database tables and migrations
- [x] Keys loaded from `.env` (filled in and tested on 26 December)
- [ ] Voice accent test: word error rate for Groq Whisper and faster-whisper (script ready, recordings missing)

### Sprint 1 (28 Dec to 10 Jan)
- [ ] Test resumes collected (20 made-up ones ready, public ones missing)
- [x] Talent pool API and connector, manual upload
- [x] Parsing into structured fields, HR can correct them
- [x] Scoring formula and short explanation
- [ ] Recruiter shortlist compared with the system's top 10 (target 80%) (script ready, shortlist missing)

### Sprint 2 (11 to 17 Jan)
- [x] Login and the three staff roles
- [x] Job and ranked list screens
- [x] Invite email through Brevo with single-use link

### Sprint 3 (18 to 31 Jan)
- [x] Consent page, camera and microphone test page
- [x] Zoom-style call screen with the candidate's live camera (not saved)
- [x] Record, pause detection, speech to text, reply, Kokoro voice
- [x] 5 and 10 minute question plans with follow-ups
- [x] Typing backup

### Sprint 4 (1 to 7 Feb)
- [x] Rubric marking with quotes
- [x] Score bands, review queue, recruiter email
- [x] Override with reason, audit log
- [x] Audio deleted after 30 days

### Sprint 5 (8 to 14 Feb)
- [x] Dashboard tiles, funnel, score bands, fairness table, filters
- [x] Hiring manager view and comments

### Sprint 6 (15 to 28 Feb)
- [ ] User testing and fixes
- [ ] Deploy to AWS, set up Lenovo fallback
- [ ] Record a demo video, rehearse twice
- [ ] Finish the report
