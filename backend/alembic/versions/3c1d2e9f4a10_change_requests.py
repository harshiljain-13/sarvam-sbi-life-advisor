"""change requests from returning customers

Revision ID: 3c1d2e9f4a10
Revises: 07bed4b173bd
Create Date: 2026-12-12 11:10:00

"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = '3c1d2e9f4a10'
down_revision: str | Sequence[str] | None = '07bed4b173bd'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "change_requests",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("application_id", sa.String(length=24), nullable=False),
        sa.Column("kind", sa.String(length=30), nullable=False),
        sa.Column("details", sa.Text(), nullable=False),
        sa.Column("material", sa.Boolean(), nullable=False),
        sa.Column("status", sa.String(length=10), nullable=False),
        sa.Column("resolution", sa.Text(), nullable=True),
        sa.Column("resolved_by", sa.String(length=120), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["application_id"], ["applications.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_change_requests_application_id", "change_requests", ["application_id"])


def downgrade() -> None:
    op.drop_index("ix_change_requests_application_id", table_name="change_requests")
    op.drop_table("change_requests")
