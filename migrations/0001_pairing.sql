ALTER TABLE accounts ADD COLUMN lookup TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS paired_lookup ON accounts(lookup) WHERE lookup IS NOT NULL;
