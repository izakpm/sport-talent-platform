BEGIN;
CREATE TABLE IF NOT EXISTS public.notification_receipts (
 user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 notification_key text NOT NULL,
 read_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,notification_key)
);
ALTER TABLE public.notification_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_receipts FROM anon,authenticated;
COMMIT;
