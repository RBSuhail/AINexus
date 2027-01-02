"""Add criteria based evaluation checks and record the judge model."""

import sqlalchemy as sa
from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "evaluation_cases", sa.Column("rubric", sa.JSON(none_as_null=True), nullable=True)
    )
    op.drop_constraint("ck_evaluation_cases_check", "evaluation_cases", type_="check")
    op.create_check_constraint(
        "ck_evaluation_cases_check",
        "evaluation_cases",
        "(check_type = 'valid_json' AND expected IS NULL AND rubric IS NULL) OR "
        "(check_type IN ('exact_match', 'contains_text') AND expected IS NOT NULL "
        "AND rubric IS NULL) OR "
        "(check_type = 'rubric' AND expected IS NULL AND rubric IS NOT NULL)",
    )
    op.add_column("evaluation_runs", sa.Column("judge_model", sa.String(120), nullable=True))


def downgrade() -> None:
    existing = (
        op.get_bind()
        .execute(
            sa.text("SELECT EXISTS (SELECT 1 FROM evaluation_cases WHERE check_type = 'rubric')")
        )
        .scalar()
    )
    if existing:
        raise RuntimeError("Cannot downgrade while rubric cases exist")
    op.drop_column("evaluation_runs", "judge_model")
    op.drop_constraint("ck_evaluation_cases_check", "evaluation_cases", type_="check")
    op.drop_column("evaluation_cases", "rubric")
    op.create_check_constraint(
        "ck_evaluation_cases_check",
        "evaluation_cases",
        "(check_type = 'valid_json' AND expected IS NULL) OR "
        "(check_type IN ('exact_match', 'contains_text') AND expected IS NOT NULL)",
    )
