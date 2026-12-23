from datetime import UTC, datetime

from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from alembic import command
from app.auth.sessions import create_db_session
from app.db import create_db_engine
from app.models import Member
from tests.conftest import BACKEND_DIR

EXPECTED_DEFAULT_MUSCLE_GROUPS = [
    ("가슴", "rose"),
    ("등", "sky"),
    ("하체", "emerald"),
    ("어깨", "amber"),
    ("팔", "violet"),
    ("코어", "teal"),
    ("유산소", "orange"),
]


def _make_member(db_session: Session, email: str, display_name: str) -> Member:
    member = Member(
        email=email,
        display_name=display_name,
        is_active=True,
        is_system_admin=False,
        is_initial_admin=False,
    )
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)
    return member


def _login_as(client: TestClient, db_session: Session, member: Member) -> None:
    session = create_db_session(db_session, member, ttl_days=180)
    client.cookies.set("familytime_session", session.id)


def test_alembic_0029_seeds_existing_workout_trackers_only() -> None:
    engine = create_db_engine("sqlite:///:memory:")
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))

    with engine.begin() as conn:
        alembic_cfg.attributes["connection"] = conn
        command.upgrade(alembic_cfg, "0028_oauth_2_1_tables")

        now = datetime.now(UTC).isoformat()
        conn.execute(
            text(
                "INSERT INTO trackers (category, name, created_at, updated_at) "
                "VALUES ('workout', '기존 운동', :now, :now), ('babycare', '기존 육아', :now, :now)"
            ),
            {"now": now},
        )
        workout_id = conn.execute(
            text("SELECT id FROM trackers WHERE category = 'workout'")
        ).scalar_one()
        babycare_id = conn.execute(
            text("SELECT id FROM trackers WHERE category = 'babycare'")
        ).scalar_one()

        command.upgrade(alembic_cfg, "head")

        inspector = inspect(conn)
        assert "workout_muscle_groups" in inspector.get_table_names()
        at_cols = {col["name"] for col in inspector.get_columns("activity_types")}
        assert "muscle_group_id" in at_cols

        workout_rows = conn.execute(
            text(
                "SELECT name, color, display_order FROM workout_muscle_groups "
                "WHERE tracker_id = :tid ORDER BY display_order ASC, id ASC"
            ),
            {"tid": workout_id},
        ).all()
        assert [(r[0], r[1]) for r in workout_rows] == EXPECTED_DEFAULT_MUSCLE_GROUPS
        assert [r[2] for r in workout_rows] == list(range(len(EXPECTED_DEFAULT_MUSCLE_GROUPS)))

        babycare_count = conn.execute(
            text("SELECT COUNT(*) FROM workout_muscle_groups WHERE tracker_id = :tid"),
            {"tid": babycare_id},
        ).scalar_one()
        assert babycare_count == 0

    engine.dispose()


def test_create_workout_tracker_seeds_default_muscle_groups(
    client: TestClient, db_session: Session
) -> None:
    owner = _make_member(db_session, "owner@family.org", "준")
    _login_as(client, db_session, owner)

    workout_res = client.post(
        "/api/trackers",
        json={"category": "workout", "name": "내 운동"},
    )
    assert workout_res.status_code == 201
    workout_id = workout_res.json()["id"]

    mg_res = client.get(f"/api/trackers/{workout_id}/muscle-groups")
    assert mg_res.status_code == 200
    groups = mg_res.json()
    assert [(g["name"], g["color"]) for g in groups] == EXPECTED_DEFAULT_MUSCLE_GROUPS
    assert [g["display_order"] for g in groups] == list(range(len(EXPECTED_DEFAULT_MUSCLE_GROUPS)))

    babycare_res = client.post(
        "/api/trackers",
        json={"category": "babycare", "name": "아기 돌봄"},
    )
    assert babycare_res.status_code == 201
    babycare_id = babycare_res.json()["id"]
    non_workout_res = client.get(f"/api/trackers/{babycare_id}/muscle-groups")
    assert non_workout_res.status_code == 422


def _setup_workout_tracker_with_roles(
    client: TestClient, db_session: Session
) -> tuple[int, Member, Member, Member, Member]:
    owner = _make_member(db_session, "owner@family.org", "준")
    editor = _make_member(db_session, "editor@family.org", "성은")
    viewer = _make_member(db_session, "viewer@family.org", "가족")
    outsider = _make_member(db_session, "outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    res = client.post("/api/trackers", json={"category": "workout", "name": "내 운동"})
    assert res.status_code == 201
    tracker_id = res.json()["id"]

    for member, role in ((editor, "Editor"), (viewer, "Viewer")):
        r = client.post(
            f"/api/trackers/{tracker_id}/members",
            json={"member_id": member.id, "role": role},
        )
        assert r.status_code == 201

    return tracker_id, owner, editor, viewer, outsider


def test_muscle_group_crud_reorder_validation_and_sse(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, editor, viewer, outsider = _setup_workout_tracker_with_roles(
        client, db_session
    )

    published: list[tuple[int, str, dict]] = []
    broker = client.app.state.sse_broker  # type: ignore[union-attr]
    orig_publish = broker.publish

    def _capture_publish(tid: int, event: str, data: dict) -> None:
        published.append((tid, event, data))
        orig_publish(tid, event, data)

    broker.publish = _capture_publish

    try:
        # Editor creates a new muscle group
        _login_as(client, db_session, editor)
        create_res = client.post(
            f"/api/trackers/{tracker_id}/muscle-groups",
            json={"name": " 전완근 ", "color": "cyan"},
        )
        assert create_res.status_code == 201
        created = create_res.json()
        assert created["name"] == "전완근"
        assert created["color"] == "cyan"
        assert created["display_order"] == 7

        # Blank name -> 422
        blank_res = client.post(
            f"/api/trackers/{tracker_id}/muscle-groups",
            json={"name": "   ", "color": "cyan"},
        )
        assert blank_res.status_code == 422

        # Duplicate name -> 409
        dup_res = client.post(
            f"/api/trackers/{tracker_id}/muscle-groups",
            json={"name": "전완근", "color": "rose"},
        )
        assert dup_res.status_code == 409

        # Rename to existing name -> 409
        dup_patch = client.patch(
            f"/api/trackers/{tracker_id}/muscle-groups/{created['id']}",
            json={"name": "가슴"},
        )
        assert dup_patch.status_code == 409

        # Update name and color -> 200
        patch_res = client.patch(
            f"/api/trackers/{tracker_id}/muscle-groups/{created['id']}",
            json={"name": "종아리", "color": "indigo"},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["name"] == "종아리"
        assert patch_res.json()["color"] == "indigo"

        # Reorder
        all_groups = client.get(f"/api/trackers/{tracker_id}/muscle-groups").json()
        reversed_ids = [g["id"] for g in reversed(all_groups)]
        reorder_res = client.put(
            f"/api/trackers/{tracker_id}/muscle-groups/reorder",
            json={"muscle_group_ids": reversed_ids},
        )
        assert reorder_res.status_code == 200
        assert [g["id"] for g in reorder_res.json()] == reversed_ids

        # Invalid reorder set -> 422
        bad_reorder = client.put(
            f"/api/trackers/{tracker_id}/muscle-groups/reorder",
            json={"muscle_group_ids": reversed_ids[:-1]},
        )
        assert bad_reorder.status_code == 422

        # Viewer can read, cannot mutate
        _login_as(client, db_session, viewer)
        assert client.get(f"/api/trackers/{tracker_id}/muscle-groups").status_code == 200
        assert (
            client.post(
                f"/api/trackers/{tracker_id}/muscle-groups",
                json={"name": "목", "color": "slate"},
            ).status_code
            == 403
        )
        assert (
            client.patch(
                f"/api/trackers/{tracker_id}/muscle-groups/{created['id']}",
                json={"name": "목"},
            ).status_code
            == 403
        )
        assert (
            client.put(
                f"/api/trackers/{tracker_id}/muscle-groups/reorder",
                json={"muscle_group_ids": reversed_ids},
            ).status_code
            == 403
        )
        assert (
            client.delete(
                f"/api/trackers/{tracker_id}/muscle-groups/{created['id']}"
            ).status_code
            == 403
        )

        # Outsider cannot read (404 to hide tracker existence)
        _login_as(client, db_session, outsider)
        assert client.get(f"/api/trackers/{tracker_id}/muscle-groups").status_code == 404

        # Owner deletes
        _login_as(client, db_session, owner)
        del_res = client.delete(f"/api/trackers/{tracker_id}/muscle-groups/{created['id']}")
        assert del_res.status_code == 204
        assert client.delete(f"/api/trackers/{tracker_id}/muscle-groups/{created['id']}").status_code == 404

        reasons = [data["reason"] for _, event, data in published if event == "muscle_groups_updated"]
        assert reasons == [
            "muscle_group_created",
            "muscle_group_updated",
            "muscle_groups_reordered",
            "muscle_group_deleted",
        ]
    finally:
        broker.publish = orig_publish


def test_activity_type_muscle_group_assignment_and_on_delete_set_null(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _, _, _ = _setup_workout_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    # Create a second workout tracker and a babycare tracker
    other_workout = client.post(
        "/api/trackers", json={"category": "workout", "name": "다른 운동"}
    ).json()
    babycare = client.post(
        "/api/trackers", json={"category": "babycare", "name": "아기 돌봄"}
    ).json()

    groups = client.get(f"/api/trackers/{tracker_id}/muscle-groups").json()
    chest_id = next(g["id"] for g in groups if g["name"] == "가슴")
    back_id = next(g["id"] for g in groups if g["name"] == "등")
    other_groups = client.get(f"/api/trackers/{other_workout['id']}/muscle-groups").json()
    other_group_id = other_groups[0]["id"]

    # Create activity type with valid muscle_group_id
    bench_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "벤치프레스",
            "supports_timer": False,
            "standalone": False,
            "template_fields": {"sets": True, "reps": False, "memo": True},
            "color": "rose",
            "muscle_group_id": chest_id,
            "field_schema": [],
        },
    )
    assert bench_res.status_code == 201
    bench = bench_res.json()
    assert bench["muscle_group_id"] == chest_id

    # Cross-tracker muscle_group_id -> 422
    cross_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "풀업",
            "supports_timer": False,
            "muscle_group_id": other_group_id,
            "field_schema": [],
        },
    )
    assert cross_res.status_code == 422

    # Non-workout tracker with muscle_group_id -> 422
    non_workout_at = client.post(
        f"/api/trackers/{babycare['id']}/activity-types",
        json={
            "name": "산책",
            "supports_timer": False,
            "muscle_group_id": chest_id,
            "field_schema": [],
        },
    )
    assert non_workout_at.status_code == 422

    # Update muscle_group_id to another group in same tracker
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{bench['id']}",
        json={"muscle_group_id": back_id},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["muscle_group_id"] == back_id

    # Update with cross-tracker muscle_group_id -> 422
    bad_patch = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{bench['id']}",
        json={"muscle_group_id": other_group_id},
    )
    assert bad_patch.status_code == 422

    # Delete back_id -> bench.muscle_group_id becomes NULL
    del_res = client.delete(f"/api/trackers/{tracker_id}/muscle-groups/{back_id}")
    assert del_res.status_code == 204

    at_list = client.get(f"/api/trackers/{tracker_id}/activity-types").json()
    bench_after = next(a for a in at_list if a["id"] == bench["id"])
    assert bench_after["muscle_group_id"] is None

    # Can also explicitly clear muscle_group_id with null
    relink = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{bench['id']}",
        json={"muscle_group_id": chest_id},
    )
    assert relink.status_code == 200
    assert relink.json()["muscle_group_id"] == chest_id

    clear_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{bench['id']}",
        json={"muscle_group_id": None},
    )
    assert clear_res.status_code == 200
    assert clear_res.json()["muscle_group_id"] is None

