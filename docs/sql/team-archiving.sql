-- Preserve season history; archiving never deletes team records or memberships.
BEGIN;
ALTER TABLE public.coach_teams ADD COLUMN IF NOT EXISTS archived_at timestamptz;
CREATE INDEX IF NOT EXISTS coach_teams_active_owner_idx ON public.coach_teams(coach_id) WHERE archived_at IS NULL;
COMMIT;
