from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, Field

StatsCategory = Literal["babycare", "workout", "diet", "general"]

RoutineBlockKind = Literal[
    "night_sleep",
    "nap_sleep",
    "formula",
    "breastfeeding",
    "baby_food",
    "diaper",
]


class SleepKpiFields(BaseModel):
    """Shared average sleep duration and night bedtime/waketime KPI fields."""

    avg_daily_sleep_minutes: int = 0
    avg_night_sleep_minutes: int = 0
    avg_nap_sleep_minutes: int = 0
    avg_night_bedtime: str | None = None
    avg_night_waketime: str | None = None


class StatsKpiSummary(SleepKpiFields):
    """Aggregated KPI metrics for the selected date range."""

    avg_meal_interval_minutes: int | None
    avg_daily_formula_ml: int
    total_formula_ml: int
    total_meal_count: int
    total_diaper_count: int


class DailyStatsItem(BaseModel):
    """Per-day aggregated babycare statistics."""

    date: str
    label: str
    night_sleep_minutes: int
    nap_sleep_minutes: int
    total_sleep_minutes: int
    formula_ml: int
    formula_count: int
    breastfeeding_count: int
    breastfeeding_minutes: int
    baby_food_count: int
    meal_count: int
    diaper_pee_count: int
    diaper_poop_count: int
    diaper_mixed_count: int
    diaper_total_count: int


class RoutineBlockItem(BaseModel):
    """Single activity block or point entry within a 24-hour day."""

    kind: RoutineBlockKind
    label: str
    start_minute: int
    end_minute: int
    is_point: bool
    subtype: str | None = None


class RoutineDayItem(BaseModel):
    """24-hour routine blocks for one calendar day."""

    date: str
    label: str
    blocks: list[RoutineBlockItem]


class WorkoutKpiSummary(BaseModel):
    """Aggregated KPI metrics for a workout Tracker over the selected date range."""

    active_days: int
    streak_days: int = 0
    weekly_frequency: float
    total_workouts: int
    total_sets: int
    total_volume_kg: float


class WorkoutWeeklyItem(BaseModel):
    """Per-week workout frequency and load summary."""

    week_start: str
    label: str
    active_days: int
    workout_count: int
    total_sets: int
    total_volume_kg: float


class ActivityStatsRef(BaseModel):
    """Shared Activity Type identity and color metadata for stats items."""

    activity_type_id: int
    code: str
    name: str
    color: str | None = None


class WorkoutActivityRef(ActivityStatsRef):
    """Shared activity identity and color metadata for workout stats items."""


class WorkoutDayActivityItem(WorkoutActivityRef):
    """Per-activity summary dot/badge for a single calendar day."""

    count: int


class WorkoutDayEntryItem(WorkoutActivityRef):
    """Serialized workout Entry belonging to a single calendar day."""

    id: int
    started_at: str
    ended_at: str
    duration_minutes: int
    details: dict[str, Any] = Field(default_factory=dict)
    memo: str | None = None


class WorkoutDailyItem(BaseModel):
    """Per-day aggregated workout statistics."""

    date: str
    label: str
    workout_count: int
    total_sets: int
    total_volume_kg: float
    activities: list[WorkoutDayActivityItem] = Field(default_factory=list)
    entries: list[WorkoutDayEntryItem] = Field(default_factory=list)


class WorkoutActivitySummaryItem(WorkoutActivityRef):
    """Period summary for a single workout Activity Type (built-in or custom)."""

    count: int
    total_sets: int
    total_reps: int
    total_volume_kg: float
    total_duration_minutes: int
    share_pct: float


class WorkoutMuscleGroupSummaryItem(BaseModel):
    """Period summary for a WorkoutMuscleGroup (or unassigned bucket)."""

    muscle_group_id: int | None = None
    name: str
    color: str | None = None
    workout_count: int
    total_sets: int
    total_volume_kg: float
    share_pct: float


class WorkoutBenchmarkItem(BaseModel):
    """All-time PR and latest measurement summary for a (exercise_name, unit) pair."""

    exercise_name: str
    unit: str
    best_value: float
    best_date: str
    latest_value: float
    latest_date: str
    previous_value: float | None = None
    delta: float | None = None
    test_count: int


class WorkoutStatsPayload(BaseModel):
    """Complete workout statistics payload."""

    kpi: WorkoutKpiSummary
    weekly: list[WorkoutWeeklyItem]
    daily: list[WorkoutDailyItem]
    by_activity_type: list[WorkoutActivitySummaryItem] = Field(default_factory=list)
    by_muscle_group: list[WorkoutMuscleGroupSummaryItem] = Field(default_factory=list)
    benchmarks: list[WorkoutBenchmarkItem] = Field(default_factory=list)


class GeneralKpiSummary(BaseModel):
    """Aggregated KPI metrics for a general Tracker over the selected date range."""

    total_entries: int
    active_days: int
    weekly_active_days: float
    total_duration_minutes: int


class GeneralActivityTypeItem(BaseModel):
    """Entry count and tracked duration distribution for a single Activity Type."""

    code: str
    name: str
    count: int
    total_duration_minutes: int
    share_pct: float


class GeneralDailyItem(BaseModel):
    """Per-day aggregated general tracker statistics."""

    date: str
    label: str
    entry_count: int
    duration_minutes: int


class GeneralWeeklyItem(BaseModel):
    """Per-week active days, entry count, and duration summary."""

    week_start: str
    label: str
    active_days: int
    entry_count: int
    duration_minutes: int


class GeneralStatsPayload(BaseModel):
    """Complete general tracker statistics payload."""

    kpi: GeneralKpiSummary
    by_activity_type: list[GeneralActivityTypeItem]
    weekly: list[GeneralWeeklyItem]
    daily: list[GeneralDailyItem]


class DietKpiSummary(SleepKpiFields):
    """Aggregated KPI metrics for a diet Tracker over the selected date range."""

    active_days: int
    total_meals: int
    total_snacks: int
    total_calories_kcal: int
    calorie_recorded_days: int
    avg_recorded_day_calories_kcal: int | None
    alcohol_days: int
    alcohol_count: int
    this_week_alcohol_days: int
    this_week_alcohol_count: int
    this_month_alcohol_days: int
    this_month_alcohol_count: int
    total_sleep_minutes: int = 0
    total_night_sleep_minutes: int = 0
    total_nap_sleep_minutes: int = 0
    sleep_days: int = 0


class DietWeeklyItem(BaseModel):
    """Per-week drinking days and entry count summary."""

    week_start: str
    label: str
    alcohol_days: int
    alcohol_count: int


class DietMonthlyAlcoholItem(BaseModel):
    """Per-month drinking days and entry count summary for the last 6 months."""

    month: str
    label: str
    alcohol_days: int
    alcohol_count: int


class DietDayEntryItem(ActivityStatsRef):
    """Serialized diet Entry belonging to a single calendar day."""

    id: int
    started_at: str
    ended_at: str
    details: dict[str, Any] = Field(default_factory=dict)
    memo: str | None = None


class DietSleepSegmentItem(BaseModel):
    """Midnight-split sleep segment belonging to a single local calendar day."""

    sleep_type: Literal["밤잠", "낮잠"]
    name: str = "수면"
    start_minute: int
    end_minute: int
    duration_minutes: int
    memo: str | None = None


class DietDailyItem(BaseModel):
    """Per-day aggregated diet statistics."""

    date: str
    label: str
    meal_count: int
    snack_count: int
    calories_kcal: int
    has_calories: bool
    alcohol_count: int
    alcohol_day: bool
    night_sleep_minutes: int = 0
    nap_sleep_minutes: int = 0
    sleep_segments: list[DietSleepSegmentItem] = Field(default_factory=list)
    entries: list[DietDayEntryItem] = Field(default_factory=list)


class DietMealTypeItem(BaseModel):
    """Meal count distribution by meal_type."""

    meal_type: str
    count: int
    share_pct: float


class DietStatsPayload(BaseModel):
    """Complete diet tracker statistics payload."""

    kpi: DietKpiSummary
    weekly: list[DietWeeklyItem]
    monthly_alcohol: list[DietMonthlyAlcoholItem]
    daily: list[DietDailyItem]
    meal_types: list[DietMealTypeItem]


class TrackerStatsResponse(BaseModel):
    """Complete category-aware statistics payload for a Tracker and date range."""

    tracker_id: int
    category: StatsCategory = "babycare"
    start_date: date
    end_date: date
    days: int
    kpi: StatsKpiSummary | None = None
    daily: list[DailyStatsItem] = Field(default_factory=list)
    routine_days: list[RoutineDayItem] = Field(default_factory=list)
    workout: WorkoutStatsPayload | None = None
    diet: DietStatsPayload | None = None
    general: GeneralStatsPayload | None = None


AiCopyPreset = Literal["today", "last_24h", "last_3d", "last_7d", "custom"]


class AiCopyResponse(BaseModel):
    """Structured Markdown summary for external AI consultation."""

    tracker_id: int
    preset: AiCopyPreset
    start_at: str
    end_at: str
    markdown: str
