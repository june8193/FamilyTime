import base64
import binascii
import json
from collections.abc import Iterable
from datetime import datetime
from typing import Any, NoReturn

from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.activity_types import (
    BUILTIN_BABYCARE_SPECS,
    ResolvedActivityType,
    get_tracker_activity_type,
    resolve_activity_type_spec,
    resolve_entry_activity_types,
)
from app.entries.schemas import (
    EntryCreateRequest,
    EntryListResponse,
    EntryPrefillResponse,
    EntryResponse,
    EntryUpdateRequest,
    LatestEntryTemplate,
    TimerStartRequest,
    TimerStopRequest,
    TimerUpdateRequest,
)
from app.models import ActivityType, Entry, Member, Tracker, ensure_utc, utcnow


class EntryLedgerError(Exception):
    """Base domain exception for the Entry & Active Timer ledger."""


class InvalidActivityType(EntryLedgerError):
    """Raised when an Activity Type is inactive or outside the Tracker's scope."""


class EntryValidationError(EntryLedgerError):
    """Raised when Entry timestamps, details, or memo fail domain validation."""


class EntryNotFound(EntryLedgerError):
    """Raised when the target Entry does not exist in the Tracker."""


class EntryNotDeleted(EntryLedgerError):
    """Raised when attempting to restore an Entry that is not soft-deleted."""


class TimerNotSupported(EntryLedgerError):
    """Raised when starting a timer for a point-in-time Activity Type."""


class TimerCancelled(EntryLedgerError):
    """Raised when operating on a soft-deleted (cancelled) Active Timer."""


class TimerAlreadyEnded(EntryLedgerError):
    """Raised when operating on an Active Timer that has already ended."""


class ActiveTimerConflict(EntryLedgerError):
    """Raised when an Active Timer already exists for the Tracker and Activity Type."""

    def __init__(
        self,
        *,
        activity_type_name: str,
        message: str,
        entry_id: int | None = None,
        started_at: datetime | None = None,
        display_name: str | None = None,
    ) -> None:
        super().__init__(message)
        self.activity_type_name = activity_type_name
        self.message = message
        self.entry_id = entry_id
        self.started_at = started_at
        self.display_name = display_name

    def to_detail(self) -> dict[str, Any]:
        """Serialize conflict metadata into the structured API error payload."""
        detail: dict[str, Any] = {
            "code": "ACTIVE_TIMER_CONFLICT",
            "message": self.message,
            "activity_type_name": self.activity_type_name,
        }
        if self.entry_id is not None and self.started_at is not None and self.display_name is not None:
            detail["entry_id"] = self.entry_id
            detail["started_at"] = ensure_utc(self.started_at).isoformat()
            detail["display_name"] = self.display_name
        return detail


_BREASTFEEDING_CODE = "breastfeeding"
_FORMULA_CODE = "formula"
_WATER_CODE = "water"
_SIDE_FIELD_KEY = "side"
_AMOUNT_ML_FIELD_KEY = "amount_ml"
_BREASTFEEDING_SIDES = next(
    (
        field.options
        for field in BUILTIN_BABYCARE_SPECS[_BREASTFEEDING_CODE].fields
        if field.key == _SIDE_FIELD_KEY
    ),
    ("좌", "우"),
)


def _resolve_member_name(member_names: dict[int, str], member_id: int | None) -> str | None:
    return member_names.get(member_id) if member_id is not None else None


def _encode_entry_cursor(entry: Entry) -> str:
    payload = json.dumps(
        {"started_at": ensure_utc(entry.started_at).isoformat(), "id": entry.id},
        separators=(",", ":"),
    ).encode("utf-8")
    return base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")


def _decode_entry_cursor(cursor: str) -> tuple[datetime, int]:
    if not cursor or not cursor.isascii():
        raise EntryValidationError("Invalid pagination cursor")
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        raw = base64.urlsafe_b64decode(padded.encode("ascii"))
        data = json.loads(raw.decode("utf-8"))
    except (binascii.Error, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise EntryValidationError("Invalid pagination cursor") from exc

    if not isinstance(data, dict):
        raise EntryValidationError("Invalid pagination cursor")
    started_at_raw = data.get("started_at")
    entry_id = data.get("id")
    if (
        not isinstance(started_at_raw, str)
        or not isinstance(entry_id, int)
        or isinstance(entry_id, bool)
        or entry_id <= 0
    ):
        raise EntryValidationError("Invalid pagination cursor")
    try:
        started_at = ensure_utc(datetime.fromisoformat(started_at_raw))
    except ValueError as exc:
        raise EntryValidationError("Invalid pagination cursor") from exc
    return started_at, entry_id


def _validate_time_range(
    started_at: datetime, ended_at: datetime | None
) -> tuple[datetime, datetime | None]:
    norm_start = ensure_utc(started_at)
    norm_end = ensure_utc(ended_at) if ended_at is not None else None
    if norm_end is not None and norm_end < norm_start:
        raise EntryValidationError("ended_at must be greater than or equal to started_at")
    return norm_start, norm_end


def _normalize_entry_timestamps(
    activity_type: ActivityType | ResolvedActivityType,
    started_at: datetime,
    ended_at: datetime | None,
) -> tuple[datetime, datetime | None]:
    if not activity_type.supports_timer:
        norm_start = ensure_utc(started_at)
        return norm_start, norm_start
    return _validate_time_range(started_at, ended_at)


def _validate_entry_payload(
    activity_type: ActivityType | ResolvedActivityType,
    details: dict[str, Any],
    memo: str | None,
) -> tuple[dict[str, Any], str | None]:
    try:
        return resolve_activity_type_spec(activity_type).validate_entry_payload(
            details,
            memo,
            allow_benchmark_metadata=(activity_type.category == "workout"),
        )
    except (ValueError, TypeError) as exc:
        raise EntryValidationError(str(exc)) from exc


class EntryLedger:
    """Domain ledger encapsulating Entry and Active Timer state transitions."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def _require_activity_type(
        self, tracker: Tracker, activity_type_id: int
    ) -> ResolvedActivityType:
        activity_type = get_tracker_activity_type(self._db, tracker, activity_type_id)
        if activity_type is None:
            raise InvalidActivityType(
                "Activity Type is inactive or does not belong to this Tracker"
            )
        return activity_type

    def _load_member_names(self, entries: list[Entry]) -> dict[int, str]:
        member_ids: set[int] = set()
        for entry in entries:
            for member_id in (entry.created_by, entry.updated_by, entry.deleted_by):
                if member_id is not None:
                    member_ids.add(member_id)
        if not member_ids:
            return {}
        rows = self._db.execute(
            select(Member.id, Member.display_name).where(Member.id.in_(member_ids))
        ).all()
        return {mid: name for mid, name in rows}

    def _to_response(
        self,
        entry: Entry,
        activity_type: ActivityType | ResolvedActivityType,
        member_names: dict[int, str],
    ) -> EntryResponse:
        return EntryResponse(
            id=entry.id,
            tracker_id=entry.tracker_id,
            activity_type_id=entry.activity_type_id,
            activity_type_code=activity_type.code,
            activity_type_name=activity_type.name,
            started_at=ensure_utc(entry.started_at),
            ended_at=ensure_utc(entry.ended_at) if entry.ended_at is not None else None,
            memo=entry.memo,
            details=entry.details,
            created_by=entry.created_by,
            created_by_name=_resolve_member_name(member_names, entry.created_by),
            updated_by=entry.updated_by,
            updated_by_name=_resolve_member_name(member_names, entry.updated_by),
            deleted_at=ensure_utc(entry.deleted_at) if entry.deleted_at is not None else None,
            deleted_by=entry.deleted_by,
            deleted_by_name=_resolve_member_name(member_names, entry.deleted_by),
            created_at=ensure_utc(entry.created_at),
            updated_at=ensure_utc(entry.updated_at),
        )

    def _serialize(
        self, entry: Entry, activity_type: ActivityType | ResolvedActivityType
    ) -> EntryResponse:
        names = self._load_member_names([entry])
        return self._to_response(entry, activity_type, names)

    def _raise_active_timer_conflict(
        self, tracker_id: int, activity_type: ActivityType | ResolvedActivityType
    ) -> NoReturn:
        existing = self._db.scalar(
            select(Entry).where(
                Entry.tracker_id == tracker_id,
                Entry.activity_type_id == activity_type.id,
                Entry.ended_at.is_(None),
                Entry.deleted_at.is_(None),
            )
        )
        if existing is None:
            raise ActiveTimerConflict(
                activity_type_name=activity_type.name,
                message=f"이미 {activity_type.name} 타이머가 진행 중입니다",
            )
        creator_name = "가족"
        if existing.created_by is not None:
            member_name = self._db.scalar(
                select(Member.display_name).where(Member.id == existing.created_by)
            )
            if member_name:
                creator_name = member_name
        raise ActiveTimerConflict(
            activity_type_name=activity_type.name,
            message=f"이미 {creator_name}님이 {activity_type.name} 타이머를 진행 중입니다",
            entry_id=existing.id,
            started_at=ensure_utc(existing.started_at),
            display_name=creator_name,
        )

    def _commit_or_timer_conflict(
        self, tracker_id: int, activity_type: ActivityType | ResolvedActivityType
    ) -> None:
        try:
            self._db.commit()
        except IntegrityError:
            self._db.rollback()
            self._raise_active_timer_conflict(tracker_id, activity_type)

    def _get_entry_with_type(
        self, tracker_id: int, entry_id: int, *, include_deleted: bool = False
    ) -> tuple[Entry, ResolvedActivityType]:
        stmt = (
            select(Entry, ActivityType)
            .join(ActivityType, ActivityType.id == Entry.activity_type_id)
            .where(Entry.id == entry_id, Entry.tracker_id == tracker_id)
        )
        if not include_deleted:
            stmt = stmt.where(Entry.deleted_at.is_(None))
        row = self._db.execute(stmt).first()
        if row is None:
            raise EntryNotFound("Entry not found")
        return resolve_entry_activity_types(self._db, tracker_id, [(row[0], row[1])])[0]

    def _get_active_timer_or_error(
        self, tracker_id: int, entry_id: int
    ) -> tuple[Entry, ResolvedActivityType]:
        entry, activity_type = self._get_entry_with_type(
            tracker_id, entry_id, include_deleted=True
        )
        if entry.deleted_at is not None:
            raise TimerCancelled("이미 취소된 타이머입니다")
        if entry.ended_at is not None:
            raise TimerAlreadyEnded("이미 종료된 기록입니다")
        return entry, activity_type

    def _apply_lww_patch(
        self,
        entry: Entry,
        activity_type: ActivityType | ResolvedActivityType,
        payload: EntryUpdateRequest | TimerStopRequest | TimerUpdateRequest,
        member_id: int,
        *,
        next_ended: datetime | None,
    ) -> None:
        next_started = (
            payload.started_at
            if "started_at" in payload.model_fields_set and payload.started_at is not None
            else entry.started_at
        )
        started_at, ended_at = _normalize_entry_timestamps(activity_type, next_started, next_ended)

        next_details = (
            payload.details
            if "details" in payload.model_fields_set and payload.details is not None
            else entry.details
        )
        next_memo = payload.memo if "memo" in payload.model_fields_set else entry.memo
        validated_details, normalized_memo = _validate_entry_payload(
            activity_type, next_details, next_memo
        )

        prev_started = ensure_utc(entry.started_at)
        prev_ended = ensure_utc(entry.ended_at) if entry.ended_at is not None else None
        if (
            prev_started == started_at
            and prev_ended == ended_at
            and entry.details == validated_details
            and entry.memo == normalized_memo
        ):
            return

        entry.started_at = started_at
        entry.ended_at = ended_at
        entry.details = validated_details
        entry.memo = normalized_memo
        entry.updated_by = member_id
        entry.updated_at = utcnow()

    def _soft_delete_entry(self, entry: Entry, member_id: int) -> None:
        now = utcnow()
        entry.deleted_at = now
        entry.deleted_by = member_id
        entry.updated_by = member_id
        entry.updated_at = now

    def _finalize(
        self,
        entry: Entry,
        activity_type: ActivityType | ResolvedActivityType,
        *,
        check_timer_conflict: bool = False,
    ) -> EntryResponse:
        if check_timer_conflict:
            self._commit_or_timer_conflict(entry.tracker_id, activity_type)
        else:
            self._db.commit()
        self._db.refresh(entry)
        return self._serialize(entry, activity_type)

    def _list_entries_where(
        self,
        tracker_id: int,
        *filters: Any,
        order_by: tuple[Any, ...],
        limit: int | None = None,
    ) -> list[tuple[Entry, ResolvedActivityType]]:
        stmt = (
            select(Entry, ActivityType)
            .join(ActivityType, ActivityType.id == Entry.activity_type_id)
            .where(*filters)
            .order_by(*order_by)
        )
        if limit is not None:
            stmt = stmt.limit(limit)
        raw_rows = [(entry, at) for entry, at in self._db.execute(stmt).all()]
        return resolve_entry_activity_types(self._db, tracker_id, raw_rows)

    def _serialize_rows(
        self, rows: list[tuple[Entry, ActivityType | ResolvedActivityType]]
    ) -> list[EntryResponse]:
        names = self._load_member_names([entry for entry, _ in rows])
        return [self._to_response(entry, activity_type, names) for entry, activity_type in rows]

    def _create_and_finalize_entry(
        self,
        tracker: Tracker,
        activity_type: ActivityType | ResolvedActivityType,
        member_id: int,
        *,
        started_at: datetime,
        ended_at: datetime | None,
        details: dict[str, Any],
        memo: str | None,
    ) -> EntryResponse:
        validated_details, normalized_memo = _validate_entry_payload(
            activity_type, details, memo
        )
        now = utcnow()
        entry = Entry(
            tracker_id=tracker.id,
            activity_type_id=activity_type.id,
            started_at=started_at,
            ended_at=ended_at,
            memo=normalized_memo,
            details=validated_details,
            created_by=member_id,
            updated_by=member_id,
            created_at=now,
            updated_at=now,
        )
        self._db.add(entry)
        return self._finalize(entry, activity_type, check_timer_conflict=True)

    def create_entry(
        self, tracker: Tracker, member_id: int, payload: EntryCreateRequest
    ) -> EntryResponse:
        """Create a new Entry (or Active Timer if ended_at is None on a timer-capable type)."""
        activity_type = self._require_activity_type(tracker, payload.activity_type_id)
        started_at, ended_at = _normalize_entry_timestamps(
            activity_type, payload.started_at, payload.ended_at
        )
        return self._create_and_finalize_entry(
            tracker,
            activity_type,
            member_id,
            started_at=started_at,
            ended_at=ended_at,
            details=payload.details,
            memo=payload.memo,
        )

    def list_entries(
        self,
        tracker_id: int,
        *,
        limit: int = 50,
        cursor: str | None = None,
        started_after: datetime | None = None,
        started_before: datetime | None = None,
        activity_type_id: int | None = None,
        activity_type_code: str | None = None,
    ) -> EntryListResponse:
        """List non-deleted Entries for a Tracker ordered newest first with keyset pagination."""
        if limit < 1 or limit > 100:
            raise EntryValidationError("limit must be between 1 and 100")

        filters: list[Any] = [
            Entry.tracker_id == tracker_id,
            Entry.deleted_at.is_(None),
        ]
        if started_after is not None:
            filters.append(Entry.started_at >= ensure_utc(started_after))
        if started_before is not None:
            filters.append(Entry.started_at < ensure_utc(started_before))
        if activity_type_id is not None:
            filters.append(Entry.activity_type_id == activity_type_id)
        if activity_type_code is not None:
            trimmed_code = activity_type_code.strip()
            if not trimmed_code:
                raise EntryValidationError("activity_type_code must not be empty")
            filters.append(ActivityType.code == trimmed_code)
        if cursor is not None:
            cursor_started_at, cursor_id = _decode_entry_cursor(cursor)
            filters.append(
                or_(
                    Entry.started_at < cursor_started_at,
                    and_(Entry.started_at == cursor_started_at, Entry.id < cursor_id),
                )
            )

        rows = self._list_entries_where(
            tracker_id,
            *filters,
            order_by=(Entry.started_at.desc(), Entry.id.desc()),
            limit=limit + 1,
        )
        has_more = len(rows) > limit
        page_rows = rows[:limit]
        next_cursor = _encode_entry_cursor(page_rows[-1][0]) if has_more and page_rows else None
        return EntryListResponse(
            items=self._serialize_rows(page_rows),
            next_cursor=next_cursor,
            has_more=has_more,
        )

    def list_entries_by_activity_since(
        self,
        tracker_id: int,
        activity_type_ids: Iterable[int],
        since: datetime,
    ) -> list[EntryResponse]:
        """List non-deleted Entries for given Activity Types starting at or after ``since``."""
        target_ids = set(activity_type_ids)
        if not target_ids:
            return []
        rows = self._list_entries_where(
            Entry.tracker_id == tracker_id,
            Entry.deleted_at.is_(None),
            Entry.activity_type_id.in_(target_ids),
            Entry.started_at >= since,
            order_by=(Entry.started_at.desc(), Entry.id.desc()),
        )
        return self._serialize_rows(rows)

    def update_entry(
        self,
        tracker_id: int,
        entry_id: int,
        member_id: int,
        payload: EntryUpdateRequest,
    ) -> EntryResponse:
        """Update an Entry's timestamps, details, or memo using LWW partial merge."""
        entry, activity_type = self._get_entry_with_type(tracker_id, entry_id)
        if not activity_type.supports_timer:
            next_ended = None
        else:
            next_ended = (
                payload.ended_at if "ended_at" in payload.model_fields_set else entry.ended_at
            )
        self._apply_lww_patch(entry, activity_type, payload, member_id, next_ended=next_ended)
        return self._finalize(entry, activity_type, check_timer_conflict=True)

    def delete_entry(self, tracker_id: int, entry_id: int, member_id: int) -> EntryResponse:
        """Soft-delete an Entry by recording deleted_at and deleted_by."""
        entry, activity_type = self._get_entry_with_type(tracker_id, entry_id)
        self._soft_delete_entry(entry, member_id)
        return self._finalize(entry, activity_type)

    def restore_entry(self, tracker_id: int, entry_id: int, member_id: int) -> EntryResponse:
        """Restore a soft-deleted Entry, enforcing the Active Timer uniqueness invariant."""
        entry, activity_type = self._get_entry_with_type(
            tracker_id, entry_id, include_deleted=True
        )
        if entry.deleted_at is None:
            raise EntryNotDeleted("Entry is not deleted")

        entry.deleted_at = None
        entry.deleted_by = None
        entry.updated_by = member_id
        entry.updated_at = utcnow()
        return self._finalize(entry, activity_type, check_timer_conflict=True)

    def list_active_timers(self, tracker_id: int) -> list[EntryResponse]:
        """List currently running Active Timers for a Tracker ordered oldest first."""
        rows = self._list_entries_where(
            tracker_id,
            Entry.tracker_id == tracker_id,
            Entry.ended_at.is_(None),
            Entry.deleted_at.is_(None),
            order_by=(Entry.started_at.asc(), Entry.id.asc()),
        )
        return self._serialize_rows(rows)

    def start_timer(
        self, tracker: Tracker, member_id: int, payload: TimerStartRequest
    ) -> EntryResponse:
        """Start an Active Timer for a timer-supported Activity Type."""
        activity_type = self._require_activity_type(tracker, payload.activity_type_id)
        if not activity_type.supports_timer:
            raise TimerNotSupported("Activity Type does not support Active Timer")

        started_at = ensure_utc(payload.started_at) if payload.started_at is not None else utcnow()
        return self._create_and_finalize_entry(
            tracker,
            activity_type,
            member_id,
            started_at=started_at,
            ended_at=None,
            details=payload.details,
            memo=payload.memo,
        )

    def stop_timer(
        self,
        tracker_id: int,
        entry_id: int,
        member_id: int,
        payload: TimerStopRequest | None = None,
    ) -> EntryResponse:
        """Stop an Active Timer, optionally correcting timestamps, details, or memo."""
        entry, activity_type = self._get_active_timer_or_error(tracker_id, entry_id)
        req = payload or TimerStopRequest()
        next_ended = (
            req.ended_at
            if "ended_at" in req.model_fields_set and req.ended_at is not None
            else utcnow()
        )
        self._apply_lww_patch(entry, activity_type, req, member_id, next_ended=next_ended)
        return self._finalize(entry, activity_type)

    def update_timer(
        self,
        tracker_id: int,
        entry_id: int,
        member_id: int,
        payload: TimerUpdateRequest,
    ) -> EntryResponse:
        """Update an Active Timer's started_at, details, or memo."""
        entry, activity_type = self._get_active_timer_or_error(tracker_id, entry_id)
        self._apply_lww_patch(entry, activity_type, payload, member_id, next_ended=entry.ended_at)
        return self._finalize(entry, activity_type)

    def cancel_timer(self, tracker_id: int, entry_id: int, member_id: int) -> EntryResponse:
        """Cancel an Active Timer via Soft Delete so a new timer can be started."""
        entry, activity_type = self._get_active_timer_or_error(tracker_id, entry_id)
        self._soft_delete_entry(entry, member_id)
        return self._finalize(entry, activity_type)

    def _recent_details(
        self, tracker_id: int, activity_code: str, *, limit: int
    ) -> list[dict[str, Any]]:
        rows = self._db.scalars(
            select(Entry.details)
            .join(ActivityType, ActivityType.id == Entry.activity_type_id)
            .where(
                Entry.tracker_id == tracker_id,
                Entry.deleted_at.is_(None),
                ActivityType.code == activity_code,
            )
            .order_by(Entry.started_at.desc(), Entry.id.desc())
            .limit(limit)
        ).all()
        return [row for row in rows if isinstance(row, dict)]

    def _latest_entries_by_activity(
        self, tracker_id: int
    ) -> dict[int, LatestEntryTemplate]:
        ranked = (
            select(
                Entry.id.label("entry_id"),
                func.row_number()
                .over(
                    partition_by=Entry.activity_type_id,
                    order_by=(Entry.started_at.desc(), Entry.id.desc()),
                )
                .label("rn"),
            )
            .where(
                Entry.tracker_id == tracker_id,
                Entry.deleted_at.is_(None),
            )
            .subquery()
        )
        rows = self._db.execute(
            select(Entry, ActivityType)
            .join(ranked, Entry.id == ranked.c.entry_id)
            .join(ActivityType, ActivityType.id == Entry.activity_type_id)
            .where(ranked.c.rn == 1)
        ).all()
        resolved_rows = resolve_entry_activity_types(
            self._db, tracker_id, [(entry, at) for entry, at in rows]
        )
        latest: dict[int, LatestEntryTemplate] = {}
        for entry, resolved_at in resolved_rows:
            spec = resolve_activity_type_spec(resolved_at)
            filtered_details = spec.filter_entry_details(entry.details)
            memo = entry.memo.strip() if isinstance(entry.memo, str) else None
            latest[entry.activity_type_id] = LatestEntryTemplate(
                details=filtered_details,
                memo=None if memo == "" else memo,
            )
        return latest

    def _latest_int_detail(
        self, tracker_id: int, activity_code: str, field_key: str
    ) -> int | None:
        for details in self._recent_details(tracker_id, activity_code, limit=20):
            candidate = details.get(field_key)
            if isinstance(candidate, int) and not isinstance(candidate, bool):
                return candidate
        return None

    def get_prefill(self, tracker_id: int) -> EntryPrefillResponse:
        """Compute prefill hints and per-activity latest Entry templates."""
        bf_rows = self._recent_details(tracker_id, _BREASTFEEDING_CODE, limit=1)
        last_side = bf_rows[0].get(_SIDE_FIELD_KEY) if bf_rows else None
        return EntryPrefillResponse(
            breastfeeding_last_side=last_side if last_side in _BREASTFEEDING_SIDES else None,
            formula_last_amount_ml=self._latest_int_detail(
                tracker_id, _FORMULA_CODE, _AMOUNT_ML_FIELD_KEY
            ),
            water_last_amount_ml=self._latest_int_detail(
                tracker_id, _WATER_CODE, _AMOUNT_ML_FIELD_KEY
            ),
            latest_by_activity=self._latest_entries_by_activity(tracker_id),
        )
