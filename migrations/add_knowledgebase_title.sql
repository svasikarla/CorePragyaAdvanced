-- Reconcile schema drift: knowledgebase.title is referenced by ingestion routes,
-- index-to-kb, and match_embeddings, but was omitted from create_knowledgebase_table.sql.
ALTER TABLE knowledgebase ADD COLUMN IF NOT EXISTS title TEXT;
