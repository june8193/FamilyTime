import math
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_PRESETS_PER_FIELD = 30

PresetFieldKind = Literal["text", "int_1_2000", "temp_c", "float"]

BUILTIN_PRESET_FIELDS: dict[str, frozenset[str]] = {
    "formula": frozenset({"amount_ml"}),
    "baby_food": frozenset({"menu", "amount_g"}),
    "medication": frozenset({"medicine_name", "dosage", "temperature_c"}),
    "hospital": frozenset({"hospital_name", "diagnosis", "temperature_c"}),
}


def get_supported_field_types(
    source_type: str,
    code: str,
    field_schema: list[dict[str, Any]] | dict[str, Any] | None,
) -> dict[str, PresetFieldKind]:
    """Return mapping of supported field_key -> PresetFieldKind."""
    supported: dict[str, PresetFieldKind] = {"memo": "text"}
    if source_type == "custom":
        fields = field_schema if isinstance(field_schema, list) else []
        for field in fields:
            if not isinstance(field, dict):
                continue
            key = field.get("key")
            ftype = field.get("type")
            if isinstance(key, str) and ftype in ("text", "number"):
                supported[key] = "float" if ftype == "number" else "text"
        return supported

    for key in BUILTIN_PRESET_FIELDS.get(code, ()):
        if key in ("amount_ml", "amount_g"):
            supported[key] = "int_1_2000"
        elif key == "temperature_c":
            supported[key] = "temp_c"
        else:
            supported[key] = "text"
    return supported


def validate_preset_value(kind: PresetFieldKind, raw_value: str) -> str:
    """Validate and normalize a preset value according to the target field's constraints."""
    stripped = raw_value.strip()
    if kind == "text":
        return stripped

    if kind == "int_1_2000":
        try:
            num = int(stripped)
        except ValueError as exc:
            raise ValueError("Value must be an integer between 1 and 2000") from exc
        if num < 1 or num > 2000:
            raise ValueError("Value must be between 1 and 2000")
        return str(num)

    if kind == "temp_c":
        try:
            temp = float(stripped)
        except ValueError as exc:
            raise ValueError("Temperature must be a valid number between 30.0 and 45.0") from exc
        if not math.isfinite(temp) or temp < 30.0 or temp > 45.0:
            raise ValueError("Temperature must be between 30.0 and 45.0")
        return stripped

    if kind == "float":
        try:
            num_f = float(stripped)
        except ValueError as exc:
            raise ValueError("Value must be a finite number") from exc
        if not math.isfinite(num_f):
            raise ValueError("Value must be a finite number")
        return stripped

    raise ValueError(f"Unsupported preset field kind: {kind}")


class PresetCreateRequest(BaseModel):
    """Request body for creating a field preset."""

    activity_type_id: int
    field_key: str = Field(min_length=1, max_length=64)
    value: str = Field(min_length=1, max_length=120)

    @field_validator("field_key", "value")
    @classmethod
    def _strip_non_blank(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("must not be blank")
        return stripped


class PresetReorderRequest(BaseModel):
    """Request body for reordering presets of a single field."""

    activity_type_id: int
    field_key: str = Field(min_length=1, max_length=64)
    preset_ids: list[int]

    @field_validator("field_key")
    @classmethod
    def _strip_field_key(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("must not be blank")
        return stripped


class PresetResponse(BaseModel):
    """Public representation of an EntryFieldPreset."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    tracker_id: int
    activity_type_id: int
    field_key: str
    value: str
    display_order: int
    created_by: int | None
    created_at: datetime
    updated_at: datetime
