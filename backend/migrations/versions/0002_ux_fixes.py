"""human interviews, corrected answers, recommendations, company details and own passwords"""

import sqlalchemy as sa
from alembic import op

revision = '0002'
down_revision = '0001'

TIME = sa.DateTime(timezone=True)
COLUMNS = [
    ('users', sa.Column('must_change_password', sa.Boolean(), server_default=sa.text('false'), nullable=False)),
    ('users', sa.Column('reset_hash', sa.Text())),
    ('users', sa.Column('reset_expires_at', TIME)),
    ('interviews', sa.Column('human_at', TIME)),
    ('interviews', sa.Column('human_done_at', TIME)),
    ('interviews', sa.Column('human_notes', sa.Text(), server_default='', nullable=False)),
    ('turns', sa.Column('heard', sa.Text())),
    ('turns', sa.Column('voice_ended_at', TIME)),
    ('decisions', sa.Column('told_at', TIME)),
    ('comments', sa.Column('recommend', sa.Text())),
    ('comments', sa.Column('edited_at', TIME)),
]


def upgrade():
    for table, column in COLUMNS:
        op.add_column(table, column)
    op.create_check_constraint('recommend_check', 'comments', "recommend IN ('yes', 'no')")
    op.create_table('company',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.Text(), server_default='', nullable=False),
    sa.Column('contact_email', sa.Text(), nullable=True),
    sa.Column('reply_days', sa.Integer(), server_default=sa.text('7'), nullable=False),
    sa.CheckConstraint('id = 1', name='company_one_row_check'),
    sa.PrimaryKeyConstraint('id')
    )
    op.execute('INSERT INTO company (id) VALUES (1)')


def downgrade():
    op.drop_table('company')
    for table, column in reversed(COLUMNS):
        op.drop_column(table, column.name)
