from alembic import context
from pgvector.sqlalchemy import Vector

from app.db import engine
from app.models import Base


def include_name(name, type_, parent_names):
    # Procrastinate keeps its own tables in this database, Alembic must not try to drop them.
    return type_ != "table" or name in Base.metadata.tables


def render_item(type_, item, _):
    return f"Vector({item.dim})" if type_ == "type" and isinstance(item, Vector) else False


with engine.connect() as connection:
    context.configure(
        connection=connection, target_metadata=Base.metadata, include_name=include_name, render_item=render_item
    )
    with context.begin_transaction():
        context.run_migrations()
