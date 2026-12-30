"""Store project chat routing policies."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("projects", sa.Column("primary_model", sa.String(120)))
    op.add_column("projects", sa.Column("fallback_model", sa.String(120)))


def downgrade() -> None:
    op.drop_column("projects", "fallback_model")
    op.drop_column("projects", "primary_model")
