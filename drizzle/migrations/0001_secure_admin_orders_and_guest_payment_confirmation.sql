ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS guest_confirmation_token_hash text;
COMMENT ON COLUMN public.payments.guest_confirmation_token_hash IS 'Hashed guest confirmation token used only by the server to authorize payment confirmation.';

DROP POLICY IF EXISTS "orders_read_owner_or_admin" ON public.orders;
CREATE POLICY "orders_read_owner_or_admin"
ON public.orders
FOR SELECT
TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR (
    (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
    AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
  )
);

DROP POLICY IF EXISTS "orders_admin_update" ON public.orders;
CREATE POLICY "orders_admin_update"
ON public.orders
FOR UPDATE
TO authenticated
USING (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
)
WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
);

DROP POLICY IF EXISTS "Admins can manage orders" ON public.orders;
CREATE POLICY "orders_admin_insert_aal2"
ON public.orders
FOR INSERT
TO authenticated
WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
);
CREATE POLICY "orders_admin_delete_aal2"
ON public.orders
FOR DELETE
TO authenticated
USING (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
);