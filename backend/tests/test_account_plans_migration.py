import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text


def test_existing_accounts_keep_free_access_and_receive_plan_defaults():
    migration_path = Path(__file__).parents[1] / 'alembic/versions/20261106_account_plans.py'
    spec = importlib.util.spec_from_file_location('account_plans_migration', migration_path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = create_engine('sqlite://')
    with engine.begin() as connection:
        connection.execute(text('CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL)'))
        connection.execute(text("INSERT INTO users VALUES ('existing', 'existing@example.com')"))
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            row = connection.execute(text('SELECT * FROM users')).mappings().one()
            assert row['account_type'] == 'personal' and row['billing_cycle'] == 'monthly'
            assert row['organization_name'] is None and row['paid_plan_id'] is None
            migration.downgrade()
        assert {column['name'] for column in inspect(connection).get_columns('users')} == {'id', 'email'}
        assert connection.execute(text('SELECT email FROM users')).scalar_one() == 'existing@example.com'
