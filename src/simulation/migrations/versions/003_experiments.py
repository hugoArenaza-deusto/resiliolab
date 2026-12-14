"""Persist private experiments independently of their editable scenario."""
from alembic import op

revision = "003"
down_revision = "002"


def upgrade():
    op.execute("""
        CREATE TABLE lab.experiment (
            id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES lab.account ON DELETE CASCADE,
            scenario_id uuid REFERENCES lab.scenario ON DELETE SET NULL,
            runtime_simulation_id uuid NOT NULL UNIQUE, initial_snapshot jsonb NOT NULL,
            random_seed integer NOT NULL, cut_sequence integer NOT NULL,
            recording_status text NOT NULL CHECK (recording_status IN
                ('ARCHIVING','RECORDING','FINALIZED','INTERRUPTED','SAVE_FAILED')),
            finish_reason text, saved_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX experiment_owner_idx ON lab.experiment(owner_id, saved_at DESC)")
    op.execute("""
        CREATE TABLE lab.experiment_event (
            experiment_id uuid REFERENCES lab.experiment ON DELETE CASCADE,
            sequence integer NOT NULL, sim_time double precision NOT NULL,
            event_type text NOT NULL, payload jsonb NOT NULL,
            PRIMARY KEY (experiment_id, sequence)
        )
    """)
    op.execute("""
        CREATE TABLE lab.metric_snapshot (
            experiment_id uuid REFERENCES lab.experiment ON DELETE CASCADE,
            sequence integer NOT NULL, sim_time double precision NOT NULL, metrics jsonb NOT NULL,
            PRIMARY KEY (experiment_id, sequence), UNIQUE(experiment_id, sim_time)
        )
    """)
    op.execute("""
        CREATE TABLE lab.experiment_result (
            experiment_id uuid PRIMARY KEY REFERENCES lab.experiment ON DELETE CASCADE,
            summary jsonb NOT NULL, finished_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE TABLE lab.external_observation (
            id uuid PRIMARY KEY, experiment_id uuid NOT NULL REFERENCES lab.experiment ON DELETE CASCADE,
            provider text NOT NULL, observed_at timestamptz NOT NULL,
            http_status integer NOT NULL, latency_ms double precision NOT NULL, data jsonb NOT NULL
        )
    """)
    op.execute("CREATE INDEX observation_experiment_idx ON lab.external_observation(experiment_id)")


def downgrade():
    for table in ("external_observation", "experiment_result", "metric_snapshot", "experiment_event", "experiment"):
        op.drop_table(table, schema="lab")
