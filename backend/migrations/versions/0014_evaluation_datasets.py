"""Add project evaluation datasets and cases."""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "evaluation_datasets",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("project_id", "name", name="uq_evaluation_datasets_project_name"),
    )
    op.create_table(
        "evaluation_cases",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("dataset_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("variables", sa.JSON(), nullable=False),
        sa.Column("check_type", sa.String(20), nullable=False),
        sa.Column("expected", sa.String(20_000), nullable=True),
        sa.ForeignKeyConstraint(["dataset_id"], ["evaluation_datasets.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("dataset_id", "name", name="uq_evaluation_cases_dataset_name"),
        sa.CheckConstraint(
            "(check_type = 'valid_json' AND expected IS NULL) OR "
            "(check_type IN ('exact_match', 'contains_text') AND expected IS NOT NULL)",
            name="ck_evaluation_cases_check",
        ),
    )


def downgrade() -> None:
    op.drop_table("evaluation_cases")
    op.drop_table("evaluation_datasets")
