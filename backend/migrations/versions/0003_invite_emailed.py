"""when the invite email was sent, so a failed one can be sent again"""

import sqlalchemy as sa
from alembic import op

revision = '0003'
down_revision = '0002'


def upgrade():
    op.add_column('interviews', sa.Column('emailed_at', sa.DateTime(timezone=True)))


def downgrade():
    op.drop_column('interviews', 'emailed_at')
