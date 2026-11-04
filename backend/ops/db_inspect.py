from sqlalchemy import text

from app.db.database import engine

with engine.connect() as c:
    q = lambda s: c.execute(text(s))
    print("database hiện tại:", q("SELECT current_database()").scalar())
    print("danh sách database:", [r[0] for r in q("SELECT datname FROM pg_database WHERE NOT datistemplate ORDER BY 1")])
    print("search_path:", q("SHOW search_path").scalar())
    print("số bảng theo schema:", q("""SELECT table_schema, count(*) FROM information_schema.tables
        WHERE table_schema NOT IN ('pg_catalog','information_schema') GROUP BY 1 ORDER BY 1""").all())
    print("alembic_version:", q("SELECT version_num FROM alembic_version").all())