BEGIN;
CREATE TABLE IF NOT EXISTS public.session_availability (
 event_id uuid NOT NULL REFERENCES coach_schedule_events(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES users(id),
 status text NOT NULL CHECK(status IN ('going','maybe','unavailable')),
 note text NOT NULL DEFAULT '',
 session_date date NOT NULL,
 start_time time NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(event_id,user_id)
);
ALTER TABLE public.session_availability ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_availability FROM anon,authenticated;
COMMIT;
