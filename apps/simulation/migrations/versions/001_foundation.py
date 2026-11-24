"""Create the application schema."""
from alembic import op

revision = "001"
down_revision = None

def upgrade():
    op.execute("CREATE SCHEMA lab")

def downgrade():
    op.execute("DROP SCHEMA lab")
