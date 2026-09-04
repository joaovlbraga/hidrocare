import logging
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session
from sqlalchemy.sql import func

from app.models import Patient
from app.schemas import PatientCreate, PatientUpdate

logger = logging.getLogger(__name__)

# Threshold for warning when a patient has been in the buffer too long
BUFFER_DWELL_WARN_MINUTES = 30


# ──────────────────────────────────────────────────────────────────────────────
# Centralized helpers — always exclude buffer sentinel rows from normal queries
# ──────────────────────────────────────────────────────────────────────────────

def real_patients_query():
    """Base filter excluding buffer sentinel rows. Use on every Patient query."""
    return Patient.is_buffer.is_(False)


def get_real_patient(db: Session, patient_id: int) -> Patient:
    """Fetch a non-buffer patient by ID.

    Raises:
        HTTPException 404 — patient not found or inactive
        HTTPException 409 — patient is a buffer sentinel row
    """
    patient = db.get(Patient, patient_id)
    if not patient or not patient.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paciente não encontrado")
    if patient.is_buffer:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este leito é um buffer de remanejamento do sistema e não pode receber operações diretas.",
        )
    return patient


def get_patient_for_buffer(db: Session, patient_id: int) -> Patient:
    """Fetch a patient for buffer staging (allows inactive but not buffer sentinel).

    Raises:
        HTTPException 404 — patient not found
        HTTPException 409 — patient is a buffer sentinel row
    """
    patient = db.get(Patient, patient_id)
    if not patient:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paciente não encontrado")
    if patient.is_buffer:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este leito é um buffer de remanejamento do sistema e não pode receber operações diretas.",
        )
    return patient


# ──────────────────────────────────────────────────────────────────────────────
# Standard patient CRUD
# ──────────────────────────────────────────────────────────────────────────────

def list_patients(db: Session, uti: str | None = None, bed: str | None = None):
    stmt = select(Patient).where(
        real_patients_query(),
        Patient.is_admitted.is_(True),
        Patient.is_active.is_(True),
    )
    if uti:
        stmt = stmt.where(Patient.uti == uti.strip())
    if bed:
        stmt = stmt.where(Patient.bed == bed.strip())
    stmt = stmt.order_by(Patient.uti, Patient.bed, Patient.full_name)
    return db.scalars(stmt).all()


def check_bed_occupancy(db: Session, uti: str, bed: str, exclude_patient_id: int | None = None):
    stmt = select(Patient).where(
        real_patients_query(),
        Patient.uti == uti,
        Patient.bed == bed,
        Patient.is_admitted.is_(True),
        Patient.is_active.is_(True),
    )
    if exclude_patient_id:
        stmt = stmt.where(Patient.id != exclude_patient_id)

    occupied = db.scalar(stmt)
    if occupied:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um paciente internado neste leito.",
        )


def create_patient(db: Session, payload: PatientCreate):
    existing = db.scalar(
        select(Patient).where(real_patients_query(), Patient.medical_record == payload.medical_record)
    )

    if existing is not None:
        # ── Scenario C — Active conflict ──────────────────────────────────────
        # The patient is already admitted and active. Block with an actionable
        # message naming the current unit and bed.
        if existing.is_active and existing.is_admitted:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Este paciente já está internado na {existing.uti}, leito {existing.bed}. "
                    "Faça a transferência em vez de um novo cadastro."
                ),
            )

        # ── Scenario B — Readmission (patient is inactive / discharged) ───────
        # Before reactivating, verify the requested bed is not occupied by a
        # *different* active patient (check_bed_occupancy excludes existing.id).
        check_bed_occupancy(db, payload.uti, payload.bed, exclude_patient_id=existing.id)

        # Reactivate in-place — preserves the same primary key so all historical
        # FluidRecord and VitalSignRecord rows remain linked automatically.
        existing.is_active = True
        existing.is_admitted = True
        existing.uti = payload.uti
        existing.bed = payload.bed
        existing.full_name = payload.full_name
        existing.birth_date = payload.birth_date
        existing.health_insurance = payload.health_insurance
        db.commit()
        db.refresh(existing)
        return existing

    # ── Scenario A — New patient ──────────────────────────────────────────────
    check_bed_occupancy(db, payload.uti, payload.bed)
    patient = Patient(**payload.model_dump())
    db.add(patient)
    db.commit()
    db.refresh(patient)
    return patient


def update_patient(db: Session, patient_id: int, payload: PatientUpdate):
    patient = get_real_patient(db, patient_id)

    update_data = payload.model_dump(exclude_unset=True)

    new_uti = update_data.get("uti", patient.uti)
    new_bed = update_data.get("bed", patient.bed)

    # Check occupancy only if uti or bed are being updated
    if "uti" in update_data or "bed" in update_data:
        check_bed_occupancy(db, new_uti, new_bed, exclude_patient_id=patient.id)

    for field, value in update_data.items():
        if value is not None:
            setattr(patient, field, value)

    db.commit()
    db.refresh(patient)
    return patient


def archive_patient(db: Session, patient_id: int):
    patient = get_real_patient(db, patient_id)

    # Block archiving a patient who is currently staged in a reallocation buffer
    is_parked = db.scalar(
        select(Patient.id).where(
            Patient.is_buffer.is_(True),
            Patient.buffer_parked_patient_id == patient_id,
        )
    )
    if is_parked:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Este paciente está atualmente no leito de remanejamento e deve ser liberado "
                "para um leito antes de ser arquivado ou desativado."
            ),
        )

    patient.is_active = False
    db.commit()
    db.refresh(patient)
    return patient


# ──────────────────────────────────────────────────────────────────────────────
# Buffer (Remanejamento) operations
# ──────────────────────────────────────────────────────────────────────────────

def list_buffer_status(db: Session):
    """Return all buffer sentinel rows with occupancy info. Warns on long dwell times."""
    sentinels = db.scalars(
        select(Patient).where(Patient.is_buffer.is_(True)).order_by(Patient.uti)
    ).all()

    results = []
    for sentinel in sentinels:
        is_occupied = sentinel.is_admitted and sentinel.buffer_parked_patient_id is not None

        if is_occupied and sentinel.buffer_occupied_at:
            now_utc = datetime.now(timezone.utc)
            occupied_at = sentinel.buffer_occupied_at
            if occupied_at.tzinfo is None:
                occupied_at = occupied_at.replace(tzinfo=timezone.utc)
            dwell_minutes = (now_utc - occupied_at).total_seconds() / 60
            if dwell_minutes > BUFFER_DWELL_WARN_MINUTES:
                logger.warning(
                    "Buffer sentinel for %s has been occupied for %.1f minutes (threshold: %d min). "
                    "Patient ID: %s",
                    sentinel.uti,
                    dwell_minutes,
                    BUFFER_DWELL_WARN_MINUTES,
                    sentinel.buffer_parked_patient_id,
                )

        results.append(
            {
                "uti": sentinel.uti,
                "is_occupied": is_occupied,
                "buffer_occupied_at": sentinel.buffer_occupied_at,
                "buffer_parked_patient_id": sentinel.buffer_parked_patient_id,
            }
        )

    return results


def stage_patient_to_buffer(db: Session, uti: str, patient_id: int):
    """Atomically move a real admitted patient into the UTI's reallocation buffer slot.

    The patient's bed is set to "Remanejamento" (bypassing Pydantic validation because
    this is a system-internal operation performed directly via ORM).
    """
    patient = get_patient_for_buffer(db, patient_id)

    if not patient.is_admitted:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Apenas pacientes internados podem ser movidos para o leito de remanejamento.",
        )
    if patient.uti != uti:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="O paciente deve estar na mesma UTI que o buffer de remanejamento.",
        )

    result = db.execute(
        update(Patient)
        .where(
            Patient.uti == uti,
            Patient.is_buffer.is_(True),
            Patient.is_admitted.is_(False),
        )
        .values(
            is_admitted=True,
            buffer_occupied_at=func.now(),
            buffer_parked_patient_id=patient_id,
        )
    )
    if result.rowcount == 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"O leito de remanejamento da {uti} já está ocupado ou não existe.",
        )

    # Set the real patient's bed to "Remanejamento" directly via ORM
    # (bypasses Pydantic validation which guards the public API)
    patient.bed = "Remanejamento"
    db.commit()
    db.refresh(patient)
    return patient


def unstage_patient_from_buffer(db: Session, uti: str, destination_bed: str):
    """Atomically release the parked patient from the buffer to their new bed.

    destination_bed is already validated by BufferReleaseRequest (non-empty, not "Remanejamento").
    """
    sentinel = db.scalar(select(Patient).where(Patient.uti == uti, Patient.is_buffer.is_(True)))
    if not sentinel or not sentinel.is_admitted or not sentinel.buffer_parked_patient_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"O leito de remanejamento da {uti} já está livre ou não existe.",
        )

    dest = str(destination_bed).strip().zfill(2)

    # Check if destination is already occupied by a different patient
    try:
        check_bed_occupancy(db, uti, dest, exclude_patient_id=sentinel.buffer_parked_patient_id)
    except HTTPException as exc:
        if exc.status_code == status.HTTP_409_CONFLICT:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"O leito {dest} já está ocupado por outro paciente.",
            ) from exc
        raise

    patient = get_real_patient(db, sentinel.buffer_parked_patient_id)
    patient.bed = dest

    sentinel.is_admitted = False
    sentinel.buffer_occupied_at = None
    sentinel.buffer_parked_patient_id = None

    db.commit()
    db.refresh(patient)
    return patient
