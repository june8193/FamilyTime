import math
from dataclasses import dataclass
from typing import Any, Literal, TypedDict, get_args

FieldKind = Literal["text", "number", "select", "multi_select", "boolean", "workout_sets"]

WORKOUT_TEMPLATE_DETAIL_KEYS: tuple[Literal["sets", "reps", "duration_seconds", "side"], ...] = (
    "sets",
    "reps",
    "duration_seconds",
    "side",
)

_WORKOUT_BENCHMARK_VALUE_KEYS: tuple[Literal["metric_value", "unit"], ...] = (
    "metric_value",
    "unit",
)

WORKOUT_BENCHMARK_DETAIL_KEYS: tuple[Literal["is_benchmark", "metric_value", "unit"], ...] = (
    "is_benchmark",
    *_WORKOUT_BENCHMARK_VALUE_KEYS,
)

WORKOUT_SUMMARY_EXCLUDED_DETAIL_KEYS: frozenset[str] = frozenset(
    (*WORKOUT_TEMPLATE_DETAIL_KEYS, *WORKOUT_BENCHMARK_DETAIL_KEYS)
)


class WorkoutTemplateFieldsMap(TypedDict):
    """Toggle map for built-in workout template fields on a custom Activity Type."""

    sets: bool
    reps: bool
    duration_seconds: bool
    side: bool
    memo: bool

_WORKOUT_SET_ALLOWED_KEYS = frozenset({"weight_kg", "reps"})


def normalize_string_options(raw_options: list[Any] | tuple[str, ...]) -> list[str]:
    """Trim, drop blanks, and deduplicate string options while preserving order."""
    cleaned: list[str] = []
    seen: set[str] = set()
    for item in raw_options:
        if not isinstance(item, str):
            raise TypeError("Options must be strings")
        s = item.strip()
        if s and s not in seen:
            cleaned.append(s)
            seen.add(s)
    return cleaned


def _validate_finite_number(
    raw: Any,
    label: str,
    *,
    integer_only: bool = False,
    min_value: float | None = None,
    max_value: float | None = None,
) -> int | float:
    if isinstance(raw, bool) or not isinstance(raw, (int, float)) or not math.isfinite(raw):
        raise ValueError(f"{label} must be a finite number")
    val: int | float = raw
    if integer_only and isinstance(raw, float):
        if not raw.is_integer():
            raise ValueError(f"{label} must be an integer")
        val = int(raw)
    if min_value is not None and val < min_value:
        raise ValueError(f"{label} must be >= {min_value}")
    if max_value is not None and val > max_value:
        raise ValueError(f"{label} must be <= {max_value}")
    return val


def _validate_workout_sets(raw: Any, label: str) -> list[dict[str, int | float]]:
    if not isinstance(raw, list) or not raw:
        raise ValueError(f"{label} must be a non-empty list")

    normalized_sets: list[dict[str, int | float]] = []
    for idx, item in enumerate(raw, start=1):
        if not isinstance(item, dict):
            raise TypeError(f"{label}[{idx}] must be an object")
        unknown = set(item.keys()) - _WORKOUT_SET_ALLOWED_KEYS
        if unknown:
            raise ValueError(f"{label}[{idx}] has unknown fields: {sorted(unknown)}")

        raw_reps = item.get("reps")
        if raw_reps is None:
            raise ValueError(f"{label}[{idx}].reps is required")
        reps = int(_validate_finite_number(raw_reps, f"{label}[{idx}].reps", integer_only=True, min_value=1))

        normalized_item: dict[str, int | float] = {"reps": reps}
        raw_weight = item.get("weight_kg")
        if raw_weight is not None:
            normalized_item["weight_kg"] = _validate_finite_number(
                raw_weight, f"{label}[{idx}].weight_kg", min_value=0
            )
        normalized_sets.append(normalized_item)
    return normalized_sets


def _normalize_memo(memo: str | None) -> str | None:
    normalized = memo.strip() if memo is not None else None
    return None if normalized == "" else normalized


@dataclass(frozen=True)
class FieldSpec:
    """Unified field specification for built-in and custom Activity Types."""

    key: str
    label: str
    field_type: FieldKind
    required: bool = False
    integer_only: bool = False
    min_value: float | None = None
    max_value: float | None = None
    max_length: int | None = None
    options: tuple[str, ...] = ()
    allow_option_override: bool = False

    def _validate_number_bounds(self, value: float) -> None:
        if self.min_value is not None and value < self.min_value:
            raise ValueError(f"{self.label} must be >= {self.min_value}")
        if self.max_value is not None and value > self.max_value:
            raise ValueError(f"{self.label} must be <= {self.max_value}")

    def validate_entry_value(self, raw: Any) -> Any:
        """Validate and normalize a single Entry detail value against this field spec."""
        if self.field_type == "text":
            if not isinstance(raw, str):
                raise ValueError(f"{self.label} must be a string")
            stripped = raw.strip()
            if not stripped:
                return None
            if self.max_length is not None and len(stripped) > self.max_length:
                raise ValueError(f"{self.label} must be at most {self.max_length} characters")
            return stripped

        if self.field_type == "number":
            return _validate_finite_number(
                raw,
                self.label,
                integer_only=self.integer_only,
                min_value=self.min_value,
                max_value=self.max_value,
            )

        if self.field_type == "workout_sets":
            return _validate_workout_sets(raw, self.label)

        if self.field_type == "select":
            if not isinstance(raw, str):
                raise ValueError(f"{self.label} must be a string")
            if raw not in self.options:
                raise ValueError(f"{self.label} must be one of {list(self.options)}")
            return raw

        if self.field_type == "multi_select":
            if isinstance(raw, str):
                stripped = raw.strip()
                return [stripped] if stripped else None
            if not isinstance(raw, list):
                raise ValueError(f"{self.label} must be a list of strings or a string")
            try:
                return normalize_string_options(raw) or None
            except TypeError as exc:
                raise TypeError(f"{self.label} items must be strings") from exc

        if self.field_type == "boolean":
            if not isinstance(raw, bool):
                raise ValueError(f"{self.label} must be a boolean")
            return raw

        raise ValueError(f"Unsupported field type: {self.field_type}")

    def validate_preset_value(self, raw_value: str) -> str:
        """Validate and normalize a preset string value against this field's constraints."""
        stripped = raw_value.strip()
        if not stripped:
            raise ValueError(f"{self.label} preset value must not be blank")

        if self.field_type == "text":
            if self.max_length is not None and len(stripped) > self.max_length:
                raise ValueError(f"{self.label} must be at most {self.max_length} characters")
            return stripped

        if self.field_type == "number":
            if self.integer_only:
                try:
                    num = int(stripped)
                except ValueError as exc:
                    raise ValueError(f"{self.label} must be an integer") from exc
                self._validate_number_bounds(num)
                return str(num)

            try:
                num_f = float(stripped)
            except ValueError as exc:
                raise ValueError(f"{self.label} must be a finite number") from exc
            if not math.isfinite(num_f):
                raise ValueError(f"{self.label} must be a finite number")
            self._validate_number_bounds(num_f)
            return stripped

        raise ValueError(f"Unsupported preset field type: {self.field_type}")


_MEMO_PRESET_FIELD = FieldSpec(key="memo", label="memo", field_type="text")


@dataclass(frozen=True)
class ActivityTypeSpec:
    """Compiled specification for a built-in or custom Activity Type."""

    fields: tuple[FieldSpec, ...]

    def supported_preset_fields(self) -> dict[str, FieldSpec]:
        """Return mapping of field_key -> FieldSpec for preset-capable fields."""
        supported: dict[str, FieldSpec] = {"memo": _MEMO_PRESET_FIELD}
        for field in self.fields:
            if field.field_type in ("text", "number"):
                supported[field.key] = field
        return supported

    def validate_preset_value(self, field_key: str, raw_value: str) -> str:
        """Validate and normalize a preset value for the given field_key."""
        field = self.supported_preset_fields().get(field_key)
        if field is None:
            raise ValueError(f"Unsupported field_key for this Activity Type: {field_key}")
        return field.validate_preset_value(raw_value)

    def allowed_select_filters(self) -> dict[str, frozenset[str]]:
        """Return allowed select filter keys and option sets derived from this spec."""
        allowed: dict[str, frozenset[str]] = {}
        for field in self.fields:
            if field.field_type in ("select", "multi_select") and field.options:
                allowed[field.key] = frozenset(field.options)
        return allowed

    def overridable_option_field_keys(self) -> frozenset[str]:
        """Return core field keys that support per-Tracker option overrides."""
        return frozenset(field.key for field in self.fields if field.allow_option_override)

    def allowed_text_filters(self) -> dict[str, int | None]:
        """Return allowed text filter keys and optional max_length derived from this spec."""
        return {
            field.key: field.max_length
            for field in self.fields
            if field.field_type == "text"
        }

    def allowed_subtype_color_keys(self) -> frozenset[str]:
        """Return allowed subtype color keys (single-select options) derived from this spec."""
        keys: set[str] = set()
        for field in self.fields:
            if field.field_type == "select" and field.options:
                keys.update(field.options)
        return frozenset(keys)

    def validate_entry_payload(
        self,
        details: dict[str, Any],
        memo: str | None,
        *,
        allow_benchmark_metadata: bool = False,
    ) -> tuple[dict[str, Any], str | None]:
        """Validate and normalize Entry details and memo."""
        if not isinstance(details, dict):
            raise TypeError("details must be an object")

        fields_by_key = {field.key: field for field in self.fields}
        has_benchmark_flag = "is_benchmark" in details
        benchmark_meta: dict[str, Any] = {}
        remaining_details = details
        if has_benchmark_flag:
            if not allow_benchmark_metadata:
                raise ValueError("Benchmark metadata is only allowed for workout entries")
            if details["is_benchmark"] is not True:
                raise ValueError("is_benchmark must be true")
            benchmark_meta = _extract_benchmark_metadata(details)
            remaining_details = {
                k: v
                for k, v in details.items()
                if k != "is_benchmark" and (
                    k not in _WORKOUT_BENCHMARK_VALUE_KEYS or k in fields_by_key
                )
            }

        unknown_keys = set(remaining_details.keys()) - set(fields_by_key.keys())
        if unknown_keys:
            raise ValueError(f"Unknown detail fields: {sorted(unknown_keys)}")

        normalized: dict[str, Any] = {}
        for field in self.fields:
            raw = remaining_details.get(field.key)
            validated = None if raw is None else field.validate_entry_value(raw)
            if validated is None:
                if field.required:
                    raise ValueError(f"{field.label} is required")
                continue
            normalized[field.key] = validated

        normalized.update(benchmark_meta)
        return normalized, _normalize_memo(memo)

    def filter_entry_details(self, details: dict[str, Any]) -> dict[str, Any]:
        """Filter and normalize historical details against this spec, dropping invalid or removed fields."""
        if not isinstance(details, dict):
            return {}

        filtered: dict[str, Any] = {}
        for field in self.fields:
            raw = details.get(field.key)
            if raw is None:
                continue
            try:
                validated = field.validate_entry_value(raw)
            except (ValueError, TypeError):
                continue
            if validated is not None:
                filtered[field.key] = validated

        if details.get("is_benchmark") is True:
            try:
                filtered.update(_extract_benchmark_metadata(details))
            except (ValueError, TypeError):
                pass
        return filtered


BUILTIN_BABYCARE_SPECS: dict[str, ActivityTypeSpec] = {
    "sleep": ActivityTypeSpec(
        fields=(
            FieldSpec(
                key="sleep_type",
                label="sleep_type",
                field_type="select",
                required=True,
                options=("낮잠", "밤잠"),
            ),
        )
    ),
    "breastfeeding": ActivityTypeSpec(
        fields=(
            FieldSpec(
                key="side",
                label="side",
                field_type="select",
                required=True,
                options=("좌", "우"),
            ),
        )
    ),
    "formula": ActivityTypeSpec(
        fields=(
            FieldSpec(
                key="amount_ml",
                label="amount_ml",
                field_type="number",
                integer_only=True,
                min_value=1,
                max_value=2000,
            ),
        )
    ),
    "baby_food": ActivityTypeSpec(
        fields=(
            FieldSpec(key="menu", label="menu", field_type="text", max_length=120),
            FieldSpec(
                key="amount_g",
                label="amount_g",
                field_type="number",
                integer_only=True,
                min_value=1,
                max_value=2000,
            ),
        )
    ),
    "diaper": ActivityTypeSpec(
        fields=(
            FieldSpec(
                key="diaper_type",
                label="diaper_type",
                field_type="select",
                required=True,
                options=("소변", "대변", "혼합"),
            ),
        )
    ),
    "medication": ActivityTypeSpec(
        fields=(
            FieldSpec(key="medicine_name", label="medicine_name", field_type="text", max_length=120),
            FieldSpec(key="dosage", label="dosage", field_type="text", max_length=120),
            FieldSpec(
                key="temperature_c",
                label="temperature_c",
                field_type="number",
                min_value=30.0,
                max_value=45.0,
            ),
        )
    ),
    "hospital": ActivityTypeSpec(
        fields=(
            FieldSpec(key="hospital_name", label="hospital_name", field_type="text", max_length=120),
            FieldSpec(key="diagnosis", label="diagnosis", field_type="text", max_length=500),
            FieldSpec(
                key="temperature_c",
                label="temperature_c",
                field_type="number",
                min_value=30.0,
                max_value=45.0,
            ),
        )
    ),
    "bath": ActivityTypeSpec(
        fields=(
            FieldSpec(
                key="bath_type",
                label="bath_type",
                field_type="select",
                required=True,
                options=("물목욕", "거품목욕"),
            ),
        )
    ),
    "memo": ActivityTypeSpec(fields=()),
}

WorkoutBenchmarkUnit = Literal["회", "kg", "초", "분", "km", "m"]
BENCHMARK_UNITS: tuple[str, ...] = get_args(WorkoutBenchmarkUnit)

_BENCHMARK_METRIC_FIELD = FieldSpec(
    key="metric_value",
    label="metric_value",
    field_type="number",
    required=True,
    min_value=0,
)
_BENCHMARK_UNIT_FIELD = FieldSpec(
    key="unit",
    label="unit",
    field_type="select",
    required=True,
    options=BENCHMARK_UNITS,
)


def _extract_benchmark_metadata(details: dict[str, Any]) -> dict[str, Any]:
    metric_val = _BENCHMARK_METRIC_FIELD.validate_entry_value(details.get("metric_value"))
    if metric_val is None:
        raise ValueError("metric_value is required for benchmark entries")
    unit_val = _BENCHMARK_UNIT_FIELD.validate_entry_value(details.get("unit"))
    if unit_val is None:
        raise ValueError("unit is required for benchmark entries")
    return {
        "is_benchmark": True,
        "metric_value": metric_val,
        "unit": unit_val,
    }

BUILTIN_WORKOUT_SPECS: dict[str, ActivityTypeSpec] = {
    "benchmark": ActivityTypeSpec(
        fields=(
            FieldSpec(
                key="exercise_name",
                label="exercise_name",
                field_type="text",
                required=True,
                max_length=120,
            ),
            FieldSpec(
                key="metric_value",
                label="metric_value",
                field_type="number",
                required=True,
                min_value=0,
            ),
            FieldSpec(
                key="unit",
                label="unit",
                field_type="select",
                required=True,
                options=("회", "kg", "초", "분", "km", "m"),
            ),
        )
    ),
}

BUILTIN_DIET_SPECS: dict[str, ActivityTypeSpec] = {
    "meal": ActivityTypeSpec(
        fields=(
            FieldSpec(
                key="meal_type",
                label="meal_type",
                field_type="select",
                required=True,
                options=("아침", "점심", "저녁", "야식"),
            ),
            FieldSpec(
                key="menu",
                label="menu",
                field_type="text",
                required=False,
                max_length=120,
            ),
            FieldSpec(
                key="calories_kcal",
                label="calories_kcal",
                field_type="number",
                required=False,
                integer_only=True,
                min_value=0,
            ),
        )
    ),
    "snack": ActivityTypeSpec(
        fields=(
            FieldSpec(
                key="menu",
                label="menu",
                field_type="text",
                required=False,
                max_length=120,
            ),
            FieldSpec(
                key="calories_kcal",
                label="calories_kcal",
                field_type="number",
                required=False,
                integer_only=True,
                min_value=0,
            ),
        )
    ),
    "alcohol": ActivityTypeSpec(
        fields=(
            FieldSpec(
                key="drink_type",
                label="drink_type",
                field_type="multi_select",
                required=False,
                options=("맥주", "소주", "와인", "위스키", "기타"),
                allow_option_override=True,
            ),
            FieldSpec(
                key="amount",
                label="amount",
                field_type="text",
                required=False,
                max_length=120,
            ),
            FieldSpec(
                key="calories_kcal",
                label="calories_kcal",
                field_type="number",
                required=False,
                integer_only=True,
                min_value=0,
            ),
        )
    ),
}

BUILTIN_SPECS: dict[str, ActivityTypeSpec] = {
    **BUILTIN_BABYCARE_SPECS,
    **BUILTIN_WORKOUT_SPECS,
    **BUILTIN_DIET_SPECS,
}


def _build_template_fields(
    template_fields: WorkoutTemplateFieldsMap | dict[str, bool] | None,
) -> list[FieldSpec]:
    if not isinstance(template_fields, dict):
        return []
    fields: list[FieldSpec] = []
    if template_fields.get("sets") is True:
        fields.append(
            FieldSpec(
                key="sets",
                label="sets",
                field_type="workout_sets",
                required=False,
            )
        )
    if template_fields.get("reps") is True:
        fields.append(
            FieldSpec(
                key="reps",
                label="reps",
                field_type="number",
                required=False,
                integer_only=True,
                min_value=1,
            )
        )
    if template_fields.get("duration_seconds") is True:
        fields.append(
            FieldSpec(
                key="duration_seconds",
                label="duration_seconds",
                field_type="number",
                required=False,
                integer_only=True,
                min_value=1,
            )
        )
    if template_fields.get("side") is True:
        fields.append(
            FieldSpec(
                key="side",
                label="side",
                field_type="select",
                required=False,
                options=("좌", "우"),
            )
        )
    return fields


def _build_custom_spec(
    field_schema: list[dict[str, Any]] | dict[str, Any] | None,
    template_fields: WorkoutTemplateFieldsMap | dict[str, bool] | None = None,
) -> ActivityTypeSpec:
    fields: list[FieldSpec] = _build_template_fields(template_fields)
    if isinstance(field_schema, list):
        for raw_field in field_schema:
            if not isinstance(raw_field, dict):
                continue
            key = raw_field.get("key")
            ftype = raw_field.get("type")
            if not isinstance(key, str) or ftype not in ("text", "number", "select", "boolean"):
                continue
            label = raw_field.get("label")
            label_str = label if isinstance(label, str) and label else key
            raw_options = raw_field.get("options")
            options = (
                tuple(opt for opt in raw_options if isinstance(opt, str))
                if ftype == "select" and isinstance(raw_options, list)
                else ()
            )
            fields.append(
                FieldSpec(
                    key=key,
                    label=label_str,
                    field_type=ftype,
                    required=False,  # Custom Activity Types use relaxed required validation on Entry
                    options=options,
                )
            )
    return ActivityTypeSpec(fields=tuple(fields))


def get_builtin_core_field_keys(code: str) -> frozenset[str]:
    """Return core field keys defined for a built-in Activity Type code."""
    spec = BUILTIN_SPECS.get(code)
    if spec is None:
        return frozenset()
    return frozenset(field.key for field in spec.fields)


def extract_extra_details(code: str, details: dict[str, Any]) -> dict[str, Any]:
    """Return non-empty detail entries whose keys are not core built-in fields."""
    core_keys = get_builtin_core_field_keys(code)
    return {
        key: val
        for key, val in details.items()
        if key not in core_keys and val is not None and val != ""
    }


def get_activity_type_spec(
    source_type: str,
    code: str,
    field_schema: list[dict[str, Any]] | dict[str, Any] | None,
    template_fields: WorkoutTemplateFieldsMap | dict[str, bool] | None = None,
    core_field_options: dict[str, list[str]] | None = None,
) -> ActivityTypeSpec:
    """Resolve an ActivityTypeSpec from source_type, code, and optional custom/extra field_schema."""
    if source_type == "custom":
        return _build_custom_spec(field_schema, template_fields=template_fields)
    spec = BUILTIN_SPECS.get(code)
    if spec is None:
        raise ValueError(f"Unsupported built-in Activity Type: {code}")
    fields = spec.fields
    if core_field_options:
        fields = tuple(
            FieldSpec(
                key=field.key,
                label=field.label,
                field_type=field.field_type,
                required=field.required,
                integer_only=field.integer_only,
                min_value=field.min_value,
                max_value=field.max_value,
                max_length=field.max_length,
                options=tuple(core_field_options[field.key]),
                allow_option_override=field.allow_option_override,
            )
            if field.allow_option_override and field.key in core_field_options
            else field
            for field in fields
        )
    if field_schema:
        extra_spec = _build_custom_spec(field_schema)
        if extra_spec.fields:
            return ActivityTypeSpec(fields=fields + extra_spec.fields)
    return ActivityTypeSpec(fields=fields) if fields is not spec.fields else spec


def resolve_activity_type_spec(activity_type: Any) -> ActivityTypeSpec:
    """Resolve an ActivityTypeSpec from an ActivityType ORM instance or compatible object."""
    return get_activity_type_spec(
        activity_type.source_type,
        activity_type.code,
        activity_type.field_schema,
        template_fields=getattr(activity_type, "template_fields", None),
        core_field_options=getattr(activity_type, "core_field_options", None),
    )
