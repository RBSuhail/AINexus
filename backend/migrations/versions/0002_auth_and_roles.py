"""Add refresh rotation, login limits and organization invitations."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_check_constraint(
        "membership_role", "organization_members",
        "role IN ('owner', 'admin', 'developer', 'viewer')",
    )
    op.create_table(
        "refresh_tokens",
        sa.Column("digest", sa.String(64), primary_key=True),
        sa.Column("root_digest", sa.String(64), sa.ForeignKey("refresh_tokens.digest", ondelete="CASCADE")),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True)),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_refresh_tokens_root_digest", "refresh_tokens", ["root_digest"])
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])
    op.create_table(
        "login_limits",
        sa.Column("key", sa.String(70), primary_key=True),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_login_limits_expires_at", "login_limits", ["expires_at"])
    op.create_table(
        "organization_invitations",
        sa.Column("digest", sa.String(64), primary_key=True),
        sa.Column(
            "organization_id", sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("role", sa.String(20), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("role IN ('admin', 'developer', 'viewer')", name="invitation_role"),
    )
    op.create_index("ix_organization_invitations_organization_id", "organization_invitations", ["organization_id"])


def downgrade() -> None:
    op.drop_table("organization_invitations")
    op.drop_table("login_limits")
    op.drop_table("refresh_tokens")
    op.drop_constraint("membership_role", "organization_members", type_="check")
