from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator


class _StrictDetailsModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


def _strip_non_blank(value: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError("must not be blank")
    return stripped


class SleepDetails(_StrictDetailsModel):
    sleep_type: Literal["낮잠", "밤잠"]


class BreastfeedingDetails(_StrictDetailsModel):
    side: Literal["좌", "우"]


class FormulaDetails(_StrictDetailsModel):
    amount_ml: int = Field(gt=0, le=2000)


class BabyFoodDetails(_StrictDetailsModel):
    menu: str = Field(min_length=1, max_length=120)
    amount_g: int | None = Field(default=None, gt=0, le=2000)

    @field_validator("menu")
    @classmethod
    def _validate_menu(cls, v: str) -> str:
        return _strip_non_blank(v)


class DiaperDetails(_StrictDetailsModel):
    diaper_type: Literal["소변", "대변", "혼합"]


class MedicationDetails(_StrictDetailsModel):
    medicine_name: str = Field(min_length=1, max_length=120)
    dosage: str = Field(min_length=1, max_length=120)
    temperature_c: float | None = Field(default=None, ge=30.0, le=45.0)

    @field_validator("medicine_name", "dosage")
    @classmethod
    def _validate_required_strings(cls, v: str) -> str:
        return _strip_non_blank(v)


class HospitalDetails(_StrictDetailsModel):
    hospital_name: str = Field(min_length=1, max_length=120)
    diagnosis: str = Field(min_length=1, max_length=500)
    temperature_c: float | None = Field(default=None, ge=30.0, le=45.0)

    @field_validator("hospital_name", "diagnosis")
    @classmethod
    def _validate_required_strings(cls, v: str) -> str:
        return _strip_non_blank(v)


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

    normalized_memo = memo.strip() if memo is not None else None
    if normalized_memo == "":
        normalized_memo = None

    if code == "memo" and normalized_memo is None:
        raise ValueError("memo is required for memo Activity Type")

    return parsed.model_dump(exclude_none=True), normalized_memo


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
