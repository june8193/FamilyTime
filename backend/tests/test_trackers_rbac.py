from datetime import date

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


def test_unauthenticated_tracker_and_subject_requests_return_401(client: TestClient) -> None:
    assert client.get("/api/subjects").status_code == 401
    assert client.get("/api/trackers").status_code == 401
    assert client.get("/api/trackers/1").status_code == 401
    assert client.get("/api/members/directory").status_code == 401


def test_subject_and_tracker_isolation_hides_unassigned_resources(
    client: TestClient, db_session: Session
) -> None:
    owner = _make_member(db_session, "dad@family.org", "아빠")
    aunt = _make_member(db_session, "aunt@family.org", "고모")
    outsider = _make_member(db_session, "grandpa@family.org", "할아버지")

    _login_as(client, db_session, owner)

    # Create Subject 1 (장현) with birth_date and Tracker 1 (장현 육아)
    sub1_res = client.post(
        "/api/subjects", json={"name": "장현", "birth_date": "2026-06-15"}
    )
    assert sub1_res.status_code == 201
    sub1_id = sub1_res.json()["id"]

    tr1_res = client.post(
        "/api/trackers",
        json={"subject_id": sub1_id, "category": "babycare", "name": "장현 육아"},
    )
    assert tr1_res.status_code == 201
    tr1_id = tr1_res.json()["id"]
    assert tr1_res.json()["my_role"] == "Owner"

    # Create Subject 2 (장준) without birth_date and private Tracker 2 (장준 육아)
    sub2_res = client.post("/api/subjects", json={"name": "장준"})
    assert sub2_res.status_code == 201
    sub2_id = sub2_res.json()["id"]

    tr2_res = client.post(
        "/api/trackers",
        json={"subject_id": sub2_id, "category": "babycare", "name": "장준 육아"},
    )
    assert tr2_res.status_code == 201
    tr2_id = tr2_res.json()["id"]

    # Assign aunt as Viewer on Tracker 1 ONLY (not Tracker 2)
    assign_res = client.post(
        f"/api/trackers/{tr1_id}/members",
        json={"member_id": aunt.id, "role": "Viewer"},
    )
    assert assign_res.status_code == 201

    # Aunt sees only Subject 1 and Tracker 1; Subject 2 and Tracker 2 are completely hidden
    _login_as(client, db_session, aunt)
    aunt_subjects = client.get("/api/subjects")
    assert aunt_subjects.status_code == 200
    assert len(aunt_subjects.json()) == 1
    assert aunt_subjects.json()[0]["name"] == "장현"
    assert aunt_subjects.json()[0]["birth_date"] == "2026-06-15"
    assert len(aunt_subjects.json()[0]["trackers"]) == 1
    assert aunt_subjects.json()[0]["trackers"][0]["id"] == tr1_id
    assert aunt_subjects.json()[0]["trackers"][0]["my_role"] == "Viewer"

    aunt_trackers = client.get("/api/trackers")
    assert aunt_trackers.status_code == 200
    assert [t["id"] for t in aunt_trackers.json()] == [tr1_id]

    # Direct access to unassigned Tracker 2 is blocked (404 to hide existence)
    assert client.get(f"/api/trackers/{tr2_id}").status_code == 404
    assert client.get(f"/api/trackers/{tr2_id}/activity-types").status_code == 404
    assert client.get(f"/api/trackers/{tr2_id}/members").status_code == 404

    # Outsider sees 0 subjects and 0 trackers
    _login_as(client, db_session, outsider)
    assert client.get("/api/subjects").json() == []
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
    sub = client.post(
        "/api/subjects", json={"name": "장현", "birth_date": date(2026, 6, 15).isoformat()}
    ).json()
    tracker = client.post(
        "/api/trackers",
        json={"subject_id": sub["id"], "category": "babycare", "name": "장현 육아"},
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
    assert len(detail_res.json()["activity_types"]) == 9

    # Viewer write requests are rejected with 403
    assert client.patch(f"/api/trackers/{tid}", json={"name": "변경"}).status_code == 403
    assert client.patch(f"/api/subjects/{sub['id']}", json={"name": "변경"}).status_code == 403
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

    # Co-Owner CAN update tracker settings, subject birth_date, and manage roles
    _login_as(client, db_session, co_owner)
    patch_tr = client.patch(f"/api/trackers/{tid}", json={"name": "장현 육아 메인"})
    assert patch_tr.status_code == 200
    assert patch_tr.json()["name"] == "장현 육아 메인"

    patch_sub = client.patch(
        f"/api/subjects/{sub['id']}", json={"name": "장현이", "birth_date": "2026-06-16"}
    )
    assert patch_sub.status_code == 200
    assert patch_sub.json()["name"] == "장현이"
    assert patch_sub.json()["birth_date"] == "2026-06-16"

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
