"""Tests use their own database and folder, so they never touch your data.

Run while the app is up: docker compose exec api python -m pytest
"""

import os
import tempfile

os.environ |= {"POSTGRES_DB": "recuritai_test", "STORAGE": tempfile.mkdtemp()}
for key in ("GROQ_API_KEY", "OPENROUTER_API_KEY", "GEMINI_API_KEY", "NVIDIA_API_KEY", "BREVO_API_KEY"):
    os.environ[key] = ""  # tests never call a real service

import psycopg
import pytest
from alembic import command
from alembic.config import Config

from app.db import CONNECTION


@pytest.fixture(scope="session", autouse=True)
def database():
    with psycopg.connect(**CONNECTION, dbname="recuritai", autocommit=True) as connection:
        connection.execute("DROP DATABASE IF EXISTS recuritai_test WITH (FORCE)")
        connection.execute("CREATE DATABASE recuritai_test")
    command.upgrade(Config("alembic.ini"), "head")
