from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.test_custom_activity_types import _login_as, _setup_tracker_with_roles


def test_prefill_returns_latest_non_deleted_entry_per_activity_with_schema_filtering(
    client: TestClient, db_session: Session
) -> None:
    tracker_a, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    # Create Tracker B to verify tracker isolation
    tr_b_res = client.post("/api/trackers", json={"category": "babycare", "name": "둘째 육아"})
    assert tr_b_res.status_code == 201
    tracker_b = tr_b_res.json()["id"]

    types_res = client.get(f"/api/trackers/{tracker_a}/activity-types")
    assert types_res.status_code == 200
    types_by_code = {item["code"]: item for item in types_res.json()}
    medication_id = types_by_code["medication"]["id"]
    memo_id = types_by_code["memo"]["id"]

    # Configure extra fields on medication
    patch_res = client.patch(
        f"/api/trackers/{tracker_a}/activity-types/{medication_id}",
        json={
            "copy_previous_entry": True,
            "field_schema": [
                {"key": "extra_note", "label": "도포 부위", "type": "text", "required": False},
                {"key": "dose_ml", "label": "용량", "type": "number", "required": False},
            ],
        },
    )
    assert patch_res.status_code == 200

    base_time = datetime(2026, 12, 1, 8, 0, tzinfo=UTC)
    # Create an older medication entry (will be pushed beyond limit=50 timeline page)
    med_entry_res = client.post(
        f"/api/trackers/{tracker_a}/entries",
        json={
            "activity_type_id": medication_id,
            "started_at": base_time.isoformat(),
            "memo": "아침 도포",
            "details": {"medicine_name": "토피솔", "extra_note": "팔꿈치", "dose_ml": 5},
        },
    )
    assert med_entry_res.status_code == 201

    # Push medication entry past the default 50-item timeline page
    for idx in range(55):
        res = client.post(
            f"/api/trackers/{tracker_a}/entries",
            json={
                "activity_type_id": memo_id,
                "started_at": (base_time + timedelta(minutes=idx + 1)).isoformat(),
                "memo": f"메모 {idx}",
                "details": {},
            },
        )
        assert res.status_code == 201

    # Create a newer medication entry and soft-delete it -> should be ignored
    deleted_med_res = client.post(
        f"/api/trackers/{tracker_a}/entries",
        json={
            "activity_type_id": medication_id,
            "started_at": (base_time + timedelta(hours=2)).isoformat(),
            "memo": "삭제된 기록",
            "details": {"medicine_name": "비판텐", "dose_ml": 10},
        },
    )
    assert deleted_med_res.status_code == 201
    del_res = client.delete(
        f"/api/trackers/{tracker_a}/entries/{deleted_med_res.json()['id']}"
    )
    assert del_res.status_code == 200

    # Create a medication entry in Tracker B -> must not leak into Tracker A
    med_b_res = client.post(
        f"/api/trackers/{tracker_b}/entries",
        json={
            "activity_type_id": medication_id,
            "started_at": (base_time + timedelta(hours=3)).isoformat(),
            "memo": "트래커 B 메모",
            "details": {},
        },
    )
    assert med_b_res.status_code == 201

    # Verify timeline default page does not contain the old medication entry
    list_res = client.get(f"/api/trackers/{tracker_a}/entries?limit=50")
    assert list_res.status_code == 200
    assert all(item["activity_type_id"] != medication_id for item in list_res.json()["items"])

    # Verify /prefill returns the old non-deleted medication entry
    prefill_res = client.get(f"/api/trackers/{tracker_a}/entries/prefill")
    assert prefill_res.status_code == 200
    prefill_data = prefill_res.json()
    assert prefill_data["latest_by_activity"][str(medication_id)] == {
        "details": {"medicine_name": "토피솔", "extra_note": "팔꿈치", "dose_ml": 5},
        "memo": "아침 도포",
    }

    # Change schema: remove extra_note, change dose_ml to select with options ["소량", "많이"]
    schema_update_res = client.patch(
        f"/api/trackers/{tracker_a}/activity-types/{medication_id}",
        json={
            "field_schema": [
                {
                    "key": "dose_ml",
                    "label": "용량",
                    "type": "select",
                    "required": False,
                    "options": ["소량", "많이"],
                },
            ],
        },
    )
    assert schema_update_res.status_code == 200

    # Prefill safely filters out removed and incompatible fields without error
    filtered_prefill_res = client.get(f"/api/trackers/{tracker_a}/entries/prefill")
    assert filtered_prefill_res.status_code == 200
    assert filtered_prefill_res.json()["latest_by_activity"][str(medication_id)] == {
        "details": {"medicine_name": "토피솔"},
        "memo": "아침 도포",
    }


def test_prefill_filters_custom_activity_select_options_and_number_bounds(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    custom_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "스트레칭",
            "supports_timer": True,
            "copy_previous_entry": True,
            "field_schema": [
                {
                    "key": "focus_area",
                    "label": "부위",
                    "type": "select",
                    "required": False,
                    "options": ["목", "어깨"],
                },
                {
                    "key": "intensity",
                    "label": "강도",
                    "type": "number",
                    "required": False,
                },
                {
                    "key": "completed",
                    "label": "완료",
                    "type": "boolean",
                    "required": False,
                },
            ],
        },
    )
    assert custom_res.status_code == 201
    custom_id = custom_res.json()["id"]

    base_time = datetime(2026, 12, 2, 9, 0, tzinfo=UTC)
    entry_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": custom_id,
            "started_at": base_time.isoformat(),
            "ended_at": (base_time + timedelta(minutes=15)).isoformat(),
            "memo": "아침 루틴",
            "details": {"focus_area": "목", "intensity": 3, "completed": True},
        },
    )
    assert entry_res.status_code == 201

    # Remove "목" option from select and keep "completed" boolean
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{custom_id}",
        json={
            "field_schema": [
                {
                    "key": "focus_area",
                    "label": "부위",
                    "type": "select",
                    "required": False,
                    "options": ["어깨", "허리"],
                },
                {
                    "key": "completed",
                    "label": "완료",
                    "type": "boolean",
                    "required": False,
                },
            ],
        },
    )
    assert patch_res.status_code == 200

    prefill_res = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert prefill_res.status_code == 200
    template = prefill_res.json()["latest_by_activity"][str(custom_id)]
    assert template == {"details": {"completed": True}, "memo": "아침 루틴"}

    # Starting a timer with the filtered template succeeds cleanly
    timer_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": custom_id,
            "details": template["details"],
            "memo": template["memo"],
        },
    )
    assert timer_res.status_code == 201
    assert timer_res.json()["details"] == {"completed": True}
    assert timer_res.json()["memo"] == "아침 루틴"
