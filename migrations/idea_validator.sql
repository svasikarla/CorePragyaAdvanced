-- Idea Validator Release 1 schema
-- Mirrors the plan's SQL B with read-only RLS policies for authenticated users
-- (all writes go through service_role on the server).

CREATE TABLE IF NOT EXISTS idea_jobs (
  id          TEXT PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  run_id      TEXT,
  status      TEXT NOT NULL DEFAULT 'queued'
              CHECK (status IN ('queued','running','awaiting_input','done','error','cancelled')),
  stage       TEXT NOT NULL DEFAULT 'scope',
  config      JSONB NOT NULL,
  scope       JSONB,
  report      JSONB,
  tokens_used INTEGER NOT NULL DEFAULT 0,
  error       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idea_jobs_user_idx ON idea_jobs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS idea_agents (
  job_id     TEXT NOT NULL REFERENCES idea_jobs(id) ON DELETE CASCADE,
  agent_id   TEXT NOT NULL,
  name       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','running','done','error')),
  note       TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (job_id, agent_id)
);

CREATE TABLE IF NOT EXISTS idea_clusters (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id     TEXT NOT NULL REFERENCES idea_jobs(id) ON DELETE CASCADE,
  slug       TEXT NOT NULL,
  title      TEXT NOT NULL,
  summary    TEXT NOT NULL,
  selected   BOOLEAN NOT NULL DEFAULT false,
  total      NUMERIC(3,1),
  kill_case  TEXT,
  UNIQUE (job_id, slug)
);

CREATE TABLE IF NOT EXISTS idea_evidence (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id       TEXT NOT NULL REFERENCES idea_jobs(id) ON DELETE CASCADE,
  cluster_id   UUID REFERENCES idea_clusters(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL CHECK (kind IN
               ('complaint','competitor','why_now','user_input','interview','test_result')),
  stance       TEXT NOT NULL DEFAULT 'supports' CHECK (stance IN ('supports','contradicts')),
  quote        TEXT NOT NULL,
  source_url   TEXT,
  published_at DATE,
  verified     BOOLEAN NOT NULL DEFAULT false,
  content_hash TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (job_id, content_hash)
);
CREATE INDEX IF NOT EXISTS idea_evidence_cluster_idx ON idea_evidence (cluster_id);

CREATE TABLE IF NOT EXISTS idea_scores (
  cluster_id   UUID NOT NULL REFERENCES idea_clusters(id) ON DELETE CASCADE,
  criterion    TEXT NOT NULL CHECK (criterion IN
               ('pain','willingness_to_pay','market','feasibility','defensibility','founder_fit')),
  score        SMALLINT NOT NULL CHECK (score BETWEEN 1 AND 5),
  rationale    TEXT NOT NULL,
  evidence_ids UUID[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (cluster_id, criterion)
);

-- Atomic, so parallel agents cannot lose each other's counts
CREATE OR REPLACE FUNCTION add_idea_tokens(p_job_id text, p_tokens int)
RETURNS int LANGUAGE sql AS $$
  UPDATE idea_jobs SET tokens_used = tokens_used + p_tokens, updated_at = now()
  WHERE id = p_job_id RETURNING tokens_used;
$$;
REVOKE ALL ON FUNCTION add_idea_tokens(text, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION add_idea_tokens(text, int) TO service_role;

-- Users read their own rows. Only the server (service role) writes.
ALTER TABLE idea_jobs     ENABLE ROW LEVEL SECURITY;
ALTER TABLE idea_agents   ENABLE ROW LEVEL SECURITY;
ALTER TABLE idea_clusters ENABLE ROW LEVEL SECURITY;
ALTER TABLE idea_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE idea_scores   ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS idea_jobs_read ON idea_jobs;
CREATE POLICY idea_jobs_read ON idea_jobs FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS idea_agents_read ON idea_agents;
CREATE POLICY idea_agents_read ON idea_agents FOR SELECT USING
  (EXISTS (SELECT 1 FROM idea_jobs j WHERE j.id = job_id AND j.user_id = auth.uid()));

DROP POLICY IF EXISTS idea_clusters_read ON idea_clusters;
CREATE POLICY idea_clusters_read ON idea_clusters FOR SELECT USING
  (EXISTS (SELECT 1 FROM idea_jobs j WHERE j.id = job_id AND j.user_id = auth.uid()));

DROP POLICY IF EXISTS idea_evidence_read ON idea_evidence;
CREATE POLICY idea_evidence_read ON idea_evidence FOR SELECT USING
  (EXISTS (SELECT 1 FROM idea_jobs j WHERE j.id = job_id AND j.user_id = auth.uid()));

DROP POLICY IF EXISTS idea_scores_read ON idea_scores;
CREATE POLICY idea_scores_read ON idea_scores FOR SELECT USING
  (EXISTS (SELECT 1 FROM idea_clusters c JOIN idea_jobs j ON j.id = c.job_id
           WHERE c.id = cluster_id AND j.user_id = auth.uid()));

-- Allow finished reports into the Knowledge Base
ALTER TABLE knowledgebase DROP CONSTRAINT IF EXISTS knowledgebase_source_type_check;
ALTER TABLE knowledgebase ADD CONSTRAINT knowledgebase_source_type_check
  CHECK (source_type IN ('url','pdf','email','rss','note','manual',
    'research','tech_research','mvp_docs','content','idea_validation')) NOT VALID;
