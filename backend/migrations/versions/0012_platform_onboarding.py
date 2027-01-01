"""Separate platform setup from organization membership."""

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "organizations",
        sa.Column("platform_provisioned", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column("organizations", sa.Column("owner_invitation_digest", sa.String(64)))
    op.execute("""
        UPDATE organizations AS org
        SET platform_provisioned = TRUE
        FROM organization_members AS member, platform_administrator AS platform
        WHERE member.organization_id = org.id
          AND member.user_id = platform.user_id
          AND member.role = 'owner'
    """)
    op.execute("""
        DELETE FROM organization_members AS member
        USING platform_administrator AS platform
        WHERE member.user_id = platform.user_id
    """)
    op.execute("""
        UPDATE organizations AS org
        SET owner_invitation_digest = (
            SELECT invite.digest
            FROM organization_invitations AS invite
            WHERE invite.organization_id = org.id
              AND invite.role = 'owner'
              AND invite.accepted_at IS NULL
              AND invite.expires_at > CURRENT_TIMESTAMP
            ORDER BY invite.expires_at DESC, invite.digest
            LIMIT 1
        )
        WHERE org.platform_provisioned
          AND NOT EXISTS (
              SELECT 1 FROM organization_members AS member
              WHERE member.organization_id = org.id AND member.role = 'owner'
          )
    """)


def downgrade() -> None:
    op.drop_column("organizations", "owner_invitation_digest")
    op.drop_column("organizations", "platform_provisioned")
