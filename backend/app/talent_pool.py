"""A small stand-in for a company's talent pool: 20 made-up people and their Word resumes.

It runs as its own service. RecuritAI only knows its two addresses, so a real pool can replace it by changing
TALENT_POOL_URL. It has no login because only our own containers can reach it.
"""

import io

from docx import Document
from fastapi import FastAPI, HTTPException, Response

app = FastAPI(title="Made-up talent pool")

# name, gender, age group, job title, months in the job, skills, degree, certificate
PEOPLE = [
    ("Arjun Thapa", "man", "under_30", "Data Assistant", 21, "SQL, Python, Excel, data cleaning, Git, statistics, Tableau, report writing", "BSc Computing", "Data Analysis with Python"),
    ("Sita Gurung", "woman", "under_30", "Junior Data Analyst", 30, "SQL, Python, Excel, Power BI, data cleaning, statistics, Tableau", "BSc Statistics", "Power BI Data Analyst"),
    ("Bikash Rai", "man", "30_to_44", "Business Analyst", 60, "SQL, Excel, Power BI, data cleaning, report writing, requirements", "BBA", "Business Analysis Foundation"),
    ("Anita Shrestha", "woman", "30_to_44", "Reporting Officer", 72, "Excel, Power BI, SQL, report writing, data cleaning, Python", "MBA", None),
    ("Deepak Karki", "man", "under_30", "Python Developer", 24, "Python, Django, Git, SQL, Docker, testing", "BSc Computer Science", None),
    ("Maya Tamang", "woman", "under_30", "Data Intern", 8, "Excel, SQL, data cleaning, statistics", "BSc Mathematics", None),
    ("Rajesh Adhikari", "man", "45_and_over", "Database Administrator", 160, "SQL, PostgreSQL, Oracle, backups, Linux, Python", "BE Computer Engineering", "Oracle Certified Professional"),
    ("Kabita Magar", "woman", "30_to_44", "Marketing Analyst", 40, "Excel, Google Analytics, Tableau, report writing, statistics, SQL", "BBS", "Google Analytics"),
    ("Suresh Basnet", "man", "30_to_44", "Accountant", 90, "Excel, Tally, tax returns, bookkeeping, report writing", "BBS", None),
    ("Pooja Limbu", "woman", "under_30", "Data Analyst", 26, "SQL, Python, Excel, Power BI, data cleaning, Git, dbt, statistics", "BIT", "Microsoft Excel Expert"),
    ("Nabin Poudel", "man", "under_30", "IT Support Officer", 18, "Windows, networking, Excel, customer support", "Diploma in Computer Engineering", None),
    ("Rekha Joshi", "woman", "45_and_over", "Statistics Officer", 200, "Statistics, SPSS, Excel, survey design, report writing, data cleaning, SQL", "MSc Statistics", None),
    ("Kiran Bhandari", "other", "under_30", "Business Intelligence Developer", 34, "SQL, Power BI, Python, Excel, data cleaning, dbt, Git", "BSc Information Technology", "Azure Data Fundamentals"),
    ("Hari Khadka", "man", "45_and_over", "Operations Manager", 180, "Planning, Excel, budgeting, team leadership", "Bachelor of Business Studies", None),
    ("Sunita Chaudhary", "woman", "30_to_44", "Research Assistant", 36, "Python, statistics, R, data cleaning, Excel, report writing", "MSc Economics", None),
    ("Prakash Lama", "man", "under_30", "Graphic Designer", 28, "Photoshop, Illustrator, Figma, branding", "Bachelor of Fine Arts", None),
    ("Gita Dahal", "woman", "under_30", "Teaching Assistant", 14, "Teaching, Excel, report writing, statistics", "BSc Mathematics", None),
    ("Roshan KC", None, None, "Data Engineer", 44, "Python, SQL, Airflow, dbt, Git, Docker, data cleaning, Excel", "BE Computer Engineering", "AWS Cloud Practitioner"),
    ("Laxmi Bista", "woman", "30_to_44", "Human Resources Officer", 55, "Recruitment, payroll, Excel, employee relations", "MBA", None),
    ("Manoj Pandey", None, None, "Sales Executive", 33, "Sales, negotiation, customer support, Excel", "BBA", None),
]


@app.get("/candidates")
def candidates():
    return [
        {
            "id": f"pool-{number}",
            "name": name,
            "email": f"{name.lower().replace(' ', '.')}@example.com",
            "phone": f"555 01{number:02}",
            "gender": gender,
            "age_group": age_group,
            "is_test": True,
        }
        for number, (name, gender, age_group, *_) in enumerate(PEOPLE, 1)
    ]


@app.get("/candidates/pool-{number}/resume")
def resume(number: int):
    if not 1 <= number <= len(PEOPLE):
        raise HTTPException(404)
    name, _, _, title, months, skills, degree, certificate = PEOPLE[number - 1]
    first = 2026 * 12 + 11 - months  # counted back from December 2026
    parts = skills.split(", ")
    document = Document()
    document.add_heading(name, 0)
    document.add_paragraph(f"{name.lower().replace(' ', '.')}@example.com, 555 01{number:02}, Kathmandu")
    document.add_heading("Experience", 1)
    document.add_paragraph(f"{title}, Bluepeak Group\n{first // 12}-{first % 12 + 1:02} to now")
    document.add_paragraph(
        f"Works every day with {parts[0]} and {parts[1]}. Finished a project that used {parts[2]} "
        f"and cut the time for a weekly task from two days to three hours. Trains new colleagues in {parts[-1]}."
    )
    document.add_heading("Skills", 1)
    document.add_paragraph(skills)
    document.add_heading("Education", 1)
    document.add_paragraph(f"{degree}, Hillview College")
    if certificate:
        document.add_heading("Certificates", 1)
        document.add_paragraph(certificate)
    file = io.BytesIO()
    document.save(file)
    return Response(file.getvalue(), media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document")
