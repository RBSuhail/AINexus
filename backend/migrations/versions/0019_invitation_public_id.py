"""Assign pending invitations an opaque management identifier."""

import sqlalchemy as sa
from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "organization_invitations",
        sa.Column("id", sa.Uuid(), nullable=False, server_default=sa.text("gen_random_uuid()")),
    )
    op.create_unique_constraint(
        "uq_organization_invitations_id", "organization_invitations", ["id"]
    )


def downgrade() -> None:
    op.drop_constraint("uq_organization_invitations_id", "organization_invitations", type_="unique")
    op.drop_column("organization_invitations", "id")
