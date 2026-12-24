"""Database connection. SQLite by default; PostgreSQL (for example Supabase) when given a postgres:// address.
The app writes SQLite-style SQL, and the PostgreSQL class translates the few differences."""
import re
import sqlite3


def connect(where, schema="lipapay"):
    if where.startswith(("postgres://", "postgresql://")):
        return Postgres(where, schema)
    db = sqlite3.connect(where, check_same_thread=False, isolation_level=None)
    db.row_factory = sqlite3.Row
    return db


class Row(tuple):
    """Like sqlite3.Row: row[0], row["name"] and dict(row)."""
    def __new__(cls, names, values):
        row = super().__new__(cls, values)
        row.names = names
        return row

    def keys(self):
        return list(self.names)

    def __getitem__(self, key):
        return super().__getitem__(self.names.index(key) if isinstance(key, str) else key)


def rows(cursor):
    names = [c.name for c in cursor.description or ()]
    return lambda values: Row(names, values)


class Result:
    def __init__(self, found=(), rowcount=0, lastrowid=None):
        self.found, self.rowcount, self.lastrowid = iter(found), rowcount, lastrowid

    def fetchone(self):
        return next(self.found, None)

    def fetchall(self):
        return list(self.found)

    def __iter__(self):
        return self.found


class Postgres:
    def __init__(self, url, schema):
        if not re.fullmatch(r"[a-z_][a-z0-9_]*", schema):
            raise ValueError("bad schema name")
        self.url, self.schema, self.cache, self.shape = url, schema, None, None
        self.open()

    def open(self):
        import psycopg

        class Number(psycopg.adapt.Loader):           # SUM() of whole numbers comes back as "numeric"
            def load(self, data):
                text = bytes(data).decode()
                return float(text) if "." in text else int(text)

        self.pg = psycopg.connect(self.url, autocommit=True, connect_timeout=15,
                                  cursor_factory=psycopg.ClientCursor, row_factory=rows)
        self.pg.adapters.register_loader("numeric", Number)
        # A private schema: Supabase's public web API does not expose it.
        self.pg.execute(f"CREATE SCHEMA IF NOT EXISTS {self.schema}")
        self.pg.execute(f"SET search_path TO {self.schema}")

    def columns(self, table):
        """(all columns, primary key columns) of a table."""
        found = [r[0] for r in self.pg.execute(
            "SELECT column_name FROM information_schema.columns WHERE table_schema=%s AND table_name=%s "
            "ORDER BY ordinal_position", (self.schema, table))]
        key = [r[0] for r in self.pg.execute(
            "SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) "
            "WHERE i.indisprimary AND i.indrelid=to_regclass(%s)", (f"{self.schema}.{table}",))]
        return found, key

    def translate(self, sql):
        ignore = replace = None
        if sql.startswith("INSERT OR IGNORE"):
            ignore, sql = True, sql.replace("INSERT OR IGNORE", "INSERT", 1)
        elif sql.startswith("INSERT OR REPLACE"):
            replace, sql = True, sql.replace("INSERT OR REPLACE", "INSERT", 1)
        sql = sql.replace("%", "%%").replace("?", "%s")
        if ignore:
            sql += " ON CONFLICT DO NOTHING"
        if replace:                                    # every other column takes the new row's value or its default
            every, key = self.columns(re.match(r"INSERT INTO (\w+)", sql).group(1))
            sql += f" ON CONFLICT ({','.join(key)}) DO UPDATE SET " + ",".join(f"{c}=EXCLUDED.{c}" for c in every if c not in key)
        return sql

    def execute(self, sql, params=()):
        sql = sql.strip()
        pragma = re.fullmatch(r"PRAGMA table_info\((\w+)\)", sql)
        if pragma:
            return Result([Row(["name"], [c]) for c in self.columns(pragma.group(1))[0]])
        if sql.startswith("BEGIN"):                    # one writer at a time, like SQLite's BEGIN IMMEDIATE
            begin = "BEGIN; SELECT pg_advisory_xact_lock(hashtext('lipapay'))"
            try:
                self.pg.execute(begin)
            except Exception:                          # hosted databases drop idle connections: connect again
                if not (self.pg.closed or self.pg.broken):
                    raise
                self.open()
                self.pg.execute(begin)
            return Result()
        table = re.match(r"INSERT(?: OR \w+)? INTO (\w+)", sql)
        query = self.translate(sql)
        numbered = bool(table) and table.group(1) in self.numbered
        if numbered:
            query += " RETURNING id"
        try:
            cursor = self.pg.execute(query, tuple(params))
        except Exception:                              # a dropped connection: reading again is safe
            if not (sql.startswith("SELECT") and (self.pg.closed or self.pg.broken)):
                raise
            self.open()
            cursor = self.pg.execute(query, tuple(params))
        if numbered:
            new = cursor.fetchone()
            return Result(rowcount=cursor.rowcount, lastrowid=new[0] if new else None)
        return Result(cursor.fetchall() if cursor.description else (), cursor.rowcount)

    @property
    def numbered(self):
        """Tables whose id is handed out by the database (looked up once, again after the schema changes)."""
        if self.cache is None:
            self.cache = {r[0] for r in self.pg.execute(
            "SELECT table_name FROM information_schema.columns WHERE table_schema=%s AND column_name='id' "
            "AND column_default LIKE 'nextval%%'", (self.schema,))}
        return self.cache

    def executescript(self, script):
        self.cache = self.shape = None
        script = re.sub(r"\bid INTEGER PRIMARY KEY\b", "id BIGSERIAL PRIMARY KEY", script)
        script = re.sub(r"\bINTEGER\b", "BIGINT", script)
        self.pg.execute(re.sub(r"\bREAL\b", "DOUBLE PRECISION", script))

    def snapshot(self):
        """Every record, fetched in one round trip into a throwaway SQLite database. Screens that only read make
        dozens of small queries; against a hosted database each one would cross the network."""
        if self.shape is None:
            self.shape = {}
            for table, column in self.pg.execute("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema=%s "
                                                 "AND table_name!='otps' ORDER BY table_name, ordinal_position", (self.schema,)):
                self.shape.setdefault(table, []).append(column)

        def pick(table, column):          # identity photos are large: only those still waiting for review travel
            if table == "kyc" and column in ("document", "selfie", "turned"):
                return f"CASE WHEN status='pending' THEN {column} WHEN {column} IS NOT NULL THEN '1' END AS {column}"
            return column
        query = "SELECT " + ", ".join(
            f"(SELECT COALESCE(json_agg(x), '[]') FROM (SELECT {', '.join(pick(t, c) for c in cols)} FROM {t}) x)"
            for t, cols in self.shape.items())
        copy = sqlite3.connect(":memory:", check_same_thread=False, isolation_level=None)
        copy.row_factory = sqlite3.Row
        for (table, cols), found in zip(self.shape.items(), self.pg.execute(query).fetchone()):
            copy.execute(f"CREATE TABLE {table}({', '.join(cols)})")
            copy.executemany(f"INSERT INTO {table} VALUES({','.join('?' * len(cols))})", [[row[c] for c in cols] for row in found])
        copy.execute("CREATE INDEX ledger_account ON ledger(account)")
        return copy

    def close(self):
        self.pg.close()
