"""Provision the first administrator without changing existing accounts."""
import os
import re
import secrets
import time
from getpass import getpass
from uuid import uuid4

from app.routes.auth import database, password_hash


def main():
    username = (os.getenv("ADMIN_USERNAME") or input("Administrator username: ")).strip().lower()
    password = os.getenv("ADMIN_PASSWORD")
    if password is None:
        password = getpass("Administrator password: ")
        if password != getpass("Repeat password: "):
            raise SystemExit("Passwords do not match.")
    if not re.fullmatch(r"[a-z0-9][a-z0-9_.-]{2,63}", username) or not 12 <= len(password) <= 128:
        raise SystemExit("Use a valid username and a password of 12–128 characters.")
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM account_profiles WHERE role='admin'").fetchone():
            print("An administrator already exists. No accounts were changed.")
            return
        if db.execute("SELECT 1 FROM accounts WHERE username=?", (username,)).fetchone():
            raise SystemExit("This username is already in use. No accounts were changed.")
        account_id, salt = uuid4().hex, secrets.token_bytes(16)
        db.execute("INSERT INTO accounts VALUES (?,?,?,?)", (account_id, username, salt, password_hash(password, salt)))
        db.execute("INSERT INTO account_profiles VALUES (?, 'admin', 1, ?)", (account_id, int(time.time())))
    print("Administrator created.")


if __name__ == "__main__":
    main()
