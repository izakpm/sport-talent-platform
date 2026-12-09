BEGIN;
CREATE TABLE IF NOT EXISTS organisation_coach_invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
 coach_id uuid NOT NULL REFERENCES users(id),
 invited_by uuid NOT NULL REFERENCES users(id),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined','revoked')),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '14 days',
 responded_at timestamptz,
 membership_id uuid REFERENCES organisation_users(id) ON DELETE SET NULL,
 UNIQUE(organisation_id,coach_id)
);
ALTER TABLE organisation_coach_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON organisation_coach_invitations FROM anon,authenticated;
COMMIT;
