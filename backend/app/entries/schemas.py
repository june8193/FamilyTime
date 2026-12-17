import math
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator


class _StrictDetailsModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


class SleepDetails(_StrictDetailsModel):
    sleep_type: Literal["낮잠", "밤잠"]


class BreastfeedingDetails(_StrictDetailsModel):
    side: Literal["좌", "우"]


class FormulaDetails(_StrictDetailsModel):
    amount_ml: int | None = Field(default=None, gt=0, le=2000)


class BabyFoodDetails(_StrictDetailsModel):
    menu: str | None = Field(default=None, max_length=120)
    amount_g: int | None = Field(default=None, gt=0, le=2000)

    @field_validator("menu")
    @classmethod
    def _validate_menu(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class DiaperDetails(_StrictDetailsModel):
    diaper_type: Literal["소변", "대변", "혼합"]


class MedicationDetails(_StrictDetailsModel):
    medicine_name: str | None = Field(default=None, max_length=120)
    dosage: str | None = Field(default=None, max_length=120)
    temperature_c: float | None = Field(default=None, ge=30.0, le=45.0)

    @field_validator("medicine_name", "dosage")
    @classmethod
    def _validate_optional_strings(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class HospitalDetails(_StrictDetailsModel):
    hospital_name: str | None = Field(default=None, max_length=120)
    diagnosis: str | None = Field(default=None, max_length=500)
    temperature_c: float | None = Field(default=None, ge=30.0, le=45.0)

    @field_validator("hospital_name", "diagnosis")
    @classmethod
    def _validate_optional_strings(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class EmptyDetails(_StrictDetailsModel):
    pass


BUILTIN_BABYCARE_DETAIL_SCHEMAS: dict[str, type[BaseModel]] = {
    "sleep": SleepDetails,
    "breastfeeding": BreastfeedingDetails,
    "formula": FormulaDetails,
    "baby_food": BabyFoodDetails,
    "diaper": DiaperDetails,
    "medication": MedicationDetails,
    "hospital": HospitalDetails,
    "bath": EmptyDetails,
    "memo": EmptyDetails,
}


def _normalize_memo(memo: str | None) -> str | None:
    normalized = memo.strip() if memo is not None else None
    return None if normalized == "" else normalized


def validate_builtin_entry_payload(
    code: str, details: dict[str, Any], memo: str | None
) -> tuple[dict[str, Any], str | None]:
    """Validate and normalize details and memo for a built-in babycare Activity Type."""
    schema_cls = BUILTIN_BABYCARE_DETAIL_SCHEMAS.get(code)
    if schema_cls is None:
        raise ValueError(f"Unsupported built-in Activity Type: {code}")

    try:
        parsed = schema_cls.model_validate(details)
    except ValidationError as exc:
        raise ValueError(str(exc)) from exc

    normalized_memo = _normalize_memo(memo)
    if code == "memo" and normalized_memo is None:
        raise ValueError("memo is required for memo Activity Type")

    return parsed.model_dump(exclude_none=True), normalized_memo


def _validate_custom_field_value(field: dict[str, Any], raw: Any) -> Any:
    ftype = field.get("type")
    label = field.get("label", field.get("key", "field"))
    if ftype == "number":
        if isinstance(raw, bool) or not isinstance(raw, (int, float)) or not math.isfinite(raw):
            raise ValueError(f"{label} must be a finite number")
        return raw
    if ftype == "text":
        if not isinstance(raw, str):
            raise ValueError(f"{label} must be a string")
        stripped = raw.strip()
        if not stripped:
            return None
        return stripped
    if ftype == "select":
        if not isinstance(raw, str):
            raise ValueError(f"{label} must be a string")
        options = field.get("options") or []
        if raw not in options:
            raise ValueError(f"{label} must be one of {options}")
        return raw
    if ftype == "boolean":
        if not isinstance(raw, bool):
            raise ValueError(f"{label} must be a boolean")
        return raw
    raise ValueError(f"Unsupported field type: {ftype}")


def validate_custom_entry_payload(
    field_schema: list[dict[str, Any]] | dict[str, Any] | None,
    details: dict[str, Any],
    memo: str | None,
) -> tuple[dict[str, Any], str | None]:
    """Validate and normalize details and memo against a custom Activity Type's field_schema."""
    if not isinstance(details, dict):
        raise TypeError("details must be an object")

    fields = field_schema if isinstance(field_schema, list) else []
    schema_by_key = {f["key"]: f for f in fields if isinstance(f, dict) and "key" in f}

    unknown_keys = set(details.keys()) - set(schema_by_key.keys())
    if unknown_keys:
        raise ValueError(f"Unknown detail fields: {sorted(unknown_keys)}")

    normalized: dict[str, Any] = {}
    for key, field in schema_by_key.items():
        label = field.get("label", key)
        required = bool(field.get("required", False))
        raw = details.get(key)
        validated_val = None if raw is None else _validate_custom_field_value(field, raw)
        if validated_val is None:
            if required:
                raise ValueError(f"{label} is required")
            continue
        normalized[key] = validated_val

    return normalized, _normalize_memo(memo)


class EntryCreateRequest(BaseModel):
    """Request body for creating an Entry."""

    activity_type_id: int
    started_at: datetime
    ended_at: datetime | None = None
    memo: str | None = Field(default=None, max_length=2000)
    details: dict[str, Any] = Field(default_factory=dict)


class EntryUpdateRequest(BaseModel):
    """Request body for updating an Entry (LWW)."""

    started_at: datetime | None = None
    ended_at: datetime | None = None
    memo: str | None = Field(default=None, max_length=2000)
    details: dict[str, Any] | None = None


class TimerStartRequest(BaseModel):
    """Request body for starting an Active Timer."""

    activity_type_id: int
    started_at: datetime | None = None
    memo: str | None = Field(default=None, max_length=2000)
    details: dict[str, Any] = Field(default_factory=dict)


class TimerStopRequest(BaseModel):
    """Request body for stopping an Active Timer."""

    ended_at: datetime | None = None
    started_at: datetime | None = None
    memo: str | None = Field(default=None, max_length=2000)
    details: dict[str, Any] | None = None


class TimerUpdateRequest(BaseModel):
    """Request body for editing an Active Timer."""

    started_at: datetime | None = None
    memo: str | None = Field(default=None, max_length=2000)
    details: dict[str, Any] | None = None


class EntryResponse(BaseModel):
    """Public representation of an Entry with author display names."""

    id: int
    tracker_id: int
    activity_type_id: int
    activity_type_code: str
    activity_type_name: str
    started_at: datetime
    ended_at: datetime | None
    memo: str | None
    details: dict[str, Any]
    created_by: int | None
    created_by_name: str | None
    updated_by: int | None
    updated_by_name: str | None
    deleted_at: datetime | None
    deleted_by: int | None
    deleted_by_name: str | None
    created_at: datetime
    updated_at: datetime


class EntryPrefillResponse(BaseModel):
    """Prefill hints derived from recent Entries in a Tracker."""

    breastfeeding_last_side: Literal["좌", "우"] | None = None
    formula_last_amount_ml: int | None = None
