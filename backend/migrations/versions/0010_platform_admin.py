"""Persist one platform administrator identity."""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "platform_administrator",
        sa.Column("slot", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column(
            "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
        ),
        sa.CheckConstraint("slot = 1", name="ck_platform_administrator_singleton"),
    )


def downgrade() -> None:
    op.drop_table("platform_administrator")
