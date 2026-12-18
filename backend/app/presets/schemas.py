from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_PRESETS_PER_FIELD = 30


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
