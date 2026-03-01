"""Add is_admin to User model

Revision ID: 3a7c845f23bd
Revises: 2b9b923f01b6
Create Date: 2023-04-02 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '3a7c845f23bd'
down_revision = '2b9b923f01b6' # Update this to match your last migration
branch_labels = None
depends_on = None


def upgrade():
    # Add is_admin column to users table with default value of False
    op.add_column('users', sa.Column('is_admin', sa.Boolean(), server_default='False', nullable=False))


def downgrade():
    # Remove is_admin column when downgrading
    op.drop_column('users', 'is_admin') 