-- ClearDesk database schema (Neon Postgres)

CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value text,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_users (
  id serial PRIMARY KEY,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS searches (
  id serial PRIMARY KEY,
  created_at timestamptz DEFAULT now(),
  country text,
  city text,
  category text,
  source text,
  auto boolean DEFAULT false,
  status text DEFAULT 'running',
  found_count int DEFAULT 0,
  new_count int DEFAULT 0,
  error text
);

CREATE TABLE IF NOT EXISTS leads (
  id serial PRIMARY KEY,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  name text NOT NULL,
  contact_name text,
  category text,
  country text,
  city text,
  address text,
  website text,
  email text,
  phone text,
  source text NOT NULL DEFAULT 'manual',
  source_ref text,
  search_id int REFERENCES searches(id) ON DELETE SET NULL,
  score int DEFAULT 0,
  score_reasons jsonb DEFAULT '[]'::jsonb,
  stage text NOT NULL DEFAULT 'found',
  reply_category text,
  notes text,
  lost_reason text,
  unsubscribe_token text UNIQUE,
  followups_sent int DEFAULT 0,
  next_followup_at timestamptz,
  last_contacted_at timestamptz,
  last_reply_at timestamptz,
  handed_over_at timestamptz,
  won_at timestamptz,
  lost_at timestamptz,
  handover_summary text,
  client_id int
);
CREATE UNIQUE INDEX IF NOT EXISTS leads_email_uq ON leads (lower(email)) WHERE email IS NOT NULL AND email <> '';
CREATE UNIQUE INDEX IF NOT EXISTS leads_source_ref_uq ON leads (source, source_ref) WHERE source_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS leads_stage_idx ON leads (stage);

CREATE TABLE IF NOT EXISTS messages (
  id serial PRIMARY KEY,
  lead_id int REFERENCES leads(id) ON DELETE CASCADE,
  direction text NOT NULL,            -- out | in
  kind text NOT NULL,                 -- first | followup | ai_reply | manual | inbound
  status text NOT NULL,               -- pending_approval | approved | sent | failed | received | discarded
  subject text,
  body text,
  message_id text,
  in_reply_to text,
  from_addr text,
  to_addr text,
  category text,
  ai_summary text,
  error text,
  created_at timestamptz DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS messages_lead_idx ON messages (lead_id);
CREATE INDEX IF NOT EXISTS messages_status_idx ON messages (status);
CREATE UNIQUE INDEX IF NOT EXISTS messages_msgid_uq ON messages (message_id) WHERE message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS suppression (
  email text PRIMARY KEY,
  reason text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS events (
  id serial PRIMARY KEY,
  lead_id int REFERENCES leads(id) ON DELETE CASCADE,
  type text NOT NULL,
  detail text,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_lead_idx ON events (lead_id);

CREATE TABLE IF NOT EXISTS job_runs (
  id serial PRIMARY KEY,
  job text NOT NULL,
  started_at timestamptz DEFAULT now(),
  finished_at timestamptz,
  summary jsonb,
  error text
);

CREATE TABLE IF NOT EXISTS clients (
  id serial PRIMARY KEY,
  lead_id int REFERENCES leads(id) ON DELETE SET NULL,
  name text NOT NULL,
  business_name text,
  email text UNIQUE NOT NULL,
  phone text,
  country text,
  currency text DEFAULT 'USD',
  services text,
  status text DEFAULT 'active',
  notes text,
  password_hash text,
  invite_token text UNIQUE,
  invite_expires timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tasks (
  id serial PRIMARY KEY,
  client_id int REFERENCES clients(id) ON DELETE CASCADE,
  title text NOT NULL,
  details text,
  due_date date,
  status text DEFAULT 'pending',      -- pending | in_progress | done
  repeat text DEFAULT 'none',         -- none | weekly | monthly
  done_at timestamptz,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tasks_client_idx ON tasks (client_id);

CREATE TABLE IF NOT EXISTS documents (
  id serial PRIMARY KEY,
  client_id int REFERENCES clients(id) ON DELETE CASCADE,
  filename text NOT NULL,
  mime text,
  size int,
  data_b64 text NOT NULL,
  uploaded_by text NOT NULL,          -- client | admin
  note text,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_client_idx ON documents (client_id);

CREATE TABLE IF NOT EXISTS ledger (
  id serial PRIMARY KEY,
  client_id int REFERENCES clients(id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  kind text NOT NULL,                 -- income | expense
  category text,
  description text,
  amount numeric(14,2) NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ledger_client_idx ON ledger (client_id, entry_date);

CREATE TABLE IF NOT EXISTS reports (
  id serial PRIMARY KEY,
  client_id int REFERENCES clients(id) ON DELETE CASCADE,
  period text NOT NULL,               -- YYYY-MM
  notes text,
  pdf_b64 text NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE (client_id, period)
);
