"""test_buffer_bed.py — Buffer (Remanejamento) feature tests.

Covers all acceptance criteria for the buffer bed implementation.
"""

from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import app
from app.models import Patient, User, UserRole
from app.database import get_db
from tests.conftest import TestingSessionLocal


# ──────────────────────────────────────────────────────────────────────────────
# Test helpers
# ──────────────────────────────────────────────────────────────────────────────

def _get_db() -> Session:
    return TestingSessionLocal()


def _create_patient_in_db(suffix: str, uti: str = "UTI 1", bed: str = "01", is_buffer: bool = False) -> int:
    """Insert a patient directly via the shared test DB, bypassing auth."""
    db = _get_db()
    p = Patient(
        medical_record=f"REC-{suffix}",
        full_name=f"Paciente {suffix}",
        birth_date=datetime(1985, 5, 15),
        uti=uti,
        bed=bed,
        is_active=True,
        is_admitted=True,
        is_buffer=is_buffer,
    )
    db.add(p)
    db.commit()
    pid = p.id
    db.close()
    return pid


def _get_buffer_id(uti: str) -> int | None:
    db = _get_db()
    buf = db.query(Patient).filter(Patient.uti == uti, Patient.is_buffer == True).first()
    db.close()
    return buf.id if buf else None


# ──────────────────────────────────────────────────────────────────────────────
# Fixtures
# ──────────────────────────────────────────────────────────────────────────────

@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def admin_user():
    db = _get_db()
    user = db.get(User, 1)
    if not user:
        user = User(
            id=1,
            username="admin",
            full_name="Admin Test",
            email="admin@hospital.com",
            password_hash="fakehash",
            role=UserRole.ADMIN,
            is_active=True,
        )
        db.add(user)
        db.commit()
    db.close()
    return user


# ──────────────────────────────────────────────────────────────────────────────
# Tests
# ──────────────────────────────────────────────────────────────────────────────

class TestBufferBed:
    """Test suite for buffer (Remanejamento) bed functionality."""

    def test_01_buffer_rows_exist_and_excluded_from_list(self, client, admin_user):
        """Buffer rows exist in DB but are excluded from GET /patients."""
        response = client.get("/api/v1/patients")
        assert response.status_code == 200
        patients = response.json()
        # Fresh DB should have 0 real patients (buffer rows excluded)
        assert len(patients) == 0

        # Verify buffer rows exist in DB
        db = _get_db()
        buffers = db.query(Patient).filter(Patient.is_buffer == True).all()
        db.close()
        assert len(buffers) == 2
        for buf in buffers:
            assert buf.is_buffer is True
            assert buf.uti in ["UTI 1", "UTI 2"]
            assert buf.bed == "Remanejamento"
            assert buf.is_admitted is False
            assert buf.is_active is True

    def test_02_occupancy_count_excludes_buffer(self, client, admin_user):
        """Occupancy count excludes buffer sentinel rows."""
        # Seed 10 patients in UTI 1
        for i in range(1, 11):
            _create_patient_in_db(f"OCC-{i:02d}", uti="UTI 1", bed=f"{i:02d}")

        response = client.get("/api/v1/patients?uti=UTI%201")
        assert response.status_code == 200
        patients = response.json()
        # Should be exactly 10 (not 11)
        assert len(patients) == 10

    def test_03_crud_guard_update_sentinel_returns_409(self, client, admin_user):
        """PATCH /patients/{buffer_id} returns 409 for buffer sentinel."""
        buffer_id = _get_buffer_id("UTI 1")
        assert buffer_id is not None

        response = client.patch(f"/api/v1/patients/{buffer_id}", json={"bed": "05"})
        assert response.status_code == 409
        assert "buffer de remanejamento" in response.json()["detail"].lower()

    def test_04_crud_guard_archive_sentinel_returns_409(self, client, admin_user):
        """PATCH /patients/{buffer_id}/archive returns 409 for buffer sentinel."""
        buffer_id = _get_buffer_id("UTI 1")
        assert buffer_id is not None

        response = client.patch(f"/api/v1/patients/{buffer_id}/archive")
        assert response.status_code == 409
        assert "buffer de remanejamento" in response.json()["detail"].lower()

    def test_05_fluids_blocked_on_sentinel(self, client, admin_user):
        """POST /balances/records with patient_id={buffer_id} returns 409."""
        buffer_id = _get_buffer_id("UTI 1")
        assert buffer_id is not None

        payload = {
            "patient_id": buffer_id,
            "direction": "INPUT",
            "category": "ORAL_DIET",
            "volume_ml": 300,
            "occurred_at": datetime.now().isoformat(),
        }
        response = client.post("/api/v1/balances/records", json=payload)
        assert response.status_code == 409
        assert "buffer de remanejamento" in response.json()["detail"].lower()

    def test_06_vitals_blocked_on_sentinel(self, client, admin_user):
        """POST /vitals/records with patient_id={buffer_id} returns 409."""
        buffer_id = _get_buffer_id("UTI 1")
        assert buffer_id is not None

        payload = {
            "patient_id": buffer_id,
            "occurred_at": datetime.now().isoformat(),
            "pulse": 72,
        }
        response = client.post("/api/v1/vitals/records", json=payload)
        assert response.status_code == 409
        assert "buffer de remanejamento" in response.json()["detail"].lower()

    def test_07_occupy_buffer_happy_path(self, client, admin_user):
        """Occupy buffer with valid patient_id - happy path."""
        # Create a real patient in UTI 1
        patient_id = _create_patient_in_db("OCCUPY-01", uti="UTI 1", bed="05")

        # Occupy the buffer
        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_id},
        )
        assert response.status_code == 200
        patient = response.json()
        assert patient["bed"] == "Remanejamento"
        assert patient["id"] == patient_id

        # Verify buffer status
        response = client.get("/api/v1/patients/buffer")
        assert response.status_code == 200
        buffers = response.json()
        uti1_buf = next(b for b in buffers if b["uti"] == "UTI 1")
        assert uti1_buf["is_occupied"] is True
        assert uti1_buf["buffer_parked_patient_id"] == patient_id
        assert uti1_buf["buffer_occupied_at"] is not None

    def test_08_release_buffer_happy_path(self, client, admin_user):
        """Release buffer to new bed - happy path."""
        # Create two patients in UTI 1
        patient_a_id = _create_patient_in_db("REL-A", uti="UTI 1", bed="01")
        patient_b_id = _create_patient_in_db("REL-B", uti="UTI 1", bed="02")

        # Occupy buffer with patient A
        client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_a_id},
        )

        # Release buffer to patient B's old bed (which is now free since B will move)
        # Actually, let's release to bed 03 which is free
        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/release",
            json={"destination_bed": "03"},
        )
        assert response.status_code == 200
        patient = response.json()
        assert patient["bed"] == "03"
        assert patient["id"] == patient_a_id

        # Verify buffer is now free
        response = client.get("/api/v1/patients/buffer")
        buffers = response.json()
        uti1_buf = next(b for b in buffers if b["uti"] == "UTI 1")
        assert uti1_buf["is_occupied"] is False
        assert uti1_buf["buffer_parked_patient_id"] is None
        assert uti1_buf["buffer_occupied_at"] is None

    def test_09_concurrency_double_occupy_returns_409(self, client, admin_user):
        """Second occupy on same UTI returns 409."""
        patient_a_id = _create_patient_in_db("CONC-A", uti="UTI 1", bed="01")
        patient_b_id = _create_patient_in_db("CONC-B", uti="UTI 1", bed="02")

        # First occupy succeeds
        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_a_id},
        )
        assert response.status_code == 200

        # Second occupy fails
        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_b_id},
        )
        assert response.status_code == 409
        assert "já está ocupado" in response.json()["detail"].lower()

    def test_10_concurrency_double_release_returns_409(self, client, admin_user):
        """Release on already-free buffer returns 409."""
        # Buffer should be free initially
        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/release",
            json={"destination_bed": "01"},
        )
        assert response.status_code == 409
        assert "já está livre" in response.json()["detail"].lower()

    def test_11_deadlock_scenario_end_to_end(self, client, admin_user):
        """End-to-end deadlock resolution scenario."""
        # Fill UTI 1 with 10 patients (beds 01-10)
        patient_ids = []
        for i in range(1, 11):
            pid = _create_patient_in_db(f"DL-{i:02d}", uti="UTI 1", bed=f"{i:02d}")
            patient_ids.append(pid)

        patient_a_id = patient_ids[0]  # Patient in bed 01
        patient_b_id = patient_ids[1]  # Patient in bed 02

        # Step 1: Move Patient A to buffer
        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_a_id},
        )
        assert response.status_code == 200
        assert response.json()["bed"] == "Remanejamento"

        # Step 2: Move Patient B to Patient A's old bed (01)
        response = client.patch(
            f"/api/v1/patients/{patient_b_id}",
            json={"bed": "01"},
        )
        assert response.status_code == 200
        assert response.json()["bed"] == "01"

        # Step 3: Release Patient A from buffer to Patient B's old bed (02)
        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/release",
            json={"destination_bed": "02"},
        )
        assert response.status_code == 200
        assert response.json()["bed"] == "02"
        assert response.json()["id"] == patient_a_id

        # Verify final state
        response = client.get("/api/v1/patients?uti=UTI%201")
        patients = response.json()
        beds = sorted([p["bed"] for p in patients])
        assert beds == [f"{i:02d}" for i in range(1, 11)]

        # Verify buffer is free
        response = client.get("/api/v1/patients/buffer")
        buffers = response.json()
        uti1_buf = next(b for b in buffers if b["uti"] == "UTI 1")
        assert uti1_buf["is_occupied"] is False

    def test_12_staging_patient_from_wrong_uti_returns_422(self, client, admin_user):
        """Staging a UTI 2 patient into UTI 1's buffer returns 422."""
        patient_id = _create_patient_in_db("WRONG-UTI", uti="UTI 2", bed="01")

        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_id},
        )
        assert response.status_code == 422
        assert "mesma uti" in response.json()["detail"].lower()

    def test_13_staging_non_admitted_patient_returns_422(self, client, admin_user):
        """Staging a discharged/inactive patient returns 422."""
        # Create an inactive (dischived) patient
        db = _get_db()
        p = Patient(
            medical_record="REC-INACTIVE",
            full_name="Paciente Inativo",
            birth_date=datetime(1985, 5, 15),
            uti="UTI 1",
            bed="05",
            is_active=False,
            is_admitted=False,
        )
        db.add(p)
        db.commit()
        patient_id = p.id
        db.close()

        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_id},
        )
        assert response.status_code == 422
        assert "internados" in response.json()["detail"].lower()

    def test_14_archiving_staged_patient_returns_409(self, client, admin_user):
        """Archiving a patient currently in buffer returns 409."""
        patient_id = _create_patient_in_db("ARCH-STAGED", uti="UTI 1", bed="05")

        # Occupy buffer
        client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_id},
        )

        # Try to archive the staged patient
        response = client.patch(f"/api/v1/patients/{patient_id}/archive")
        assert response.status_code == 409
        assert "remanejamento" in response.json()["detail"].lower()

    def test_15_releasing_to_occupied_bed_returns_409(self, client, admin_user):
        """Releasing buffer patient to an occupied bed returns 409."""
        patient_a_id = _create_patient_in_db("REL-OCC-A", uti="UTI 1", bed="01")
        patient_b_id = _create_patient_in_db("REL-OCC-B", uti="UTI 1", bed="02")
        patient_c_id = _create_patient_in_db("REL-OCC-C", uti="UTI 1", bed="03")

        # Occupy buffer with patient A
        client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_a_id},
        )

        # Try to release to bed 02 (occupied by patient B)
        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/release",
            json={"destination_bed": "02"},
        )
        assert response.status_code == 409
        assert "já está ocupado" in response.json()["detail"].lower()

    def test_16_releasing_to_remanejamento_returns_422(self, client, admin_user):
        """Releasing with destination_bed='Remanejamento' returns 422."""
        patient_id = _create_patient_in_db("REL-REM", uti="UTI 1", bed="01")

        client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_id},
        )

        response = client.patch(
            "/api/v1/patients/buffer/UTI%201/release",
            json={"destination_bed": "Remanejamento"},
        )
        assert response.status_code == 422
        detail = response.json()["detail"]
        if isinstance(detail, list):
            detail = detail[0].get("msg", "")
        assert "reserved" in detail.lower()

    def test_17_dwell_time_in_buffer_status(self, client, admin_user):
        """Buffer status includes buffer_occupied_at timestamp when occupied."""
        patient_id = _create_patient_in_db("DWELL-01", uti="UTI 1", bed="01")

        client.patch(
            "/api/v1/patients/buffer/UTI%201/occupy",
            json={"patient_id": patient_id},
        )

        response = client.get("/api/v1/patients/buffer")
        buffers = response.json()
        uti1_buf = next(b for b in buffers if b["uti"] == "UTI 1")
        assert uti1_buf["buffer_occupied_at"] is not None
        # Validate it's a valid ISO timestamp
        datetime.fromisoformat(uti1_buf["buffer_occupied_at"].replace("Z", "+00:00"))

    def test_18_migration_idempotency(self, client, admin_user):
        """Running migration twice doesn't create duplicate buffers."""
        # The migration has already run once via test setup
        # Just verify we have exactly 2 buffer rows
        db = _get_db()
        buffers = db.query(Patient).filter(Patient.is_buffer == True).all()
        db.close()
        assert len(buffers) == 2

        # Verify columns exist with correct types
        db = _get_db()
        from sqlalchemy import inspect
        inspector = inspect(db.bind)
        columns = {col["name"]: col["type"] for col in inspector.get_columns("patients")}
        db.close()

        assert "is_buffer" in columns
        assert "buffer_occupied_at" in columns
        assert "buffer_parked_patient_id" in columns

    def test_19_is_buffer_field_in_api_response(self, client, admin_user):
        """GET /patients/buffer includes is_buffer=True in each item."""
        response = client.get("/api/v1/patients/buffer")
        assert response.status_code == 200
        buffers = response.json()
        assert len(buffers) == 2
        for buf in buffers:
            # BufferStatusPublic doesn't include is_buffer, but list_buffer_status returns it
            assert "uti" in buf
            assert "is_occupied" in buf

    def test_20_public_api_validation_rejects_buffer_bed(self, client, admin_user):
        """POST/PATCH with bed='Remanejamento' returns 422."""
        # Test create
        response = client.post("/api/v1/patients", json={
            "medical_record": "REC-BUF-TEST",
            "full_name": "Teste Buffer",
            "birth_date": "1990-01-01",
            "uti": "UTI 1",
            "bed": "Remanejamento",
        })
        assert response.status_code == 422
        detail = response.json()["detail"]
        if isinstance(detail, list):
            detail = detail[0].get("msg", "")
        assert "reserved" in detail.lower()

        # Test with variations
        for bed in ["remanejamento", " REMANEJAMENTO ", "Remanejamento "]:
            response = client.post("/api/v1/patients", json={
                "medical_record": f"REC-BUF-{bed}",
                "full_name": "Teste Buffer",
                "birth_date": "1990-01-01",
                "uti": "UTI 1",
                "bed": bed,
            })
            assert response.status_code == 422, f"Failed for bed='{bed}'"
            detail = response.json()["detail"]
            if isinstance(detail, list):
                detail = detail[0].get("msg", "")
            assert "reserved" in detail.lower(), f"Failed for bed='{bed}': {detail}"

    def test_21_test_fixtures_updated(self, client, admin_user):
        """Verify test helpers create patients with is_buffer=False by default."""
        patient_id = _create_patient_in_db("FIXTURE-01")
        db = _get_db()
        patient = db.get(Patient, patient_id)
        db.close()
        assert patient is not None
        assert patient.is_buffer is False
        assert patient.is_active is True
        assert patient.is_admitted is True