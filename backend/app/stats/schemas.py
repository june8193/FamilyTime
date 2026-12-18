from datetime import date
from typing import Literal

from pydantic import BaseModel

RoutineBlockKind = Literal[
    "night_sleep",
    "nap_sleep",
    "formula",
    "breastfeeding",
    "baby_food",
    "diaper",
]


class StatsKpiSummary(BaseModel):
    """Aggregated KPI metrics for the selected date range."""

    avg_daily_sleep_minutes: int
    avg_night_sleep_minutes: int
    avg_nap_sleep_minutes: int
    avg_night_bedtime: str | None
    avg_night_waketime: str | None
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


class TrackerStatsResponse(BaseModel):
    """Complete babycare statistics payload for a Tracker and date range."""

    tracker_id: int
    start_date: date
    end_date: date
    days: int
    kpi: StatsKpiSummary
    daily: list[DailyStatsItem]
    routine_days: list[RoutineDayItem]


AiCopyPreset = Literal["today", "last_24h", "last_3d", "last_7d", "custom"]


class AiCopyResponse(BaseModel):
    """Structured Markdown summary for external AI consultation."""

    tracker_id: int
    preset: AiCopyPreset
    start_at: str
    end_at: str
    markdown: str
