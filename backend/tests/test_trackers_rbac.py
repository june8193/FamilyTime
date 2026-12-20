from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth.sessions import create_db_session
from app.models import Member


def _make_member(
    db_session: Session,
    email: str,
    display_name: str,
    *,
    is_system_admin: bool = False,
) -> Member:
    member = Member(
        email=email,
        display_name=display_name,
        is_active=True,
        is_system_admin=is_system_admin,
        is_initial_admin=False,
    )
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)
    return member


def _login_as(client: TestClient, db_session: Session, member: Member) -> None:
    session = create_db_session(db_session, member, ttl_days=180)
    client.cookies.set("familytime_session", session.id)


def test_unauthenticated_tracker_requests_return_401_and_subjects_removed(
    client: TestClient,
) -> None:
    assert client.get("/api/trackers").status_code == 401
    assert client.get("/api/trackers/1").status_code == 401
    assert client.get("/api/members/directory").status_code == 401
    assert client.get("/api/subjects").status_code == 404
    assert client.post("/api/subjects", json={"name": "장현"}).status_code == 404


def test_tracker_isolation_hides_unassigned_resources(
    client: TestClient, db_session: Session
) -> None:
    owner = _make_member(db_session, "dad@family.org", "아빠")
    aunt = _make_member(db_session, "aunt@family.org", "고모")
    outsider = _make_member(db_session, "grandpa@family.org", "할아버지")

    _login_as(client, db_session, owner)

    tr1_res = client.post(
        "/api/trackers",
        json={"category": "babycare", "name": "장현 육아", "birth_date": "2026-06-15"},
    )
    assert tr1_res.status_code == 201
    tr1 = tr1_res.json()
    tr1_id = tr1["id"]
    assert tr1["my_role"] == "Owner"
    assert tr1["birth_date"] == "2026-06-15"
    assert "subject_id" not in tr1
    assert "subject" not in tr1

    tr2_res = client.post(
        "/api/trackers",
        json={"category": "babycare", "name": "장준 육아"},
    )
    assert tr2_res.status_code == 201
    tr2_id = tr2_res.json()["id"]
    assert tr2_res.json()["birth_date"] is None

    # Assign aunt as Viewer on Tracker 1 ONLY (not Tracker 2)
    assign_res = client.post(
        f"/api/trackers/{tr1_id}/members",
        json={"member_id": aunt.id, "role": "Viewer"},
    )
    assert assign_res.status_code == 201

    # Aunt sees only Tracker 1; Tracker 2 is completely hidden
    _login_as(client, db_session, aunt)
    aunt_trackers = client.get("/api/trackers")
    assert aunt_trackers.status_code == 200
    assert len(aunt_trackers.json()) == 1
    assert aunt_trackers.json()[0]["id"] == tr1_id
    assert aunt_trackers.json()[0]["my_role"] == "Viewer"
    assert aunt_trackers.json()[0]["birth_date"] == "2026-06-15"

    # Direct access to unassigned Tracker 2 is blocked (404 to hide existence)
    assert client.get(f"/api/trackers/{tr2_id}").status_code == 404
    assert client.get(f"/api/trackers/{tr2_id}/activity-types").status_code == 404
    assert client.get(f"/api/trackers/{tr2_id}/members").status_code == 404

    # Outsider sees 0 trackers
    _login_as(client, db_session, outsider)
    assert client.get("/api/trackers").json() == []
    assert client.get(f"/api/trackers/{tr1_id}").status_code == 404


def test_rbac_viewer_cannot_write_and_only_owner_can_manage_settings_and_roles(
    client: TestClient, db_session: Session
) -> None:
    owner = _make_member(db_session, "dad@family.org", "아빠")
    co_owner = _make_member(db_session, "mom@family.org", "엄마")
    editor = _make_member(db_session, "grandma@family.org", "할머니")
    viewer = _make_member(db_session, "aunt@family.org", "고모")

    _login_as(client, db_session, owner)
    tracker = client.post(
        "/api/trackers",
        json={
            "category": "babycare",
            "name": "장현 육아",
            "birth_date": date(2026, 6, 15).isoformat(),
        },
    ).json()
    tid = tracker["id"]

    # Assign co-Owner, Editor, Viewer
    assert (
        client.post(f"/api/trackers/{tid}/members", json={"member_id": co_owner.id, "role": "Owner"})
        .status_code
        == 201
    )
    assert (
        client.post(f"/api/trackers/{tid}/members", json={"member_id": editor.id, "role": "Editor"})
        .status_code
        == 201
    )
    assert (
        client.post(f"/api/trackers/{tid}/members", json={"member_id": viewer.id, "role": "Viewer"})
        .status_code
        == 201
    )

    # Viewer can read tracker & 9 built-in activity types
    _login_as(client, db_session, viewer)
    detail_res = client.get(f"/api/trackers/{tid}")
    assert detail_res.status_code == 200
    assert detail_res.json()["my_role"] == "Viewer"
    assert detail_res.json()["birth_date"] == "2026-06-15"
    assert len(detail_res.json()["activity_types"]) == 9

    # Viewer write requests are rejected with 403
    assert client.patch(f"/api/trackers/{tid}", json={"name": "변경"}).status_code == 403
    assert (
        client.post(f"/api/trackers/{tid}/members", json={"member_id": viewer.id, "role": "Editor"})
        .status_code
        == 403
    )
    assert (
        client.patch(f"/api/trackers/{tid}/members/{editor.id}", json={"role": "Viewer"})
        .status_code
        == 403
    )
    assert client.delete(f"/api/trackers/{tid}/members/{editor.id}").status_code == 403
    assert client.delete(f"/api/trackers/{tid}").status_code == 403

    # Editor also cannot manage tracker settings or roles (403)
    _login_as(client, db_session, editor)
    assert client.patch(f"/api/trackers/{tid}", json={"name": "변경"}).status_code == 403
    assert (
        client.patch(f"/api/trackers/{tid}/members/{viewer.id}", json={"role": "Editor"})
        .status_code
        == 403
    )

    # Co-Owner CAN update tracker name, babycare birth_date, and manage roles
    _login_as(client, db_session, co_owner)
    patch_tr = client.patch(
        f"/api/trackers/{tid}",
        json={"name": "장현 육아 메인", "birth_date": "2026-06-16"},
    )
    assert patch_tr.status_code == 200
    assert patch_tr.json()["name"] == "장현 육아 메인"
    assert patch_tr.json()["birth_date"] == "2026-06-16"

    # Co-Owner promotes Viewer to Editor and removes Editor
    promote_res = client.patch(
        f"/api/trackers/{tid}/members/{viewer.id}", json={"role": "Editor"}
    )
    assert promote_res.status_code == 200
    assert promote_res.json()["role"] == "Editor"

    del_res = client.delete(f"/api/trackers/{tid}/members/{editor.id}")
    assert del_res.status_code == 204

    # Cannot demote or remove the last remaining Owner
    assert client.delete(f"/api/trackers/{tid}/members/{owner.id}").status_code == 204
    last_owner_demote = client.patch(
        f"/api/trackers/{tid}/members/{co_owner.id}", json={"role": "Editor"}
    )
    assert last_owner_demote.status_code == 409
    last_owner_delete = client.delete(f"/api/trackers/{tid}/members/{co_owner.id}")
    assert last_owner_delete.status_code == 409


@pytest.mark.parametrize("category", ["babycare", "workout", "general"])
def test_tracker_categories_supported_and_immutable(
    client: TestClient, db_session: Session, category: str
) -> None:
    owner = _make_member(db_session, "dad@family.org", "아빠")
    _login_as(client, db_session, owner)

    res = client.post(
        "/api/trackers",
        json={"category": category, "name": f"{category} 트래커"},
    )
    assert res.status_code == 201
    tracker = res.json()
    assert tracker["category"] == category

    # Attempting to change category via PATCH must fail with 422 and preserve category
    other_cat = "general" if category != "general" else "workout"
    patch_res = client.patch(
        f"/api/trackers/{tracker['id']}",
        json={"category": other_cat},
    )
    assert patch_res.status_code == 422

    fetched = client.get(f"/api/trackers/{tracker['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["category"] == category


def test_invalid_category_and_non_babycare_birth_date_rejected_with_422(
    client: TestClient, db_session: Session
) -> None:
    owner = _make_member(db_session, "dad@family.org", "아빠")
    _login_as(client, db_session, owner)

    invalid_cat = client.post(
        "/api/trackers",
        json={"category": "unknown_category", "name": "알 수 없는 트래커"},
    )
    assert invalid_cat.status_code == 422

    workout_with_bday = client.post(
        "/api/trackers",
        json={"category": "workout", "name": "내 운동", "birth_date": "2020-01-01"},
    )
    assert workout_with_bday.status_code == 422

    workout = client.post(
        "/api/trackers",
        json={"category": "workout", "name": "내 운동"},
    ).json()
    patch_bday = client.patch(
        f"/api/trackers/{workout['id']}",
        json={"birth_date": "2020-01-01"},
    )
    assert patch_bday.status_code == 422


def test_create_tracker_assigns_initial_members_atomically_and_preserves_backwards_compat(
    client: TestClient, db_session: Session
) -> None:
    dad = _make_member(db_session, "dad@family.org", "아빠")
    mom = _make_member(db_session, "mom@family.org", "엄마")
    grandma = _make_member(db_session, "grandma@family.org", "할머니")
    aunt = _make_member(db_session, "aunt@family.org", "고모")

    _login_as(client, db_session, dad)

    # Empty members list behaves identically to omitting members
    tr_empty_res = client.post(
        "/api/trackers",
        json={"category": "babycare", "name": "아빠 전용", "members": []},
    )
    assert tr_empty_res.status_code == 201
    assert tr_empty_res.json()["my_role"] == "Owner"

    # Create tracker with initial family roles
    tr_shared_res = client.post(
        "/api/trackers",
        json={
            "category": "babycare",
            "name": "장현 육아",
            "members": [
                {"member_id": mom.id, "role": "Owner"},
                {"member_id": grandma.id, "role": "Editor"},
                {"member_id": aunt.id, "role": "Viewer"},
            ],
        },
    )
    assert tr_shared_res.status_code == 201
    shared_id = tr_shared_res.json()["id"]
    assert tr_shared_res.json()["my_role"] == "Owner"

    for member, expected_role in [(mom, "Owner"), (grandma, "Editor"), (aunt, "Viewer")]:
        _login_as(client, db_session, member)
        trackers = client.get("/api/trackers").json()
        assert [(t["id"], t["my_role"]) for t in trackers] == [(shared_id, expected_role)]


def test_create_tracker_rejects_duplicate_or_creator_member_id_with_422(
    client: TestClient, db_session: Session
) -> None:
    dad = _make_member(db_session, "dad@family.org", "아빠")
    mom = _make_member(db_session, "mom@family.org", "엄마")

    _login_as(client, db_session, dad)

    dup_res = client.post(
        "/api/trackers",
        json={
            "category": "babycare",
            "name": "중복 테스트",
            "members": [
                {"member_id": mom.id, "role": "Editor"},
                {"member_id": mom.id, "role": "Viewer"},
            ],
        },
    )
    assert dup_res.status_code == 422

    self_res = client.post(
        "/api/trackers",
        json={
            "category": "babycare",
            "name": "본인 포함 테스트",
            "members": [{"member_id": dad.id, "role": "Viewer"}],
        },
    )
    assert self_res.status_code == 422

    assert client.get("/api/trackers").json() == []


def test_create_tracker_rejects_missing_or_inactive_member_with_404_and_rolls_back(
    client: TestClient, db_session: Session
) -> None:
    dad = _make_member(db_session, "dad@family.org", "아빠")
    mom = _make_member(db_session, "mom@family.org", "엄마")
    inactive = Member(
        email="inactive@family.org",
        display_name="비활성",
        is_active=False,
        is_system_admin=False,
        is_initial_admin=False,
    )
    db_session.add(inactive)
    db_session.commit()
    db_session.refresh(inactive)

    _login_as(client, db_session, dad)

    missing_res = client.post(
        "/api/trackers",
        json={
            "category": "babycare",
            "name": "없는 멤버",
            "members": [
                {"member_id": mom.id, "role": "Editor"},
                {"member_id": 999999, "role": "Viewer"},
            ],
        },
    )
    assert missing_res.status_code == 404

    inactive_res = client.post(
        "/api/trackers",
        json={
            "category": "babycare",
            "name": "비활성 멤버",
            "members": [
                {"member_id": mom.id, "role": "Editor"},
                {"member_id": inactive.id, "role": "Viewer"},
            ],
        },
    )
    assert inactive_res.status_code == 404

    assert client.get("/api/trackers").json() == []
    _login_as(client, db_session, mom)
    assert client.get("/api/trackers").json() == []
