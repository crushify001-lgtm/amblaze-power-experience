ALTER TABLE public.guest_email_verifications
  ADD COLUMN verification_token_hash text;

ALTER POLICY "Admins can view newsletter subscribers"
  ON public.newsletter_subscribers
  USING (
    (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    AND (select auth.jwt() ->> 'aal') = 'aal2'
  );

ALTER POLICY "newsletter_admin_read"
  ON public.newsletter_subscribers
  USING (
    (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    AND (select auth.jwt() ->> 'aal') = 'aal2'
  );