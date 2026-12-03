-- Shared competition publication layer. Reuses the existing public fixture/team IDs.
BEGIN;
CREATE TABLE IF NOT EXISTS competition_admins (
 user_id uuid PRIMARY KEY REFERENCES users(id), granted_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO competition_admins(user_id) SELECT id FROM users WHERE lower(email)='izakpm@gmail.com' ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS competition_groups (
 id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
 name text NOT NULL, season integer NOT NULL CHECK(season BETWEEN 2000 AND 2200),
 sport_id uuid NOT NULL REFERENCES sports(id), division text NOT NULL, category text NOT NULL,
 rules jsonb NOT NULL DEFAULT '{"win":4,"draw":2,"loss":0,"confirmed":false}'::jsonb,
 standings_draft jsonb, standings_published jsonb,
 standings_published_at timestamptz, version integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(name,season,sport_id,division,category)
);
CREATE TABLE IF NOT EXISTS competition_group_teams (
 group_id uuid NOT NULL REFERENCES competition_groups(id),
 team_id uuid NOT NULL REFERENCES school_competition_teams(id), PRIMARY KEY(group_id,team_id)
);
ALTER TABLE competition_groups ADD COLUMN IF NOT EXISTS standings_draft_stale boolean NOT NULL DEFAULT false;
-- Competition teams can belong to any school or club in the shared directory.
ALTER TABLE school_competition_teams DROP CONSTRAINT IF EXISTS school_competition_teams_organisation_id_fkey;
ALTER TABLE school_competition_teams ADD CONSTRAINT school_competition_teams_organisation_id_fkey FOREIGN KEY(organisation_id) REFERENCES organisations(id);
ALTER TABLE school_competition_teams DROP CONSTRAINT IF EXISTS school_competition_teams_organisation_id_name_season_key;
CREATE UNIQUE INDEX IF NOT EXISTS competition_team_sport_unique ON school_competition_teams(organisation_id,name,season,sport);
ALTER TABLE school_competition_fixtures ADD COLUMN IF NOT EXISTS group_id uuid REFERENCES competition_groups(id);
ALTER TABLE school_competition_fixtures ADD COLUMN IF NOT EXISTS kickoff time;
ALTER TABLE school_competition_fixtures ADD COLUMN IF NOT EXISTS match_status text NOT NULL DEFAULT 'scheduled' CHECK(match_status IN ('scheduled','completed','postponed','cancelled'));
ALTER TABLE school_competition_fixtures ADD COLUMN IF NOT EXISTS counts_for_log boolean NOT NULL DEFAULT false;
ALTER TABLE school_competition_fixtures ADD COLUMN IF NOT EXISTS home_bonus integer NOT NULL DEFAULT 0 CHECK(home_bonus BETWEEN 0 AND 10);
ALTER TABLE school_competition_fixtures ADD COLUMN IF NOT EXISTS away_bonus integer NOT NULL DEFAULT 0 CHECK(away_bonus BETWEEN 0 AND 10);
ALTER TABLE school_competition_fixtures ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE school_competition_fixtures ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE school_competition_fixtures ADD COLUMN IF NOT EXISTS published_data jsonb;
ALTER TABLE school_competition_fixtures ADD COLUMN IF NOT EXISTS published_at timestamptz;
CREATE TABLE IF NOT EXISTS competition_audit (
 id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), actor_id uuid REFERENCES users(id),
 entity_id uuid NOT NULL, action text NOT NULL, before_data jsonb, after_data jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO competition_groups(name,season,sport_id,division,category)
 SELECT DISTINCT f.competition,h.season,s.id,f.division,h.name
 FROM school_competition_fixtures f JOIN school_competition_teams h ON h.id=f.home_team_id
 JOIN sports s ON lower(s.name)=lower(h.sport) ON CONFLICT DO NOTHING;
-- Only previously uninitialised fixture records are migrated. No invented kick-off times or league classifications.
UPDATE school_competition_fixtures f SET group_id=g.id,match_status=CASE WHEN f.home_score IS NOT NULL THEN 'completed' ELSE 'scheduled' END
 FROM school_competition_teams h, sports s, competition_groups g
 WHERE f.group_id IS NULL AND h.id=f.home_team_id AND lower(s.name)=lower(h.sport)
 AND g.name=f.competition AND g.season=h.season AND g.sport_id=s.id AND g.division=f.division AND g.category=h.name;
INSERT INTO competition_group_teams(group_id,team_id)
 SELECT group_id,home_team_id FROM school_competition_fixtures WHERE group_id IS NOT NULL
 UNION SELECT group_id,away_team_id FROM school_competition_fixtures WHERE group_id IS NOT NULL ON CONFLICT DO NOTHING;
-- Preserve existing, already-visible imported records as the first published snapshot.
UPDATE school_competition_fixtures f SET published_data=to_jsonb(f)-'published_data'-'published_at',published_at=now()
 WHERE published_at IS NULL AND published_data IS NULL AND group_id IS NOT NULL AND source_key NOT LIKE 'admin:%';
CREATE INDEX IF NOT EXISTS competition_fixture_group_idx ON school_competition_fixtures(group_id,match_date);
CREATE INDEX IF NOT EXISTS competition_fixture_published_group_idx ON school_competition_fixtures((published_data->>'group_id')) WHERE published_data IS NOT NULL;
ALTER TABLE competition_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE competition_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE competition_group_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE competition_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON competition_admins,competition_groups,competition_group_teams,competition_audit FROM anon,authenticated;
COMMIT;
