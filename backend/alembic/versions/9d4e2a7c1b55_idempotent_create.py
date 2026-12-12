"""idempotency key on applications (review item M1)

Revision ID: 9d4e2a7c1b55
Revises: 3c1d2e9f4a10
Create Date: 2026-12-12 20:30:00

"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = '9d4e2a7c1b55'
down_revision: str | Sequence[str] | None = '3c1d2e9f4a10'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("applications") as b:
        b.add_column(sa.Column("client_ref", sa.String(length=120), nullable=True))
        b.create_unique_constraint("uq_applications_client_ref", ["client_ref"])


def downgrade() -> None:
    with op.batch_alter_table("applications") as b:
        b.drop_constraint("uq_applications_client_ref", type_="unique")
        b.drop_column("client_ref")
