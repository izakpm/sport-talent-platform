BEGIN;
CREATE TABLE IF NOT EXISTS school_team_coaches (
 team_id uuid PRIMARY KEY REFERENCES school_competition_teams(id) ON DELETE CASCADE,
 membership_id uuid NOT NULL REFERENCES organisation_users(id) ON DELETE CASCADE,
 assigned_by uuid NOT NULL REFERENCES users(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE school_team_coaches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON school_team_coaches FROM anon,authenticated;
COMMIT;
