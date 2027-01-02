"""Allow organizations to enable additional catalog models per provider."""

import sqlalchemy as sa
from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "provider_configurations",
        sa.Column(
            "include_catalog_models", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
    )


def downgrade() -> None:
    op.drop_column("provider_configurations", "include_catalog_models")
