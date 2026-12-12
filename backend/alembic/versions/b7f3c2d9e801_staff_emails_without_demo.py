"""staff emails without "demo" in the domain

Revision ID: b7f3c2d9e801
Revises: 9d4e2a7c1b55
Create Date: 2026-12-12 20:45:00

"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = 'b7f3c2d9e801'
down_revision: str | Sequence[str] | None = '9d4e2a7c1b55'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE staff_users SET email = REPLACE(email, '@demo.sbil', '@sbil.example') "
                       "WHERE email LIKE '%@demo.sbil'"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE staff_users SET email = REPLACE(email, '@sbil.example', '@demo.sbil') "
                       "WHERE email LIKE '%@sbil.example'"))
