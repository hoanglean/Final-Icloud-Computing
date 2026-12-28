CREATE TABLE public.app_sessions (
  token_hash text PRIMARY KEY,
  user_id integer REFERENCES public.users(id) ON DELETE CASCADE,
  version integer,
  csrf text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX app_sessions_expires_at_idx ON public.app_sessions (expires_at);
ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_sessions FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.app_sessions FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.app_sessions FROM authenticated;
  END IF;
END $$;
