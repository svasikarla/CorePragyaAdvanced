-- Ensure knowledgebase.metadata exists (used by POST /api/process-pdf)
ALTER TABLE knowledgebase
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
