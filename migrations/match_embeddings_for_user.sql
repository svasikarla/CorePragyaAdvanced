-- Server-side semantic search scoped by explicit user ID.
-- The existing match_embeddings RPC filters on auth.uid(), which is NULL
-- when invoked with the Supabase service role key from background job runners.
CREATE OR REPLACE FUNCTION match_embeddings_for_user(
  p_user_id uuid,
  query_embedding vector(1024),
  match_threshold float,
  match_count int
)
RETURNS TABLE (
  kb_id uuid,
  chunk_text text,
  similarity float
)
LANGUAGE sql STABLE AS $$
  SELECT
    e.kb_id,
    e.chunk_text,
    1 - (e.vector <=> query_embedding) AS similarity
  FROM embeddings e
  JOIN knowledgebase kb ON kb.id = e.kb_id
  WHERE e.vector IS NOT NULL
    AND kb.user_id = p_user_id
    AND 1 - (e.vector <=> query_embedding) > match_threshold
  ORDER BY e.vector <=> query_embedding
  LIMIT match_count;
$$;

REVOKE ALL ON FUNCTION match_embeddings_for_user(uuid, vector, float, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION match_embeddings_for_user(uuid, vector, float, int) TO service_role;
