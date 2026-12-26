# RecuritAI design system

Hiring software used all day by recruiters, plus a few calm pages for candidates. It should feel like well-made professional HR software: quiet, precise, easy to scan.

## Colour
- One main colour: deep teal #0F5E63. Use it only for primary buttons, links, the active sidebar item, focus rings and chart marks. Hover #0B4A4E. Tint #E6F0F0.
- Page background #F6F8F8. Cards and sidebar #FFFFFF. Borders #DCE3E4.
- Text #16252A. Secondary text #4C5D63. Never lighter than #5B6B71 on white.
- Status colours are only for status and always come with an icon and a word: good #1B6E3C on #E7F4EB, check #8A5200 on #FDF2DF, problem #A6271F on #FCEBE9.
- No gradients, no glows, no coloured shadows, no second accent colour, no dark theme.

## Type
- Public Sans for everything. Numbers use tabular figures.
- Page title 24px/600. Card title 16px/600. Body 14px/400 on staff pages, 16px or larger on candidate pages. Table headers 13px/600 in sentence case. Nothing below 12px.
- Sentence case everywhere. No all-caps labels.

## Shape and spacing
- 8px radius on cards, buttons and inputs. 1px borders instead of shadows. 8px spacing grid, 24px between cards, 20 to 24px padding in cards.

## Staff shell, identical on every staff page
- Fixed white left sidebar, 240px wide, 1px right border. Top: a small teal rounded square with a white "R", then the word "RecuritAI". Then the navigation with 20px outline icons. Active item: teal tint background, teal text, weight 600. Bottom: initials circle, name and role, and a sign out icon.
- Recruiter navigation, in this order: Dashboard, Jobs, Candidates, Interview reports.
- Content area: 32px padding, page title at the top left, page actions at the top right. No search bar, no notification bell, no footer.

## Candidate shell
- No sidebar and no menu. Slim white top bar with the RecuritAI logo on the left. One calm centred column. Large touch targets, at least 48px high.

## Interview call
- Works like a video call: two equal boxes, AI interviewer on the left, the candidate's own live camera on the right. On phones the camera is a small box in the top right corner of the interviewer box.
- The box of whoever should be talking has a 2px teal border.
- The AI interviewer is a teal circle with an icon and the words Listening, Thinking or Speaking. Never a human or robot face.
- Phone controls are one row of four buttons, icon above a short word.
- Always show what is recorded: "Voice is recorded. Video is not saved."

## Components
- Primary button: solid teal, white text, 40px high. Secondary: white, 1px border, dark text. One primary button per page.
- Tables: 1px row lines, no zebra stripes, numbers right-aligned.
- Chips: small, 6px radius, icon plus word.
- People are shown by initials in a tint circle. Never photos of people.

## Accessibility
- Icons are decoration: hide them from screen readers and always pair them with a word.
- Visible 2px teal focus ring on every control. Table rows and groups use real header cells.

## Words
- Plain, short, direct English. No marketing language, no slogans, no exclamation marks.
- AI suggests, a person decides. Say so where a score or suggestion is shown.
- Use exactly the names and numbers given in the prompt. Do not add extra statistics, trends, sections or features.
