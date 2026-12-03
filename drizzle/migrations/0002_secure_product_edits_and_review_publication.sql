DROP POLICY IF EXISTS products_admin_update ON public.products;
CREATE POLICY products_admin_update ON public.products
FOR UPDATE TO authenticated
USING (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2'
)
WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2'
);

DROP POLICY IF EXISTS reviews_verified_insert ON public.reviews;
CREATE POLICY reviews_verified_insert ON public.reviews
FOR INSERT TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND is_published = false
  AND EXISTS (
    SELECT 1
    FROM public.order_items AS oi
    JOIN public.orders AS o ON o.id = oi.order_id
    WHERE oi.product_id = reviews.product_id
      AND o.user_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS reviews_owner_or_admin_update ON public.reviews;
CREATE POLICY reviews_owner_or_admin_update ON public.reviews
FOR UPDATE TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
)
WITH CHECK (
  (user_id = (SELECT auth.uid()) AND is_published = false)
  OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
);