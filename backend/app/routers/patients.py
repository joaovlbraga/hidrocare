from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, UserRole
from app.schemas import (
    BufferOccupyRequest,
    BufferReleaseRequest,
    BufferStatusPublic,
    PatientCreate,
    PatientPublic,
    PatientUpdate,
)
from app.security import get_current_user, require_roles
from app.services import patients as patient_service

router = APIRouter(prefix="/patients", tags=["Pacientes"])


# ──────────────────────────────────────────────────────────────────────────────
# Buffer (Remanejamento) endpoints — must be defined BEFORE /{patient_id} routes
# so FastAPI doesn't try to cast "buffer" to int.
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/buffer", response_model=list[BufferStatusPublic])
def list_buffer_status(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return patient_service.list_buffer_status(db=db)


@router.patch("/buffer/{uti}/occupy", response_model=PatientPublic)
def occupy_buffer(
    uti: str,
    payload: BufferOccupyRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.CLINICAL, UserRole.DEVELOPER)),
):
    return patient_service.stage_patient_to_buffer(db=db, uti=uti, patient_id=payload.patient_id)


@router.patch("/buffer/{uti}/release", response_model=PatientPublic)
def release_buffer(
    uti: str,
    payload: BufferReleaseRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.CLINICAL, UserRole.DEVELOPER)),
):
    return patient_service.unstage_patient_from_buffer(
        db=db, uti=uti, destination_bed=payload.destination_bed
    )


# ──────────────────────────────────────────────────────────────────────────────
# Standard patient endpoints
# ──────────────────────────────────────────────────────────────────────────────

@router.get("", response_model=list[PatientPublic])
def list_patients(
    uti: str | None = None,
    bed: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return patient_service.list_patients(db=db, uti=uti, bed=bed)


@router.post("", response_model=PatientPublic, status_code=status.HTTP_201_CREATED)
def create_patient(
    payload: PatientCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.CLINICAL, UserRole.DEVELOPER)),
):
    return patient_service.create_patient(db=db, payload=payload)


@router.patch("/{patient_id}", response_model=PatientPublic)
def update_patient(
    patient_id: int,
    payload: PatientUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.CLINICAL, UserRole.DEVELOPER)),
):
    return patient_service.update_patient(db=db, patient_id=patient_id, payload=payload)


@router.patch("/{patient_id}/archive", response_model=PatientPublic)
def archive_patient(
    patient_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.CLINICAL, UserRole.DEVELOPER)),
):
    return patient_service.archive_patient(db=db, patient_id=patient_id)


@router.delete("/{patient_id}", response_model=PatientPublic)
def delete_patient(
    patient_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(UserRole.ADMIN, UserRole.DEVELOPER)),
):
    # Depending on requirements, delete might be hard delete or soft delete
    # The previous code routed delete_patient to archive_patient
    return patient_service.archive_patient(db=db, patient_id=patient_id)
