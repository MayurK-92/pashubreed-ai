"""Copy durable application data to an empty PostgreSQL database."""
import argparse
import os
import sqlite3
from contextlib import closing
from pathlib import Path

from app.database import postgres_database

# Foreign-key order matters. Sessions and login rate limits are temporary.
TABLES = (
    "accounts", "account_profiles", "animal_registrations", "centralized_scans",
    "registration_metadata", "prediction_reviews", "prediction_review_history",
    "breed_overrides", "admin_audit",
)


def migrate(source: Path, url: str) -> dict[str, int]:
    from psycopg import sql

    with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as local:
        local.execute("BEGIN")
        available = {row[0] for row in local.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if "accounts" not in available:
            raise ValueError("The source is not a PashuBreed-AI database.")
        with postgres_database(url) as remote:
            remote.execute("BEGIN IMMEDIATE")
            connection = remote.connection
            if any(connection.execute(sql.SQL("SELECT 1 FROM {} LIMIT 1").format(sql.Identifier(table))).fetchone()
                   for table in (*TABLES, "sessions", "attempts")):
                raise ValueError("The PostgreSQL database is not empty. No data was copied.")
            totals = {}
            for table in TABLES:
                if table not in available:
                    continue
                cursor = local.execute(f"SELECT * FROM {table}")
                columns = [sql.Identifier(column[0]) for column in cursor.description]
                insert = sql.SQL("INSERT INTO {} ({}) VALUES ({})").format(
                    sql.Identifier(table), sql.SQL(",").join(columns),
                    sql.SQL(",").join(sql.Placeholder() for _ in columns),
                )
                totals[table] = 0
                with connection.cursor() as destination:
                    while batch := cursor.fetchmany(100):
                        destination.executemany(insert, batch)
                        totals[table] += len(batch)
            for table in ("admin_audit", "prediction_review_history"):
                maximum = connection.execute(sql.SQL("SELECT max(id) AS maximum FROM {}").format(
                    sql.Identifier(table))).fetchone()["maximum"]
                if maximum is not None:
                    connection.execute("SELECT setval(pg_get_serial_sequence(%s, 'id'), %s)", (table, maximum))
    return totals


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path(os.getenv("AUTH_DB_PATH", "backend/private/auth.sqlite3")))
    args = parser.parse_args()
    if not args.source.is_file():
        parser.exit(1, "SQLite source file was not found.\n")
    if not (url := os.getenv("DATABASE_URL")):
        parser.exit(1, "Set DATABASE_URL to an empty PostgreSQL database first.\n")
    try:
        totals = migrate(args.source, url)
    except ValueError as exc:
        parser.exit(1, f"{exc}\n")
    except Exception:
        parser.exit(1, "Migration failed; imported rows were rolled back. Check the database connection and schema.\n")
    for table, count in totals.items():
        print(f"{table}: {count}")
    print("Migration complete. Existing users must sign in again.")


if __name__ == "__main__":
    main()
