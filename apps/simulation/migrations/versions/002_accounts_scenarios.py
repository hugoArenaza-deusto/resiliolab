"""Local accounts, revocable sessions and private JSONB graphs."""
from alembic import op

revision = "002"
down_revision = "001"


def upgrade():
    op.execute("""
        CREATE TABLE lab.account (
            id uuid PRIMARY KEY, email text NOT NULL UNIQUE, password_hash text NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE TABLE lab.user_session (
            token_hash char(64) PRIMARY KEY,
            user_id uuid NOT NULL REFERENCES lab.account(id) ON DELETE CASCADE,
            last_seen_at timestamptz NOT NULL DEFAULT now(),
            expires_at timestamptz NOT NULL, revoked_at timestamptz
        )
    """)
    op.execute("CREATE INDEX session_owner_idx ON lab.user_session(user_id)")
    op.execute("""
        CREATE TABLE lab.scenario (
            id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES lab.account(id) ON DELETE CASCADE,
            source_scenario_id uuid REFERENCES lab.scenario(id) ON DELETE SET NULL,
            name text NOT NULL, topology jsonb NOT NULL, config jsonb NOT NULL,
            updated_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX scenario_owner_idx ON lab.scenario(owner_id, updated_at DESC)")


def downgrade():
    for table in ("scenario", "user_session", "account"):
        op.drop_table(table, schema="lab")
