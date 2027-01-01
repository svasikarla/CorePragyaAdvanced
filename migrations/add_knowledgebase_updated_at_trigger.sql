-- Ensure updated_at exists for older databases created before this column was added
ALTER TABLE knowledgebase
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Auto-update updated_at on knowledgebase row changes
CREATE OR REPLACE FUNCTION update_knowledgebase_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS knowledgebase_updated_at ON knowledgebase;
CREATE TRIGGER knowledgebase_updated_at
  BEFORE UPDATE ON knowledgebase
  FOR EACH ROW
  EXECUTE FUNCTION update_knowledgebase_updated_at();
