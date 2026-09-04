"""merge heads

Revision ID: 7c7c3367e49f
Revises: 71e46f563075, a1b2c3d4e5f6
Create Date: 2026-09-02 10:09:02.413875

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7c7c3367e49f'
down_revision: Union[str, Sequence[str], None] = ('71e46f563075', 'a1b2c3d4e5f6')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
