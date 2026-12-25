from datetime import UTC, date, datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def utcnow() -> datetime:
    """Return current UTC datetime."""
    return datetime.now(UTC)


def ensure_utc(dt: datetime) -> datetime:
    """Normalize naive SQLite datetimes to timezone-aware UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


class Member(Base):
    """Whitelisted family Member."""

    __tablename__ = "members"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_system_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_initial_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    sessions: Mapped[list["AuthSession"]] = relationship(
        back_populates="member", cascade="all, delete-orphan"
    )
    api_keys: Mapped[list["MemberApiKey"]] = relationship(
        back_populates="member", cascade="all, delete-orphan"
    )
    oauth_grants: Mapped[list["OAuthGrant"]] = relationship(
        back_populates="member", cascade="all, delete-orphan"
    )


class AuthSession(Base):
    """Opaque server-side sliding session stored in SQLite."""

    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    member_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="CASCADE"), index=True, nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    member: Mapped[Member] = relationship(back_populates="sessions")


class MemberApiKey(Base):
    """Per-Member API key for /mcp Bearer authentication (SHA-256 hashed)."""

    __tablename__ = "member_api_keys"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    member_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    key_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    key_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    member: Mapped[Member] = relationship(back_populates="api_keys")


class AuthAccessLog(Base):
    """Audit log of unauthorized or inactive Google login attempts."""

    __tablename__ = "auth_access_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    attempted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    ip_address: Mapped[str] = mapped_column(String(64), nullable=False)


class TrackerRole(StrEnum):
    """Access and editing role granted to a Member on a Tracker."""

    OWNER = "Owner"
    EDITOR = "Editor"
    VIEWER = "Viewer"


class TrackerCategory(StrEnum):
    """Supported domain categories for a Tracker."""

    BABYCARE = "babycare"
    WORKOUT = "workout"
    DIET = "diet"
    GENERAL = "general"


DEFAULT_NIGHT_SLEEP_START = "18:00"
DEFAULT_NIGHT_SLEEP_END = "05:00"
DEFAULT_DIET_NIGHT_SLEEP_START = "21:00"
DEFAULT_DIET_NIGHT_SLEEP_END = "06:00"


def default_night_sleep_window(category: TrackerCategory | str) -> tuple[str, str]:
    """Return default (night_sleep_start, night_sleep_end) for a Tracker category."""
    raw = category.value if isinstance(category, TrackerCategory) else category
    if raw == TrackerCategory.DIET.value:
        return (DEFAULT_DIET_NIGHT_SLEEP_START, DEFAULT_DIET_NIGHT_SLEEP_END)
    return (DEFAULT_NIGHT_SLEEP_START, DEFAULT_NIGHT_SLEEP_END)


def _default_night_sleep_start(context: Any) -> str:
    category = context.get_current_parameters().get("category", "")
    return default_night_sleep_window(category)[0]


def _default_night_sleep_end(context: Any) -> str:
    category = context.get_current_parameters().get("category", "")
    return default_night_sleep_window(category)[1]


class Tracker(Base):
    """Independent Tracker (트래커) for a Category."""

    __tablename__ = "trackers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    category: Mapped[str] = mapped_column(String(50), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    birth_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    night_sleep_start: Mapped[str] = mapped_column(
        String(5),
        default=_default_night_sleep_start,
        server_default=text(f"'{DEFAULT_NIGHT_SLEEP_START}'"),
        nullable=False,
    )
    night_sleep_end: Mapped[str] = mapped_column(
        String(5),
        default=_default_night_sleep_end,
        server_default=text(f"'{DEFAULT_NIGHT_SLEEP_END}'"),
        nullable=False,
    )
    elapsed_summary_keys: Mapped[list[str] | None] = mapped_column(
        JSON, default=None, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    memberships: Mapped[list["TrackerMembership"]] = relationship(
        back_populates="tracker", cascade="all, delete-orphan"
    )
    activity_types: Mapped[list["ActivityType"]] = relationship(
        back_populates="tracker", cascade="all, delete-orphan"
    )
    notices: Mapped[list["TrackerNotice"]] = relationship(
        back_populates="tracker", cascade="all, delete-orphan"
    )
    workout_routines: Mapped[list["WorkoutRoutine"]] = relationship(
        back_populates="tracker", cascade="all, delete-orphan"
    )
    workout_muscle_groups: Mapped[list["WorkoutMuscleGroup"]] = relationship(
        back_populates="tracker",
        cascade="all, delete-orphan",
        order_by="(WorkoutMuscleGroup.display_order.asc(), WorkoutMuscleGroup.id.asc())",
    )


class TrackerMembership(Base):
    """Per-Tracker role assignment (Owner, Editor, Viewer) for a Member."""

    __tablename__ = "tracker_memberships"
    __table_args__ = (
        UniqueConstraint("tracker_id", "member_id", name="uq_tracker_memberships_tracker_member"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracker_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trackers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    member_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="CASCADE"), index=True, nullable=False
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracker: Mapped[Tracker] = relationship(back_populates="memberships")
    member: Mapped[Member] = relationship()


ActivityFilters = dict[str, dict[str, list[str]]]


class ActivityType(Base):
    """Built-in or custom Activity Type within a Category or Tracker."""

    __tablename__ = "activity_types"
    __table_args__ = (
        Index(
            "uq_activity_types_builtin_category_code",
            "category",
            "code",
            unique=True,
            sqlite_where=text("tracker_id IS NULL"),
        ),
        Index(
            "uq_activity_types_tracker_code",
            "tracker_id",
            "code",
            unique=True,
            sqlite_where=text("tracker_id IS NOT NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracker_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("trackers.id", ondelete="CASCADE"), index=True, nullable=True
    )
    category: Mapped[str] = mapped_column(String(50), nullable=False)
    code: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    source_type: Mapped[str] = mapped_column(String(20), nullable=False)
    supports_timer: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=text("1"), nullable=False
    )
    copy_previous_entry: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("0"), nullable=False
    )
    standalone: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("0"), nullable=False
    )
    template_fields: Mapped[dict[str, bool] | None] = mapped_column(JSON, nullable=True)
    display_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    color: Mapped[str | None] = mapped_column(String(32), nullable=True)
    muscle_group_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("workout_muscle_groups.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    field_schema: Mapped[dict[str, Any] | list[dict[str, Any]] | None] = mapped_column(
        JSON, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracker: Mapped[Tracker | None] = relationship(back_populates="activity_types")
    muscle_group: Mapped["WorkoutMuscleGroup | None"] = relationship()


class Entry(Base):
    """Single Entry (기록) belonging to a Tracker."""

    __tablename__ = "entries"
    __table_args__ = (
        Index(
            "uq_entries_active_timer_per_tracker_type",
            "tracker_id",
            "activity_type_id",
            unique=True,
            sqlite_where=text("ended_at IS NULL AND deleted_at IS NULL"),
        ),
        Index(
            "ix_entries_tracker_deleted_started",
            "tracker_id",
            "deleted_at",
            "started_at",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracker_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trackers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    activity_type_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("activity_types.id", ondelete="CASCADE"), index=True, nullable=False
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    memo: Mapped[str | None] = mapped_column(Text, nullable=True)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    updated_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracker: Mapped[Tracker] = relationship()
    activity_type: Mapped[ActivityType] = relationship()


class EntryFieldPreset(Base):
    """Shared field-level quick-entry preset scoped to Tracker x ActivityType x field_key."""

    __tablename__ = "entry_field_presets"
    __table_args__ = (
        UniqueConstraint(
            "tracker_id",
            "activity_type_id",
            "field_key",
            "value",
            name="uq_entry_field_presets_tracker_type_field_value",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracker_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trackers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    activity_type_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("activity_types.id", ondelete="CASCADE"), index=True, nullable=False
    )
    field_key: Mapped[str] = mapped_column(String(64), nullable=False)
    value: Mapped[str] = mapped_column(String(120), nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracker: Mapped[Tracker] = relationship()
    activity_type: Mapped[ActivityType] = relationship()


class RoutineRule(Base):
    """Per-Tracker routine guidance or restriction rule."""

    __tablename__ = "routine_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracker_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trackers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    intent: Mapped[str] = mapped_column(String(20), nullable=False)
    rule_type: Mapped[str] = mapped_column(String(20), nullable=False)
    source_activity_type_ids: Mapped[list[int]] = mapped_column(JSON, default=list, nullable=False)
    source_activity_filters: Mapped[ActivityFilters] = mapped_column(
        JSON, default=dict, server_default=text("'{}'"), nullable=False
    )
    target_activity_type_ids: Mapped[list[int]] = mapped_column(JSON, default=list, nullable=False)
    target_activity_filters: Mapped[ActivityFilters] = mapped_column(
        JSON, default=dict, server_default=text("'{}'"), nullable=False
    )
    target_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    anchor: Mapped[str | None] = mapped_column(String(20), nullable=True)
    min_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    active_window_start: Mapped[str | None] = mapped_column(String(5), nullable=True)
    active_window_end: Mapped[str | None] = mapped_column(String(5), nullable=True)
    daily_start: Mapped[str | None] = mapped_column(String(5), nullable=True)
    daily_end: Mapped[str | None] = mapped_column(String(5), nullable=True)
    max_consecutive_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rest_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    target_unit: Mapped[str | None] = mapped_column(String(20), nullable=True)
    activated_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    dismissed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    message: Mapped[str | None] = mapped_column(String(160), nullable=True)
    is_enabled: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=text("1"), nullable=False
    )
    display_order: Mapped[int] = mapped_column(
        Integer, default=0, server_default=text("0"), nullable=False
    )
    created_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    updated_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracker: Mapped[Tracker] = relationship()


class TrackerNotice(Base):
    """Per-Tracker pinned Notice (공지 · 주의사항) shared across family Members."""

    __tablename__ = "tracker_notices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracker_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trackers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    level: Mapped[str] = mapped_column(
        String(16), default="normal", server_default=text("'normal'"), nullable=False
    )
    display_order: Mapped[int] = mapped_column(
        Integer, default=0, server_default=text("0"), nullable=False
    )
    created_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    updated_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracker: Mapped[Tracker] = relationship(back_populates="notices")


class TrackerActivityColorOverride(Base):
    """Per-Tracker color override for built-in Activity Types and their subtypes."""

    __tablename__ = "tracker_activity_color_overrides"
    __table_args__ = (
        UniqueConstraint(
            "tracker_id",
            "activity_type_id",
            "subtype_key",
            name="uq_tracker_activity_color_overrides_key",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracker_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trackers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    activity_type_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("activity_types.id", ondelete="CASCADE"), index=True, nullable=False
    )
    subtype_key: Mapped[str] = mapped_column(
        String(64), default="", server_default=text("''"), nullable=False
    )
    color: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracker: Mapped[Tracker] = relationship()
    activity_type: Mapped[ActivityType] = relationship()


class TrackerActivityOverride(Base):
    """Per-Tracker override for built-in Activity Type metadata and extra custom fields."""

    __tablename__ = "tracker_activity_overrides"
    __table_args__ = (
        UniqueConstraint(
            "tracker_id",
            "activity_type_id",
            name="uq_tracker_activity_overrides_tracker_activity",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracker_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trackers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    activity_type_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("activity_types.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    supports_timer: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    is_active: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    copy_previous_entry: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    extra_field_schema: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, nullable=True)
    core_field_options: Mapped[dict[str, list[str]] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracker: Mapped[Tracker] = relationship()
    activity_type: Mapped[ActivityType] = relationship()


class WorkoutRoutine(Base):
    """Per-Tracker workout routine (regular training or benchmark PR session)."""

    __tablename__ = "workout_routines"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracker_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trackers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    routine_type: Mapped[str] = mapped_column(String(20), nullable=False)
    color: Mapped[str | None] = mapped_column(String(32), nullable=True)
    memo: Mapped[str | None] = mapped_column(Text, nullable=True)
    display_order: Mapped[int] = mapped_column(
        Integer, default=0, server_default=text("0"), nullable=False
    )
    activated_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    created_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    updated_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracker: Mapped[Tracker] = relationship(back_populates="workout_routines")
    items: Mapped[list["WorkoutRoutineItem"]] = relationship(
        back_populates="routine",
        cascade="all, delete-orphan",
        order_by="(WorkoutRoutineItem.display_order.asc(), WorkoutRoutineItem.id.asc())",
    )


class WorkoutMuscleGroup(Base):
    """Muscle group category scoped to a workout Tracker."""

    __tablename__ = "workout_muscle_groups"
    __table_args__ = (
        UniqueConstraint("tracker_id", "name", name="uq_workout_muscle_groups_tracker_name"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracker_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trackers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(40), nullable=False)
    color: Mapped[str | None] = mapped_column(String(32), nullable=True)
    display_order: Mapped[int] = mapped_column(
        Integer, default=0, server_default=text("0"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    tracker: Mapped[Tracker] = relationship(back_populates="workout_muscle_groups")


class WorkoutRoutineItem(Base):
    """Activity Type or WorkoutMuscleGroup target inside a WorkoutRoutine."""

    __tablename__ = "workout_routine_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    routine_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("workout_routines.id", ondelete="CASCADE"), index=True, nullable=False
    )
    activity_type_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("activity_types.id", ondelete="CASCADE"), index=True, nullable=True
    )
    muscle_group_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("workout_muscle_groups.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    goal_type: Mapped[str | None] = mapped_column(String(20), nullable=True)
    goal_value: Mapped[int | None] = mapped_column(Integer, nullable=True)
    goal_per_side: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("0"), nullable=False
    )
    metric_unit: Mapped[str | None] = mapped_column(String(16), nullable=True)
    note: Mapped[str | None] = mapped_column(String(160), nullable=True)
    display_order: Mapped[int] = mapped_column(
        Integer, default=0, server_default=text("0"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    routine: Mapped[WorkoutRoutine] = relationship(back_populates="items")
    activity_type: Mapped[ActivityType | None] = relationship()
    muscle_group: Mapped[WorkoutMuscleGroup | None] = relationship()


class OAuthClient(Base):
    """Registered OAuth 2.1 client (dynamic DCR or System Admin pre-registered)."""

    __tablename__ = "oauth_clients"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    client_id: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    client_secret_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    client_name: Mapped[str] = mapped_column(String(120), nullable=False)
    redirect_uris: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    registration_type: Mapped[str] = mapped_column(String(32), nullable=False)
    token_endpoint_auth_method: Mapped[str] = mapped_column(
        String(64), default="none", nullable=False
    )
    created_by_member_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True, nullable=True
    )

    authorization_codes: Mapped[list["OAuthAuthorizationCode"]] = relationship(
        back_populates="client", cascade="all, delete-orphan"
    )
    grants: Mapped[list["OAuthGrant"]] = relationship(
        back_populates="client", cascade="all, delete-orphan"
    )


class OAuthAuthorizationCode(Base):
    """One-time PKCE authorization code (SHA-256 hashed)."""

    __tablename__ = "oauth_authorization_codes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    client_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("oauth_clients.id", ondelete="CASCADE"), index=True, nullable=False
    )
    member_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="CASCADE"), index=True, nullable=False
    )
    redirect_uri: Mapped[str] = mapped_column(String(2048), nullable=False)
    code_challenge: Mapped[str] = mapped_column(String(128), nullable=False)
    code_challenge_method: Mapped[str] = mapped_column(String(16), default="S256", nullable=False)
    scope: Mapped[str] = mapped_column(String(256), default="", nullable=False)
    resource: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    client: Mapped[OAuthClient] = relationship(back_populates="authorization_codes")
    member: Mapped[Member] = relationship()


class OAuthGrant(Base):
    """Approved OAuth 2.1 connection/grant for a Member and OAuthClient."""

    __tablename__ = "oauth_grants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    member_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("members.id", ondelete="CASCADE"), index=True, nullable=False
    )
    client_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("oauth_clients.id", ondelete="CASCADE"), index=True, nullable=False
    )
    scope: Mapped[str] = mapped_column(String(256), default="", nullable=False)
    resource: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    member: Mapped[Member] = relationship(back_populates="oauth_grants")
    client: Mapped[OAuthClient] = relationship(back_populates="grants")
    tokens: Mapped[list["OAuthToken"]] = relationship(
        back_populates="grant", cascade="all, delete-orphan"
    )


class OAuthToken(Base):
    """Opaque OAuth 2.1 access or refresh token (SHA-256 hashed)."""

    __tablename__ = "oauth_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    grant_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("oauth_grants.id", ondelete="CASCADE"), index=True, nullable=False
    )
    token_type: Mapped[str] = mapped_column(String(16), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    rotated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    grant: Mapped[OAuthGrant] = relationship(back_populates="tokens")
