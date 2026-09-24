CREATE TABLE public.email_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'PENDING_EMAIL_VERIFICATION',
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  invalidated_at timestamptz,
  sent_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_verifications_user_idx ON public.email_verifications(user_id, created_at DESC);
GRANT ALL ON public.email_verifications TO service_role;
ALTER TABLE public.email_verifications ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_account_pending(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT status = 'PENDING_EMAIL_VERIFICATION'
    FROM public.email_verifications
    WHERE user_id = _user_id
    ORDER BY created_at DESC LIMIT 1
  ), false)
$$;
GRANT EXECUTE ON FUNCTION public.is_account_pending(uuid) TO authenticated;