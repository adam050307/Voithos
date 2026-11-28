"""SQLite request log plus a tiny key/value table (room state)."""
from __future__ import annotations

import json
import sqlite3
import threading
import time
from datetime import datetime

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at REAL NOT NULL,
    text TEXT NOT NULL,
    language TEXT,
    urgency TEXT NOT NULL,
    category TEXT NOT NULL,
    pain_score INTEGER,
    summary_en TEXT,
    reply TEXT,
    reason TEXT,
    status TEXT NOT NULL,
    source TEXT,
    engine TEXT,
    latency_ms INTEGER,
    escalated INTEGER DEFAULT 0,
    action TEXT,
    acknowledged_at REAL,
    acknowledged_by TEXT,
    resolved_at REAL,
    resolved_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_requests_created ON requests(created_at);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""

COLUMNS = [
    "created_at", "text", "language", "urgency", "category", "pain_score", "summary_en", "reply",
    "reason", "status", "source", "engine", "latency_ms", "escalated", "action",
    "acknowledged_at", "acknowledged_by", "resolved_at", "resolved_by",
]

_lock = threading.RLock()
_conn: sqlite3.Connection | None = None


def init() -> None:
    global _conn
    config.DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    _conn = sqlite3.connect(config.DB_PATH, check_same_thread=False)
    _conn.row_factory = sqlite3.Row
    with _lock:
        _conn.executescript(SCHEMA)
        _conn.commit()


def _db() -> sqlite3.Connection:
    if _conn is None:
        init()
    return _conn  # type: ignore[return-value]


def _row(r: sqlite3.Row) -> dict:
    d = dict(r)
    d["action"] = json.loads(d["action"]) if d.get("action") else None
    d["escalated"] = bool(d.get("escalated"))
    local = datetime.fromtimestamp(d["created_at"]).astimezone()
    d["created_iso"] = local.isoformat(timespec="seconds")
    d["time"] = local.strftime("%H:%M")
    return d


def _encode(fields: dict) -> dict:
    out = {k: v for k, v in fields.items() if k in COLUMNS}
    if isinstance(out.get("action"), (dict, list)):
        out["action"] = json.dumps(out["action"], ensure_ascii=False)
    if "escalated" in out:
        out["escalated"] = int(bool(out["escalated"]))
    return out


def insert_request(rec: dict) -> dict:
    data = _encode({c: rec.get(c) for c in COLUMNS})
    if data.get("created_at") is None:
        data["created_at"] = time.time()
    with _lock:
        cur = _db().execute(
            f"INSERT INTO requests ({', '.join(COLUMNS)}) VALUES ({', '.join('?' for _ in COLUMNS)})",
            [data.get(c) for c in COLUMNS],
        )
        _db().commit()
        rid = cur.lastrowid
    return get_request(rid)  # type: ignore[return-value]


def update_request(rid: int, **fields) -> dict | None:
    data = _encode(fields)
    if data:
        with _lock:
            _db().execute(
                f"UPDATE requests SET {', '.join(f'{k} = ?' for k in data)} WHERE id = ?",
                [*data.values(), rid],
            )
            _db().commit()
    return get_request(rid)


def get_request(rid: int) -> dict | None:
    with _lock:
        r = _db().execute("SELECT * FROM requests WHERE id = ?", (rid,)).fetchone()
    return _row(r) if r else None


def list_requests(since: float | None = None, limit: int = 500) -> list[dict]:
    """Newest first."""
    with _lock:
        rows = _db().execute(
            "SELECT * FROM requests WHERE created_at >= ? ORDER BY created_at DESC LIMIT ?",
            (since or 0, limit),
        ).fetchall()
    return [_row(r) for r in rows]


def latest_open() -> dict | None:
    with _lock:
        r = _db().execute(
            "SELECT * FROM requests WHERE status IN ('open', 'acknowledged') "
            "AND urgency IN ('URGENT', 'ROUTINE') ORDER BY created_at DESC LIMIT 1"
        ).fetchone()
    return _row(r) if r else None


def open_requests() -> list[dict]:
    with _lock:
        rows = _db().execute(
            "SELECT * FROM requests WHERE status IN ('open', 'acknowledged') "
            "AND urgency IN ('URGENT', 'ROUTINE') ORDER BY created_at DESC"
        ).fetchall()
    return [_row(r) for r in rows]


def clear() -> None:
    with _lock:
        _db().execute("DELETE FROM requests")
        _db().execute("DELETE FROM kv WHERE key NOT IN ('profile', 'asked_name')")
        _db().execute("DELETE FROM sqlite_sequence WHERE name = 'requests'")
        _db().commit()


def kv_get(key: str, default=None):
    with _lock:
        r = _db().execute("SELECT value FROM kv WHERE key = ?", (key,)).fetchone()
    return json.loads(r["value"]) if r else default


def kv_set(key: str, value) -> None:
    with _lock:
        _db().execute(
            "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, json.dumps(value, ensure_ascii=False)),
        )
        _db().commit()
