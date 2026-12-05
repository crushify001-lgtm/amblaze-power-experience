DROP POLICY IF EXISTS products_member_read ON public.products;
CREATE POLICY products_member_read ON public.products
FOR SELECT TO authenticated
USING (
  is_active
  OR (
    (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
    AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
  )
);

DROP POLICY IF EXISTS orders_admin_update ON public.orders;
CREATE POLICY orders_admin_update ON public.orders
FOR UPDATE TO authenticated
USING (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
  AND user_id IS DISTINCT FROM (SELECT auth.uid())
  AND lower(email) IS DISTINCT FROM lower(COALESCE((SELECT auth.jwt() ->> 'email'), ''))
)
WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
  AND user_id IS DISTINCT FROM (SELECT auth.uid())
  AND lower(email) IS DISTINCT FROM lower(COALESCE((SELECT auth.jwt() ->> 'email'), ''))
);

DROP POLICY IF EXISTS "Admins manage all warranties" ON public.warranties;
CREATE POLICY "Admins manage all warranties" ON public.warranties
FOR ALL TO authenticated
USING (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND user_id IS DISTINCT FROM (SELECT auth.uid())
  AND lower(customer_email) IS DISTINCT FROM lower(COALESCE((SELECT auth.jwt() ->> 'email'), ''))
)
WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND user_id IS DISTINCT FROM (SELECT auth.uid())
  AND lower(customer_email) IS DISTINCT FROM lower(COALESCE((SELECT auth.jwt() ->> 'email'), ''))
);