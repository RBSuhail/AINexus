"""Add gateway request and provider attempt accounting."""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

USD = sa.Numeric(24, 12)
TIMESTAMP = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.add_column("organizations", sa.Column("monthly_budget_usd", USD))
    op.create_table(
        "model_prices",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("model", sa.String(120), nullable=False),
        sa.Column("created_at", TIMESTAMP, nullable=False),
        sa.Column("input_per_million", USD, nullable=False),
        sa.Column("output_per_million", USD, nullable=False),
        sa.Column("reservation_usd", USD, nullable=False),
    )
    op.create_index(
        "ix_model_prices_lookup", "model_prices", ["organization_id", "model", "created_at"]
    )
    op.create_table(
        "gateway_requests",
        sa.Column("id", sa.String(48), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("model", sa.String(120), nullable=False),
        sa.Column("started_at", TIMESTAMP, nullable=False),
        sa.Column("finished_at", TIMESTAMP),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("cached", sa.Boolean(), nullable=False),
        sa.Column("error_code", sa.String(64)),
        sa.Column("input_tokens", sa.BigInteger()),
        sa.Column("output_tokens", sa.BigInteger()),
        sa.ForeignKeyConstraint(
            ["organization_id", "project_id"],
            ["projects.organization_id", "projects.id"],
            name="fk_gateway_requests_scope",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "organization_id", "project_id", "id", name="uq_gateway_requests_scope"
        ),
    )
    op.create_index(
        "ix_gateway_requests_project_time",
        "gateway_requests",
        ["organization_id", "project_id", "started_at"],
    )
    op.create_table(
        "provider_attempts",
        sa.Column("request_id", sa.String(48), primary_key=True),
        sa.Column("number", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("model", sa.String(120), nullable=False),
        sa.Column("started_at", TIMESTAMP, nullable=False),
        sa.Column("finished_at", TIMESTAMP),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("error_code", sa.String(64)),
        sa.Column("price_id", sa.Uuid(), sa.ForeignKey("model_prices.id", ondelete="SET NULL")),
        sa.Column("input_tokens", sa.BigInteger()),
        sa.Column("output_tokens", sa.BigInteger()),
        sa.Column("estimated_usd", USD),
        sa.Column("budget_charge_usd", USD),
        sa.ForeignKeyConstraint(
            ["organization_id", "project_id", "request_id"],
            [
                "gateway_requests.organization_id",
                "gateway_requests.project_id",
                "gateway_requests.id",
            ],
            name="fk_provider_attempts_scope",
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "ix_provider_attempts_org_time", "provider_attempts", ["organization_id", "started_at"]
    )


def downgrade() -> None:
    op.drop_table("provider_attempts")
    op.drop_table("gateway_requests")
    op.drop_table("model_prices")
    op.drop_column("organizations", "monthly_budget_usd")
