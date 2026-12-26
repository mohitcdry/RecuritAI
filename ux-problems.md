# UX problems found by using the app as each user

Tested on 26 December 2026 in Chrome, in a separate copy of the app with made-up people and email turned off. All 45 were fixed the same day, and the four users' work was repeated in the same way.

Priority: **High** = blocks the work or gives an unfair or wrong result. **Medium** = slows people down every day. **Low** = polish.
"Code" means it was found by reading the code, because email was off in the test.

## Recruiter

| # | Priority | Problem | What happened | What was done |
| --- | --- | --- | --- | --- |
| R1 | High | The resume cannot be read in the app | "Download resume" only saves a file called `resume-12.docx`, with no name in it. Every resume in the test was a Word file, and browsers cannot show those | "View resume" opens a side window in every list and on the candidate page, with Previous, Next and Download. PDF as it is, Word as a readable page without pictures. Files are saved with the person's name |
| R2 | High | The same person can be added and invited twice | One resume uploaded twice gave two "Asha Rana" rows and two invites | Label "Added twice" in the list and a warning with a link on the candidate page. "Invite all" sends one invite only |
| R3 | High | A short interview looks like a full one | A person whose time ran out got 53 out of 100 from 1 of 5 questions. The report does not say so | "Only 2 of 5 answered" is shown in the list and on the report |
| R4 | High | "Wants a human interview" leads nowhere | The main button is "Send a new invite" to the AI again. There is no way to plan or record a human interview, and no alert | Card "Human interview": plan a date (emailed), write notes, mark it done. The recruiter gets an email and sees it on the dashboard |
| R5 | High | Invite links are easily lost | Without email, links are shown once, with no copy button. Leaving the page loses them. A new link is the only way back | "Copy" and "Copy all", and a question before leaving with links that were not copied |
| R6 | High | Skills typed with commas become one skill | "Excel, Email, Filing" was saved as a single skill, which nobody will match. The resume form does use commas | Commas and lines both work |
| R7 | Medium | No search, filter or sorting in the candidate lists | 23 people, 7 visible at a time, always in score order | Search, filter and clickable headings |
| R8 | Medium | No next or previous person | Open, read, go back, find the place again. Back returns to the top of the list | Previous and Next on the candidate page. Back keeps the place, the filter and the order |
| R9 | Medium | Nothing says what needs doing today | Decisions, human requests and failed resumes are only labels inside long lists. Dashboard numbers cannot be clicked | "Needs your attention" on the dashboard, and the numbers are links |
| R10 | Medium | The decision is at the bottom of the page | About 1,000 pixels down on a laptop screen, below the score, skills and AI text | The decision is at the top right and stays in view |
| R11 | Medium | The reason box is explained only after an error | Without an interview report a reason is always needed, but the box looks optional | The label says when a reason is needed, and why |
| R12 | Medium | Candidates are not told about the decision (code) | No email or text to copy after a reject, shortlist or hire | Card "Tell the candidate" with a ready text: send it, copy it, or mark it as told. Nothing is sent without pressing the button |
| R13 | Medium | Unsaved corrections are lost without a warning | Clicking the menu during "Correct details" throws the changes away | The app asks before leaving, also on the job form |
| R14 | Medium | The fairness table can mislead | One invited person in "Other" counted as 100%, so women and men were both marked "Needs a look". A group of one can also point to a person | Groups with fewer than 5 people are not shown and not compared |
| R15 | Medium | "Experience 15 / 15" for the wrong experience | A graphic designer got full marks for a data analyst job, because only years are counted | Now "Years of experience", with a note that only years are counted |
| R16 | Medium | No report email when the score is 70 or less (code) | Only scores of 71 and more send one. The demo recruiter address does not exist, so those emails will bounce at Brevo | Every finished interview sends an email. Made-up addresses (`.local`, `@example.com`) are skipped |
| R17 | Low | The job page does not show the job | No description, skills or hiring manager without pressing "Change job" | "About this job" can be opened above the list |
| R18 | Low | The add resumes box takes the best place | It pushes the ranked list down, even when nobody is being added | Folded behind "Add resumes" once there are candidates |
| R19 | Low | Technical error messages | "core_questions: List should have at most 3 items after validation, not 4". Several file errors run together in one line | Plain words, one line for each file |
| R20 | Low | No Cancel button on the job form, and jobs cannot be deleted | Only "Save job" | Cancel, and Delete for a job without resumes |

## Candidate

| # | Priority | Problem | What happened | What was done |
| --- | --- | --- | --- | --- |
| C1 | High | The AI cuts people off when they stop to think | A 3 second pause ended the answer. The rest of what was said was lost. The limit is 2.5 seconds | 7 seconds of silence instead of 2.5. After 2.5 seconds a countdown shows, and talking stops it |
| C2 | High | Long silences while the clock runs | Alone: 3 to 10 seconds before the voice starts. With four people at once: 22 to 42 seconds. The screen says "Speaking" while nothing is heard | The clock runs only while the candidate can answer. Voices are made earlier. Measured after the fix: about 1 second alone, 1 to 8 seconds with four people at once. The screen says "Getting ready to speak" until sound is heard |
| C3 | High | People who type must wait for the voice | "Send answer" stays off until the voice ends. This took about 2 minutes 40 seconds of a 10 minute interview | A typed answer can be sent at any time, and the voice can be turned off |
| C4 | High | "Send answer" is hidden on a laptop | At 1366 x 768 the bar with Mute and End covers the button and part of the answer box | Smaller boxes when typing, the button is on the screen at 1366 x 768 |
| C5 | Medium | The candidate never sees what was heard | A wrong transcript is marked, and the candidate cannot know or correct it | "What I heard" with "Correct the words". The first version is kept, and the report says that it was corrected |
| C6 | Medium | Nothing explains what happens at 0:00 | The clock shows 0:00 and the question stays open. After that answer the interview ends suddenly | Warning in the last minute. At 0:00: "you can finish this answer. It is your last one" |
| C7 | Medium | Asking for a human cannot be undone | The link stops at once and there is no date or contact | The page shows the contact, the expected time and the planned date. The candidate can go back to the AI interview until a date is set |
| C8 | Medium | No company name or contact person | Only "RecuritAI" is shown. "Ask the recruiter" appears with no address, also on the page for a dead link | Company name and contact email, set by the admin on the new Company page |
| C9 | Low | The last page gives no next step | "A recruiter will contact you", with no idea when | "You should hear from us within 7 days". The admin sets the number |

## Hiring manager

| # | Priority | Problem | What happened | What was done |
| --- | --- | --- | --- | --- |
| M1 | High | No resume, skills or resume score | The manager judges a person only from interview answers | Resume, skills and resume score are on the report. Phone number and email are shown too (owner's decision, this is normal in Nepal) |
| M2 | High | Two answers are joined into one | The main answer and the follow-up answer are one block, so it is unclear which question was answered | Each question has its own answer |
| M3 | Medium | No message when a report is ready (code) | Only the recruiter gets an email. The manager must keep checking | The hiring manager gets an email for each report, and a line on the list says how many wait for a comment |
| M4 | Medium | Can only write a comment | No clear "I recommend" or "I do not". A comment cannot be corrected or removed | "I recommend" or "I do not recommend", and own comments can be changed or deleted |
| M5 | Medium | Reports are very long | 4 screens on a laptop, 6 on a phone. The proof quotes repeat almost the whole answer three times | A table of marks first, the quotes are folded |
| M6 | Medium | Reports cannot be filtered by job or status | Only by suggestion. People cannot be compared side by side | Filters for job, status and suggestion, average marks in the list, clickable headings |
| M7 | Low | Wrong message for an unfinished interview | "This application does not exist" | "This interview is not finished yet" |

## Admin

| # | Priority | Problem | What happened | What was done |
| --- | --- | --- | --- | --- |
| A1 | High | One click changes a role, with no question | A recruiter became an admin at once. "Turn off" also works without asking | The app asks first |
| A2 | High | The audit log cannot be understood | It says "user 4" and "application 16", without names or links | Names in place of numbers. No links, because the admin has no access to candidates |
| A3 | Medium | The audit log has no search or filter | Only pages of 100 | Filters for person, action and dates |
| A4 | Medium | Opening a resume and signing in are not recorded | A download and a wrong password left no entry | Sign-ins, wrong passwords, and opened or downloaded resumes are recorded |
| A5 | Medium | New passwords are typed in a plain browser box | The password is visible, and a short one gives "password: String should have at least 10 characters" | A form with a hidden password and the rule next to it |
| A6 | Medium | Names and emails cannot be corrected | A typing mistake means a second account | "Edit" on each row |

## Everybody

| # | Priority | Problem | What happened | What was done |
| --- | --- | --- | --- | --- |
| E1 | Medium | Nobody can change or reset their own password | No "Forgot password" and no profile page. The admin chooses and knows every password | Change password (key icon), "Forgot your password?" by email, and a password made by an admin must be changed at the first sign-in |
| E2 | Medium | Weak on phones | The recruiter menu fills almost a third of the screen, and the tables are cut off on the right without a hint | A small menu, and each row becomes a card |
| E3 | Low | Every browser tab is called "RecuritAI" | Several open candidates cannot be told apart | The page or the person's name is in the tab title |

## Not tested

Safari, Firefox, a real phone, a real microphone and voice, screen readers, and real emails.

One more was found and fixed during the second test: new resumes waited behind the AI texts that explain scores. Resumes are now read first.
