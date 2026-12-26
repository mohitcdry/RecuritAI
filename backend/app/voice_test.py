"""Voice accent test: how many words does each speech to text option get wrong?

Read each sentence below aloud, one recording per sentence, and save them in backend/data/voice-test
as 01.m4a, 02.m4a and so on (webm, mp3, m4a, wav and ogg all work). Then:
docker compose exec api python -m app.voice_test
"""

import re
import sys
from pathlib import Path

from app.providers import transcribe_groq, transcribe_local

FOLDER = Path("data/voice-test")
SENTENCES = """I worked as a data assistant for almost two years.
My main job was to clean the sales data every Monday morning.
I found a mistake in the customer table and told my manager straight away.
We used SQL and Python to build the weekly report.
The biggest challenge was working with three different departments.
I would explain the drop in sales with one simple chart.
In my final year I built a small website for a local school.
I usually check my work twice before I send it to anyone.
My team had five people and I was the youngest member.
I learned Power BI by watching videos and practising at home.
When two people disagree, I listen to both of them first.
The project was finished one week before the deadline.
I prefer to ask questions early instead of guessing.
We reduced the time from two days to about three hours.
I have never led a team, but I have trained two new colleagues.
The database was slow, so I added an index and tested it again.
I would like to learn more about cloud services this year.
A customer was angry because the invoice showed the wrong amount.
I thanked her for telling us and corrected it the same day.
I am looking for a job where I can grow and help other people.""".splitlines()


def words(text):
    return re.findall(r"[a-z0-9']+", text.lower())


def wrong_words(said, heard):
    """Fewest words to add, remove or replace to turn one into the other."""
    row = list(range(len(heard) + 1))
    for i, word in enumerate(said, 1):
        previous, row = row, [i]
        for j, other in enumerate(heard, 1):
            row.append(min(previous[j] + 1, row[-1] + 1, previous[j - 1] + (word != other)))
    return row[-1]


def main():
    files = {int(path.stem): path for path in FOLDER.glob("*") if path.stem.isdigit() and 1 <= int(path.stem) <= len(SENTENCES)}
    if not files:
        print(__doc__)
        for number, sentence in enumerate(SENTENCES, 1):
            print(f"{number:02} {sentence}")
        sys.exit(f"No recordings found in backend/{FOLDER}")
    for name, transcribe in (("Groq Whisper", transcribe_groq), ("faster-whisper", transcribe_local)):
        wrong = total = 0
        try:
            for number, path in sorted(files.items()):
                said, heard = words(SENTENCES[number - 1]), transcribe(path)
                errors = wrong_words(said, words(heard))
                wrong, total = wrong + errors, total + len(said)
                if errors:
                    print(f"{name} {number:02}: {errors} wrong, heard: {heard}")
        except Exception as error:
            print(f"{name}: stopped, {type(error).__name__}: {error}")
            continue
        print(f"{name}: word error rate {wrong / total:.1%} over {len(files)} recordings\n")


if __name__ == "__main__":
    main()
