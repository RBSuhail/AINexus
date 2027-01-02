"""Store individually selected provider models."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("provider_configurations", sa.Column("selected_models", JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("provider_configurations", "selected_models")
