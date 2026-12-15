"""Transient per-run packet index, shared by the worker and the live inspector."""

import json
import sqlite3
from contextlib import closing


class PacketWriter:
    def __init__(self, path):
        self.db = sqlite3.connect(path)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("""CREATE TABLE packet (
            id INTEGER PRIMARY KEY, payload TEXT NOT NULL, source TEXT NOT NULL,
            node TEXT NOT NULL, started REAL NOT NULL, updated REAL NOT NULL, state TEXT NOT NULL
        )""")
        self.db.execute(
            "CREATE TABLE hop (packet INTEGER NOT NULL, source TEXT NOT NULL, target TEXT NOT NULL, result TEXT NOT NULL)"
        )
        self.db.execute("CREATE INDEX hop_packet ON hop(packet)")

    def start(self, number, payload, source, now):
        self.db.execute(
            "INSERT INTO packet VALUES (?, ?, ?, ?, ?, ?, 'inFlight')",
            (number, json.dumps(payload), source, source, now, now),
        )

    def hop(self, number, source, target, now, result):
        self.db.execute("INSERT INTO hop VALUES (?, ?, ?, ?)", (number, source, target, result))
        if result != "delivered":
            return
        self.db.execute("UPDATE packet SET node=?, updated=? WHERE id=?", (target, now, number))

    def weather(self, number, results):
        self.db.execute(
            "UPDATE packet SET payload=json_set(payload, '$.weather', json(?)) WHERE id=?",
            (json.dumps(results), number),
        )

    def finish(self, number, outcome, now):
        self.db.execute("UPDATE packet SET state=?, updated=? WHERE id=?", (outcome, now, number))

    def flush(self):
        self.db.commit()

    def close(self):
        self.db.close()


def read_packet(path, number):
    with closing(sqlite3.connect(f"file:{path}?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        db.execute("BEGIN")
        row = db.execute("SELECT * FROM packet WHERE id=?", (number,)).fetchone()
        if row:
            hops = db.execute(
                "SELECT source, target, result FROM hop WHERE packet=? ORDER BY rowid", (number,)
            ).fetchall()
            return {
                **dict(row),
                "payload": json.loads(row["payload"]),
                "transfers": [dict(hop) for hop in hops],
                "hops": [row["source"], *(hop["target"] for hop in hops if hop["result"] == "delivered")],
            }
