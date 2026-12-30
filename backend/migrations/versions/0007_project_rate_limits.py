"""Store a per-project chat rate limit override."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("projects", sa.Column("requests_per_minute", sa.Integer()))
    op.create_check_constraint(
        "ck_projects_requests_per_minute", "projects", "requests_per_minute >= 0"
    )


def downgrade() -> None:
    op.drop_constraint("ck_projects_requests_per_minute", "projects", type_="check")
    op.drop_column("projects", "requests_per_minute")
