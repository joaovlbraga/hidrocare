"""add_is_buffer_and_seed_remanejamento

Revision ID: a1b2c3d4e5f6
Revises: 7b798d5e9fbd
Create Date: 2026-09-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import text


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = '7b798d5e9fbd'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Add new columns to patients table
    op.add_column('patients', sa.Column('is_buffer', sa.Boolean(), nullable=False, server_default='false'))
    op.add_column('patients', sa.Column('buffer_occupied_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('patients', sa.Column('buffer_parked_patient_id', sa.Integer(), sa.ForeignKey('patients.id', ondelete='SET NULL'), nullable=True))

    # Seed buffer sentinel rows for UTI 1 and UTI 2 (idempotent)
    conn = op.get_bind()

    for uti in ["UTI 1", "UTI 2"]:
        # App-level idempotency check — works on SQLite and PostgreSQL
        existing = conn.execute(
            text("SELECT id FROM patients WHERE is_buffer = :b AND uti = :u"),
            {"b": True, "u": uti}
        ).fetchone()
        if existing is None:
            conn.execute(
                text("""INSERT INTO patients (medical_record, full_name, birth_date, uti, bed, health_insurance, is_admitted, is_active, is_buffer, buffer_occupied_at, buffer_parked_patient_id)
                       VALUES (:mr, :fn, :bd, :uti, :bed, :hi, :ia, :ac, :buf, NULL, NULL)"""),
                {"mr": f"BUFFER-{uti.replace(' ', '-')}", "fn": f"Leito Remanejamento {uti}",
                 "bd": "1970-01-01", "uti": uti, "bed": "Remanejamento",
                 "hi": "SISTEMA", "ia": False, "ac": True, "buf": True}
            )

    # PostgreSQL-only partial unique index (defense-in-depth, not relied upon for idempotency)
    if conn.dialect.name == "postgresql":
        op.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_patients_one_buffer_per_uti ON patients (uti) WHERE (is_buffer = true)")


def downgrade() -> None:
    """Downgrade schema."""
    conn = op.get_bind()

    # Check if any buffer row is currently occupied
    occupied = conn.execute(
        text("SELECT id FROM patients WHERE is_buffer = true AND is_admitted = true")
    ).fetchone()
    if occupied:
        raise Exception("Cannot downgrade: Remanejamento buffer is currently occupied. Please release it first.")

    # Drop PostgreSQL partial unique index if it exists
    if conn.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS uq_patients_one_buffer_per_uti")

    # Delete buffer rows
    conn.execute(text("DELETE FROM patients WHERE is_buffer = true"))

    # Drop columns in reverse order (FK first)
    op.drop_column('patients', 'buffer_parked_patient_id')
    op.drop_column('patients', 'buffer_occupied_at')
    op.drop_column('patients', 'is_buffer')