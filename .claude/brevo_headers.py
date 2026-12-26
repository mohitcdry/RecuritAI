"""Gives Claude Code the Brevo MCP key from .env, so the key is not copied into any settings file."""

import json
from pathlib import Path

for line in (Path(__file__).parent.parent / ".env").read_text(encoding="utf-8-sig").splitlines():
    name, _, value = line.partition("=")
    if name.strip() == "BREVO_MCP_API_KEY":
        print(json.dumps({"Authorization": "Bearer " + value.strip(" \"'\r")}))
