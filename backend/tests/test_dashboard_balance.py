from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from app.models import FluidDirection, FluidRecord, FluidType
from app.utils.time_windows import HOSPITAL_TZ, get_active_shift_date
from tests.conftest import TestingSessionLocal


def _create_patient(client, medical_record: str, bed: str = "02", uti: str = "UTI 1") -> int:
    res = client.post(
        "/api/v1/patients",
        json={
            "medical_record": medical_record,
            "full_name": "José Renato da Silva",
            "birth_date": "1968-05-12",
            "uti": uti,
            "bed": bed,
            "health_insurance": "SUS",
        },
    )
    assert res.status_code == 201
    return res.json()["id"]


def test_dashboard_daily_balance_aggregates_intakes_outputs_and_tz_edge_cases(client):
    patient_id = _create_patient(client, "REC-DASH-01", bed="02", uti="UTI 1")
    target_date = "2026-12-30"

    # Realistic intake + output records across the 07:00-07:00 clinical shift,
    # including naive local time, explicit America/Sao_Paulo (-03:00), and UTC (Z)
    # late-evening / early-morning timestamps.
    records = [
        # 2026-12-30 08:00 local (naive) -> +250 mL intake
        {
            "direction": "INPUT",
            "category": "IV_HYDRATION",
            "volume_ml": 250,
            "occurred_at": "2026-12-30T08:00:00",
        },
        # 2026-12-30 14:00 -03:00 (explicit BRT) -> +150 mL intake
        {
            "direction": "INPUT",
            "category": "ENTERAL_DIET",
            "volume_ml": 150,
            "occurred_at": "2026-12-30T14:00:00-03:00",
        },
        # 2026-12-30 23:30 -03:00 sent as UTC (2026-12-31T02:30:00Z) -> +100 mL intake
        {
            "direction": "INPUT",
            "category": "MEDICATION",
            "volume_ml": 100,
            "occurred_at": "2026-12-31T02:30:00Z",
        },
        # 2026-12-31 04:00 -03:00 (pre-07:00 night shift, still 2026-12-30 shift) -> +200 mL output
        {
            "direction": "OUTPUT",
            "category": "URINE",
            "volume_ml": 200,
            "occurred_at": "2026-12-31T04:00:00-03:00",
        },
        # 2026-12-31 06:00 -03:00 sent as UTC (2026-12-31T09:00:00Z) -> +125 mL output
        {
            "direction": "OUTPUT",
            "category": "DRAIN",
            "volume_ml": 125,
            "occurred_at": "2026-12-31T09:00:00Z",
        },
        # Outside window: 2026-12-30 06:00 local (belongs to 2026-12-29 shift) -> must NOT count
        {
            "direction": "INPUT",
            "category": "IV_HYDRATION",
            "volume_ml": 999,
            "occurred_at": "2026-12-30T06:00:00",
        },
        # Outside window: 2026-12-31 07:00 local (belongs to 2026-12-31 shift) -> must NOT count
        {
            "direction": "OUTPUT",
            "category": "URINE",
            "volume_ml": 888,
            "occurred_at": "2026-12-31T07:00:00",
        },
    ]

    for rec in records:
        res = client.post(
            "/api/v1/balances/records",
            json={"patient_id": patient_id, **rec},
        )
        assert res.status_code == 201, res.text

    res = client.get(f"/api/v1/balances/patients/{patient_id}/daily?target_date={target_date}")
    assert res.status_code == 200
    data = res.json()

    # Entradas = 250 + 150 + 100 = 500 mL
    # Saídas   = 200 + 125       = 325 mL
    # Saldo    = 500 - 325       = +175 mL
    assert data["patient_id"] == patient_id
    assert data["date"] == target_date
    assert data["input_ml"] == 500
    assert data["output_ml"] == 325
    assert data["balance_ml"] == 175
    assert data["status"] == "POSITIVO"


def test_dashboard_daily_balance_negative_output_stored_returns_positive_magnitude(client):
    patient_id = _create_patient(client, "REC-DASH-NEG", bed="04", uti="UTI 2")
    target_date = "2026-12-30"

    db = TestingSessionLocal()
    try:
        db.add(
            FluidRecord(
                patient_id=patient_id,
                registered_by_id=1,
                direction=FluidDirection.INPUT,
                category=FluidType.IV_HYDRATION,
                volume_ml=400.0,
                occurred_at=datetime(2026, 12, 30, 9, 0, 0),
            )
        )
        db.add(
            FluidRecord(
                patient_id=patient_id,
                registered_by_id=1,
                direction=FluidDirection.OUTPUT,
                category=FluidType.URINE,
                volume_ml=-250.0,
                occurred_at=datetime(2026, 12, 30, 10, 0, 0),
            )
        )
        db.commit()
    finally:
        db.close()

    res = client.get(f"/api/v1/balances/patients/{patient_id}/daily?target_date={target_date}")
    assert res.status_code == 200
    data = res.json()
    assert data["input_ml"] == 400
    assert data["output_ml"] == 250
    assert data["balance_ml"] == 150


def test_get_active_shift_date_handles_utc_evening_and_pre_0700_rollover():
    # 22:30 BRT on 2026-12-30 == 01:30 UTC on 2026-12-31 -> still 2026-12-30 shift
    late_evening_utc = datetime(2026, 12, 31, 1, 30, tzinfo=timezone.utc)
    assert get_active_shift_date(late_evening_utc) == date(2026, 12, 30)

    # 04:00 BRT on 2026-12-31 -> before 07:00 rollover -> still 2026-12-30 shift
    pre_rollover_brt = datetime(2026, 12, 31, 4, 0, tzinfo=HOSPITAL_TZ)
    assert get_active_shift_date(pre_rollover_brt) == date(2026, 12, 30)

    # 07:00 BRT on 2026-12-31 -> new shift begins -> 2026-12-31
    at_rollover_brt = datetime(2026, 12, 31, 7, 0, tzinfo=ZoneInfo("America/Sao_Paulo"))
    assert get_active_shift_date(at_rollover_brt) == date(2026, 12, 31)


def test_daily_balance_defaults_to_active_shift_when_target_date_omitted(client):
    patient_id = _create_patient(client, "REC-DASH-DEFAULT", bed="05", uti="UTI 2")
    res = client.get(f"/api/v1/balances/patients/{patient_id}/daily")
    assert res.status_code == 200
    data = res.json()
    assert data["date"] == get_active_shift_date().isoformat()
    assert data["input_ml"] == 0
    assert data["output_ml"] == 0
    assert data["balance_ml"] == 0
