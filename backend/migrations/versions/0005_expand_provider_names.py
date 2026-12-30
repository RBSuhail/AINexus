"""Add Gemini and Groq provider configurations."""

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("provider_name", "provider_configurations", type_="check")
    op.create_check_constraint(
        "provider_name",
        "provider_configurations",
        "provider IN ('openai', 'anthropic', 'gemini', 'groq')",
    )


def downgrade() -> None:
    op.drop_constraint("provider_name", "provider_configurations", type_="check")
    op.create_check_constraint(
        "provider_name",
        "provider_configurations",
        "provider IN ('openai', 'anthropic')",
    )
