CREATE TABLE IF NOT EXISTS accounts (
 id TEXT PRIMARY KEY,
 verifier TEXT NOT NULL,
 lookup TEXT,
 salt TEXT NOT NULL,
 profiles TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS recordings (
 account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 id TEXT NOT NULL,
 ciphertext TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY (account, id)
);
CREATE TABLE IF NOT EXISTS limits_by_minute (
 bucket TEXT PRIMARY KEY,
 minute INTEGER NOT NULL,
 hits INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS expire_minutes ON limits_by_minute(minute);
CREATE UNIQUE INDEX IF NOT EXISTS paired_lookup ON accounts(lookup) WHERE lookup IS NOT NULL;
