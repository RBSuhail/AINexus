import json
import re

TEMPLATE_VARIABLE = re.compile(r"\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}", flags=re.ASCII)
MAX_RENDERED_LENGTH = 20_000


def render_template(template: str, variables: dict[str, str]) -> tuple[str | None, list[str]]:
    matches = list(TEMPLATE_VARIABLE.finditer(template))
    missing = sorted({match[1] for match in matches if match[1] not in variables})
    if missing:
        return None, missing
    length = len(template) + sum(len(variables[match[1]]) - len(match[0]) for match in matches)
    if length > MAX_RENDERED_LENGTH:
        return None, []
    return TEMPLATE_VARIABLE.sub(lambda match: variables[match[1]], template), []


def _reject_json_constant(value: str) -> None:
    raise ValueError("Invalid JSON constant")


def matches_expectation(output: str, check_type: str, expected: str | None) -> bool:
    if check_type == "exact_match":
        return output == expected
    if check_type == "contains_text":
        return expected is not None and expected in output
    if check_type == "valid_json":
        try:
            json.loads(output, parse_int=str, parse_float=str, parse_constant=_reject_json_constant)
        except (ValueError, RecursionError):
            return False
        return True
    raise ValueError("Unknown evaluation check")
