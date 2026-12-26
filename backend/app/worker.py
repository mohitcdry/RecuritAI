from procrastinate import App, PsycopgConnector

from app.db import CONNECTION, DATABASE

app = App(
    connector=PsycopgConnector(kwargs={**CONNECTION, "dbname": DATABASE}),
    import_paths=["app.talent", "app.screening", "app.interview", "app.decisions"],
)
