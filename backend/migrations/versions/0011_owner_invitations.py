"""Allow invitations that grant organization ownership."""

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("invitation_role", "organization_invitations", type_="check")
    op.create_check_constraint(
        "invitation_role",
        "organization_invitations",
        "role IN ('owner', 'admin', 'developer', 'viewer')",
    )


def downgrade() -> None:
    op.drop_constraint("invitation_role", "organization_invitations", type_="check")
    op.create_check_constraint(
        "invitation_role", "organization_invitations", "role IN ('admin', 'developer', 'viewer')"
    )
