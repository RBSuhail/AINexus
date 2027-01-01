"""Store project response cache settings."""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("projects", sa.Column("cache_ttl_seconds", sa.Integer()))
    op.add_column("projects", sa.Column("cache_version", sa.Uuid()))
    op.create_check_constraint(
        "ck_projects_cache_settings",
        "projects",
        "(cache_ttl_seconds IS NULL AND cache_version IS NULL) OR "
        "(cache_ttl_seconds IS NOT NULL AND cache_ttl_seconds BETWEEN 1 AND 3600 "
        "AND cache_version IS NOT NULL)",
    )


def downgrade() -> None:
    op.drop_constraint("ck_projects_cache_settings", "projects", type_="check")
    op.drop_column("projects", "cache_version")
    op.drop_column("projects", "cache_ttl_seconds")
