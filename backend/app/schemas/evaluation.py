from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import StringConstraints, model_validator
from sqlmodel import Field, SQLModel

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
VariableName = Annotated[str, StringConstraints(pattern=r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")]
VariableValue = Annotated[str, StringConstraints(max_length=2_000)]
type CheckType = Literal["exact_match", "contains_text", "valid_json", "rubric"]


class RubricCriterion(SQLModel, extra="forbid"):
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
    ]
    required: bool = False


class Rubric(SQLModel, extra="forbid"):
    criteria: list[RubricCriterion] = Field(min_length=1, max_length=8)
    passing_score: int = Field(ge=1, le=8)

    @model_validator(mode="after")
    def validate_score(self) -> Self:
        if self.passing_score > len(self.criteria):
            raise ValueError("Passing score cannot exceed the number of criteria")
        if len({criterion.description.casefold() for criterion in self.criteria}) != len(
            self.criteria
        ):
            raise ValueError("Each criterion must be distinct")
        return self


class DatasetSave(SQLModel):
    name: Name


class DatasetOut(DatasetSave):
    id: UUID


class CaseSave(SQLModel):
    name: Name
    variables: dict[VariableName, VariableValue] = Field(
        default_factory=dict, max_length=25, repr=False
    )
    check_type: CheckType
    expected: str | None = Field(default=None, max_length=20_000, repr=False)

    rubric: Rubric | None = Field(default=None, repr=False)

    @model_validator(mode="after")
    def validate_expectation(self) -> Self:
        if self.check_type == "rubric":
            if self.rubric is None or self.expected is not None:
                raise ValueError("A rubric check requires criteria instead of expected text")
            return self
        if self.rubric is not None:
            raise ValueError("Only rubric checks accept rubric criteria")
        if self.check_type == "valid_json":
            if self.expected is not None:
                raise ValueError("Valid JSON does not take expected text")
        elif self.expected is None or (
            self.check_type == "contains_text" and not self.expected.strip()
        ):
            raise ValueError("Expected text is required for this check")
        return self


class CaseOut(CaseSave):
    id: UUID


class DatasetDetail(DatasetOut):
    cases: list[CaseOut]
