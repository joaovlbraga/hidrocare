from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.models import FluidDirection, FluidRecord, FluidType, Patient, User, UserRole, VitalSignRecord
from app.security import hash_password


@pytest.fixture
def real_auth_client():
    """TestClient that keeps the test DB override but uses real JWT auth and RBAC."""
    old_overrides = app.dependency_overrides.copy()
    app.dependency_overrides = {get_db: old_overrides[get_db]}
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides = old_overrides


def _create_user_in_db(username: str, full_name: str, role: UserRole, password: str = "password123", is_active: bool = True) -> int:
    db_gen = app.dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        user = User(
            username=username,
            full_name=full_name,
            password_hash=hash_password(password),
            role=role,
            is_active=is_active,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user.id
    finally:
        db.close()


def _login_headers(client: TestClient, username: str, password: str = "password123") -> dict[str, str]:
    resp = client.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200, f"Login failed for {username}: {resp.text}"
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_developer_can_rename_assistencial_username(real_auth_client: TestClient):
    _create_user_in_db("dev.user", "Dev User", UserRole.DEVELOPER)
    nurse_id = _create_user_in_db("enf.maria", "Maria Silva", UserRole.CLINICAL)

    dev_headers = _login_headers(real_auth_client, "dev.user")
    resp = real_auth_client.patch(
        f"/api/v1/auth/users/{nurse_id}",
        json={"username": "  Enf.Maria.Silva  "},
        headers=dev_headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == nurse_id
    assert body["username"] == "enf.maria.silva"

    # Can log in with the new username and old username no longer works
    assert real_auth_client.post("/api/v1/auth/login", json={"username": "enf.maria", "password": "password123"}).status_code == 401
    assert real_auth_client.post("/api/v1/auth/login", json={"username": "enf.maria.silva", "password": "password123"}).status_code == 200


def test_developer_cannot_rename_non_clinical_or_invalid_username(real_auth_client: TestClient):
    _create_user_in_db("dev.user", "Dev User", UserRole.DEVELOPER)
    admin_id = _create_user_in_db("admin.user", "Admin User", UserRole.ADMIN)
    nurse_id = _create_user_in_db("enf.joao", "Joao Souza", UserRole.CLINICAL)

    dev_headers = _login_headers(real_auth_client, "dev.user")

    # Attempting to rename an ADMIN is forbidden
    resp_admin = real_auth_client.patch(
        f"/api/v1/auth/users/{admin_id}",
        json={"username": "admin.renamed"},
        headers=dev_headers,
    )
    assert resp_admin.status_code == 403

    # Empty / whitespace-only or spaces inside username rejected with 422
    resp_empty = real_auth_client.patch(
        f"/api/v1/auth/users/{nurse_id}",
        json={"username": "   "},
        headers=dev_headers,
    )
    assert resp_empty.status_code == 422

    resp_spaces = real_auth_client.patch(
        f"/api/v1/auth/users/{nurse_id}",
        json={"username": "enf joao"},
        headers=dev_headers,
    )
    assert resp_spaces.status_code == 422


def test_non_developer_roles_receive_403_for_rename_and_delete(real_auth_client: TestClient):
    _create_user_in_db("admin.user", "Admin User", UserRole.ADMIN)
    _create_user_in_db("enf.one", "Nurse One", UserRole.CLINICAL)
    target_id = _create_user_in_db("enf.two", "Nurse Two", UserRole.CLINICAL)

    admin_headers = _login_headers(real_auth_client, "admin.user")
    clinical_headers = _login_headers(real_auth_client, "enf.one")

    for headers in (admin_headers, clinical_headers):
        patch_resp = real_auth_client.patch(
            f"/api/v1/auth/users/{target_id}",
            json={"username": "enf.two.new"},
            headers=headers,
        )
        assert patch_resp.status_code == 403

        del_resp = real_auth_client.delete(
            f"/api/v1/auth/users/{target_id}",
            headers=headers,
        )
        assert del_resp.status_code == 403


def test_rename_to_existing_username_returns_409(real_auth_client: TestClient):
    _create_user_in_db("dev.user", "Dev User", UserRole.DEVELOPER)
    _create_user_in_db("enf.existing", "Existing Nurse", UserRole.CLINICAL)
    _create_user_in_db("enf.inactive", "Former Nurse", UserRole.CLINICAL, is_active=False)
    target_id = _create_user_in_db("enf.target", "Target Nurse", UserRole.CLINICAL)

    dev_headers = _login_headers(real_auth_client, "dev.user")

    # Conflict against active user
    resp_active = real_auth_client.patch(
        f"/api/v1/auth/users/{target_id}",
        json={"username": "enf.existing"},
        headers=dev_headers,
    )
    assert resp_active.status_code == 409
    assert "Já existe um usuário" in resp_active.json()["detail"]

    # Conflict against inactive (soft-deleted) user
    resp_inactive = real_auth_client.patch(
        f"/api/v1/auth/users/{target_id}",
        json={"username": "enf.inactive"},
        headers=dev_headers,
    )
    assert resp_inactive.status_code == 409
    assert "Já existe um usuário" in resp_inactive.json()["detail"]


def test_soft_delete_revokes_access_and_hides_from_default_list(real_auth_client: TestClient):
    _create_user_in_db("dev.user", "Dev User", UserRole.DEVELOPER)
    former_id = _create_user_in_db("enf.ex", "Ex Nurse", UserRole.CLINICAL)

    dev_headers = _login_headers(real_auth_client, "dev.user")
    former_headers = _login_headers(real_auth_client, "enf.ex")

    # Sanity check: former user's token works before soft-delete
    assert real_auth_client.get("/api/v1/auth/me", headers=former_headers).status_code == 200

    # Soft delete
    del_resp = real_auth_client.delete(f"/api/v1/auth/users/{former_id}", headers=dev_headers)
    assert del_resp.status_code == 204

    # Hidden from default GET /auth/users
    list_default = real_auth_client.get("/api/v1/auth/users", headers=dev_headers)
    assert list_default.status_code == 200
    assert all(u["id"] != former_id for u in list_default.json())

    # Visible when include_inactive=true
    list_all = real_auth_client.get("/api/v1/auth/users?include_inactive=true", headers=dev_headers)
    assert list_all.status_code == 200
    inactive_matches = [u for u in list_all.json() if u["id"] == former_id]
    assert len(inactive_matches) == 1
    assert inactive_matches[0]["is_active"] is False

    # Cannot log in anymore
    login_resp = real_auth_client.post("/api/v1/auth/login", json={"username": "enf.ex", "password": "password123"})
    assert login_resp.status_code == 401
    assert login_resp.json()["detail"] == "Usuário inativo ou removido"

    # Previously issued JWT is immediately rejected with 401
    me_resp = real_auth_client.get("/api/v1/auth/me", headers=former_headers)
    assert me_resp.status_code == 401


def test_developer_cannot_delete_self(real_auth_client: TestClient):
    dev_id = _create_user_in_db("dev.self", "Dev Self", UserRole.DEVELOPER)
    dev_headers = _login_headers(real_auth_client, "dev.self")

    resp = real_auth_client.delete(f"/api/v1/auth/users/{dev_id}", headers=dev_headers)
    assert resp.status_code == 400
    assert "próprio usuário" in resp.json()["detail"]


def test_clinical_records_remain_intact_after_user_soft_delete(real_auth_client: TestClient):
    _create_user_in_db("dev.user", "Dev User", UserRole.DEVELOPER)
    nurse_id = _create_user_in_db("enf.history", "History Nurse", UserRole.CLINICAL)

    db_gen = app.dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        patient = Patient(
            medical_record="PRONT-HIST-001",
            full_name="Paciente Historico",
            birth_date=date(1980, 5, 10),
            uti="UTI 1",
            bed="05",
            health_insurance="SUS",
            is_admitted=True,
            is_active=True,
            is_buffer=False,
        )
        db.add(patient)
        db.commit()
        db.refresh(patient)

        occurred_at = datetime(2026, 8, 5, 10, 0, 0)
        fluid = FluidRecord(
            patient_id=patient.id,
            registered_by_id=nurse_id,
            direction=FluidDirection.INPUT,
            category=FluidType.IV_HYDRATION,
            volume_ml=250.0,
            occurred_at=occurred_at,
            notes="SF 0.9%",
        )
        vital = VitalSignRecord(
            patient_id=patient.id,
            registered_by_id=nurse_id,
            occurred_at=occurred_at,
            pulse=78,
            blood_pressure="120/80",
            temperature=36.6,
            respiration=16,
            spo2=98,
        )
        db.add_all([fluid, vital])
        db.commit()
        patient_id = patient.id
    finally:
        db.close()

    dev_headers = _login_headers(real_auth_client, "dev.user")
    del_resp = real_auth_client.delete(f"/api/v1/auth/users/{nurse_id}", headers=dev_headers)
    assert del_resp.status_code == 204

    # Query patient records via API and verify both fluid and vital records remain intact
    records_resp = real_auth_client.get(
        f"/api/v1/balances/patients/{patient_id}/records?target_date=2026-08-05",
        headers=dev_headers,
    )
    assert records_resp.status_code == 200
    data = records_resp.json()
    assert len(data["fluids"]) == 1
    assert data["fluids"][0]["registered_by_id"] == nurse_id
    assert data["fluids"][0]["registered_by_name"] == "enf.history"
    assert data["fluids"][0]["volume_ml"] == 250

    assert len(data["vitals"]) == 1
    assert data["vitals"][0]["registered_by_id"] == nurse_id
    assert data["vitals"][0]["pulse"] == 78
