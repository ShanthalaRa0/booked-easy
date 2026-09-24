DROP FUNCTION public.is_account_pending(uuid);
CREATE OR REPLACE FUNCTION public.is_my_account_pending()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT status = 'PENDING_EMAIL_VERIFICATION'
    FROM public.email_verifications
    WHERE user_id = auth.uid()
    ORDER BY created_at DESC LIMIT 1
  ), false)
$$;
REVOKE ALL ON FUNCTION public.is_my_account_pending() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_my_account_pending() TO authenticated;
REVOKE ALL ON public.email_verifications FROM anon, authenticated;