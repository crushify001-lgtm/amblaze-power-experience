CREATE TYPE public.app_role AS ENUM ('admin');
CREATE TYPE public.order_status AS ENUM ('placed', 'processing', 'shipped', 'delivered', 'cancelled');
CREATE TYPE public.payment_status AS ENUM ('unpaid', 'paid', 'failed', 'refunded');
CREATE TYPE public.discount_type AS ENUM ('percentage', 'fixed');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_roles_read_own ON public.user_roles FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    _user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = _user_id AND role = _role
    ),
    false
  );
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT ALL ON public.categories TO service_role;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY categories_public_read ON public.categories FOR SELECT TO anon USING (is_active);
CREATE POLICY categories_member_read ON public.categories FOR SELECT TO authenticated USING (is_active OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY categories_admin_insert ON public.categories FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY categories_admin_update ON public.categories FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY categories_admin_delete ON public.categories FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_inr integer NOT NULL CHECK (price_inr >= 0),
  stock_qty integer CHECK (stock_qty IS NULL OR stock_qty >= 0),
  specifications jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_listing_url text NOT NULL,
  source_price_checked_at timestamptz NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true,
  is_featured boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.products TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE INDEX products_category_id_idx ON public.products(category_id);
CREATE INDEX products_featured_sort_idx ON public.products(is_featured, sort_order) WHERE is_active = true;
CREATE POLICY products_public_read ON public.products FOR SELECT TO anon USING (is_active);
CREATE POLICY products_member_read ON public.products FOR SELECT TO authenticated USING (is_active OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY products_admin_insert ON public.products FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY products_admin_update ON public.products FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY products_admin_delete ON public.products FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  asset_key text NOT NULL,
  image_url text,
  source_url text NOT NULL,
  alt_text text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, asset_key),
  UNIQUE (product_id, sort_order)
);
GRANT SELECT ON public.product_images TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.product_images TO authenticated;
GRANT ALL ON public.product_images TO service_role;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE INDEX product_images_product_id_idx ON public.product_images(product_id, sort_order);
CREATE POLICY product_images_public_read ON public.product_images FOR SELECT TO anon USING (image_url IS NOT NULL AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_active));
CREATE POLICY product_images_member_read ON public.product_images FOR SELECT TO authenticated USING ((image_url IS NOT NULL AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_active)) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY product_images_admin_insert ON public.product_images FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY product_images_admin_update ON public.product_images FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY product_images_admin_delete ON public.product_images FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  label text NOT NULL DEFAULT 'Delivery address',
  recipient_name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  address_line_1 text NOT NULL,
  address_line_2 text NOT NULL DEFAULT '',
  city text NOT NULL,
  state text NOT NULL,
  postal_code text NOT NULL,
  delivery_instructions text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.addresses TO authenticated;
GRANT ALL ON public.addresses TO service_role;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
CREATE INDEX addresses_user_id_created_at_idx ON public.addresses(user_id, created_at DESC);
CREATE POLICY addresses_read_own ON public.addresses FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY addresses_insert_own ON public.addresses FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY addresses_update_own ON public.addresses FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY addresses_delete_own ON public.addresses FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE public.carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.carts TO authenticated;
GRANT ALL ON public.carts TO service_role;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
CREATE INDEX carts_user_id_idx ON public.carts(user_id);
CREATE POLICY carts_read_own ON public.carts FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY carts_insert_own ON public.carts FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY carts_update_own ON public.carts FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY carts_delete_own ON public.carts FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE public.cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id uuid NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 99),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cart_id, product_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cart_items TO authenticated;
GRANT ALL ON public.cart_items TO service_role;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
CREATE INDEX cart_items_product_id_idx ON public.cart_items(product_id);
CREATE POLICY cart_items_read_own ON public.cart_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = (SELECT auth.uid())));
CREATE POLICY cart_items_insert_own ON public.cart_items FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = (SELECT auth.uid())));
CREATE POLICY cart_items_update_own ON public.cart_items FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = (SELECT auth.uid()))) WITH CHECK (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = (SELECT auth.uid())));
CREATE POLICY cart_items_delete_own ON public.cart_items FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = (SELECT auth.uid())));

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE DEFAULT ('AMB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  user_id uuid,
  recipient_name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  shipping_address jsonb NOT NULL,
  subtotal_inr integer NOT NULL CHECK (subtotal_inr >= 0),
  delivery_fee_inr integer CHECK (delivery_fee_inr IS NULL OR delivery_fee_inr >= 0),
  total_inr integer CHECK (total_inr IS NULL OR total_inr >= 0),
  coupon_code text,
  status public.order_status NOT NULL DEFAULT 'placed',
  payment_status public.payment_status NOT NULL DEFAULT 'unpaid',
  placed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE INDEX orders_user_id_placed_at_idx ON public.orders(user_id, placed_at DESC);
CREATE INDEX orders_order_number_idx ON public.orders(order_number);
CREATE POLICY orders_read_owner_or_admin ON public.orders FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY orders_admin_update ON public.orders FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  product_slug text NOT NULL,
  unit_price_inr integer NOT NULL CHECK (unit_price_inr >= 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.order_items TO authenticated;
GRANT ALL ON public.order_items TO service_role;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE INDEX order_items_order_id_idx ON public.order_items(order_id);
CREATE INDEX order_items_product_id_idx ON public.order_items(product_id);
CREATE POLICY order_items_read_owner_or_admin ON public.order_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')))));

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  amount_inr integer NOT NULL CHECK (amount_inr >= 0),
  currency text NOT NULL DEFAULT 'INR',
  gateway text NOT NULL DEFAULT 'not_configured',
  status public.payment_status NOT NULL DEFAULT 'unpaid',
  gateway_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
CREATE INDEX payments_order_id_idx ON public.payments(order_id);
CREATE POLICY payments_read_owner_or_admin ON public.payments FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')))));

CREATE TABLE public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  discount_kind public.discount_type NOT NULL,
  discount_value integer NOT NULL CHECK (discount_value > 0),
  minimum_order_inr integer NOT NULL DEFAULT 0 CHECK (minimum_order_inr >= 0),
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  uses_count integer NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupons TO authenticated;
GRANT ALL ON public.coupons TO service_role;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
CREATE POLICY coupons_admin_read ON public.coupons FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY coupons_admin_insert ON public.coupons FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY coupons_admin_update ON public.coupons FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY coupons_admin_delete ON public.coupons FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.wishlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, product_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wishlists TO authenticated;
GRANT ALL ON public.wishlists TO service_role;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
CREATE INDEX wishlists_product_id_idx ON public.wishlists(product_id);
CREATE POLICY wishlists_read_own ON public.wishlists FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY wishlists_insert_own ON public.wishlists FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY wishlists_update_own ON public.wishlists FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY wishlists_delete_own ON public.wishlists FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, user_id)
);
GRANT SELECT ON public.reviews TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reviews TO authenticated;
GRANT ALL ON public.reviews TO service_role;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
CREATE INDEX reviews_product_published_idx ON public.reviews(product_id, is_published, created_at DESC);
CREATE INDEX reviews_user_id_idx ON public.reviews(user_id);
CREATE POLICY reviews_public_read ON public.reviews FOR SELECT TO anon USING (is_published);
CREATE POLICY reviews_member_read ON public.reviews FOR SELECT TO authenticated USING (is_published OR user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY reviews_verified_insert ON public.reviews FOR INSERT TO authenticated WITH CHECK (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE oi.product_id = reviews.product_id AND o.user_id = (SELECT auth.uid())
  )
);
CREATE POLICY reviews_owner_or_admin_update ON public.reviews FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY reviews_owner_or_admin_delete ON public.reviews FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email) AND email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'),
  subscribed_at timestamptz NOT NULL DEFAULT now(),
  unsubscribed_at timestamptz
);
GRANT INSERT ON public.newsletter_subscribers TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.newsletter_subscribers TO authenticated;
GRANT ALL ON public.newsletter_subscribers TO service_role;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
CREATE POLICY newsletter_public_signup ON public.newsletter_subscribers FOR INSERT TO anon, authenticated WITH CHECK (unsubscribed_at IS NULL);
CREATE POLICY newsletter_admin_read ON public.newsletter_subscribers FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY newsletter_admin_update ON public.newsletter_subscribers FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY newsletter_admin_delete ON public.newsletter_subscribers FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.site_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key text NOT NULL UNIQUE,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_public boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.site_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.site_settings TO authenticated;
GRANT ALL ON public.site_settings TO service_role;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY site_settings_public_read ON public.site_settings FOR SELECT TO anon USING (is_public);
CREATE POLICY site_settings_member_read ON public.site_settings FOR SELECT TO authenticated USING (is_public OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY site_settings_admin_insert ON public.site_settings FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY site_settings_admin_update ON public.site_settings FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY site_settings_admin_delete ON public.site_settings FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity_delta integer NOT NULL,
  reason text NOT NULL,
  performed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.inventory_movements TO authenticated;
GRANT ALL ON public.inventory_movements TO service_role;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
CREATE INDEX inventory_movements_product_id_created_at_idx ON public.inventory_movements(product_id, created_at DESC);
CREATE POLICY inventory_movements_admin_read ON public.inventory_movements FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY inventory_movements_admin_insert ON public.inventory_movements FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.bundles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_inr integer CHECK (price_inr IS NULL OR price_inr >= 0),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.bundles TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.bundles TO authenticated;
GRANT ALL ON public.bundles TO service_role;
ALTER TABLE public.bundles ENABLE ROW LEVEL SECURITY;
CREATE POLICY bundles_public_read ON public.bundles FOR SELECT TO anon USING (is_active);
CREATE POLICY bundles_member_read ON public.bundles FOR SELECT TO authenticated USING (is_active OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY bundles_admin_insert ON public.bundles FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY bundles_admin_update ON public.bundles FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY bundles_admin_delete ON public.bundles FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.bundle_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bundle_id uuid NOT NULL REFERENCES public.bundles(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 99),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bundle_id, product_id)
);
GRANT SELECT ON public.bundle_items TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.bundle_items TO authenticated;
GRANT ALL ON public.bundle_items TO service_role;
ALTER TABLE public.bundle_items ENABLE ROW LEVEL SECURITY;
CREATE INDEX bundle_items_product_id_idx ON public.bundle_items(product_id);
CREATE POLICY bundle_items_public_read ON public.bundle_items FOR SELECT TO anon USING (EXISTS (SELECT 1 FROM public.bundles b WHERE b.id = bundle_id AND b.is_active));
CREATE POLICY bundle_items_member_read ON public.bundle_items FOR SELECT TO authenticated USING ((EXISTS (SELECT 1 FROM public.bundles b WHERE b.id = bundle_id AND b.is_active)) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY bundle_items_admin_insert ON public.bundle_items FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY bundle_items_admin_update ON public.bundle_items FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY bundle_items_admin_delete ON public.bundle_items FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE OR REPLACE FUNCTION public.set_product_stock(_product_id uuid, _quantity integer, _reason text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  old_quantity integer;
  quantity_change integer;
BEGIN
  IF NOT public.has_role((SELECT auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  IF _quantity < 0 THEN
    RAISE EXCEPTION 'Stock cannot be negative';
  END IF;
  SELECT stock_qty INTO old_quantity FROM public.products WHERE id = _product_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;
  quantity_change := _quantity - COALESCE(old_quantity, 0);
  UPDATE public.products SET stock_qty = _quantity, updated_at = now() WHERE id = _product_id;
  INSERT INTO public.inventory_movements(product_id, quantity_delta, reason, performed_by)
  VALUES (_product_id, quantity_change, COALESCE(NULLIF(btrim(_reason), ''), 'Stock count updated'), (SELECT auth.uid()));
  RETURN quantity_change;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_product_stock(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_product_stock(uuid, integer, text) TO authenticated, service_role;

CREATE POLICY admin_read_product_uploads ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'amblaze-products' AND (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY admin_upload_product_images ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'amblaze-products' AND (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY admin_update_product_images ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'amblaze-products' AND (SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK (bucket_id = 'amblaze-products' AND (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY admin_delete_product_images ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'amblaze-products' AND (SELECT public.has_role((SELECT auth.uid()), 'admin')));

INSERT INTO public.categories(slug, name, description, sort_order) VALUES
  ('chargers', 'Chargers', 'Charging essentials for your everyday.', 1),
  ('cables', 'Cables', 'The right connection for your setup.', 2);

INSERT INTO public.products(category_id, slug, name, description, price_inr, stock_qty, specifications, source_listing_url, is_featured, sort_order)
SELECT c.id, p.slug, p.name, p.description, p.price_inr, NULL, p.specifications, p.source_listing_url, p.is_featured, p.sort_order
FROM public.categories c
CROSS JOIN (VALUES
  ('charger-adaptive', 'Amblaze Adaptive Fast Charging Wall Charger for Mobile with Detachable Cable', 'Fast charging with a detachable cable for everyday use.', 540, '{"wattage_w":65,"ports":["USB-A","USB-C"],"connector":"USB-C to USB-C","detachable_cable":true,"max_devices":2,"charging_technology":"Adaptive Fast Charging","warranty_listed":"6 months","listing_model_name":"65W USB Type A and C (Dual Port) Fast Wall Charger with detachable USB Type C to C 5 core Data Cable","verified_from_listing":true}'::jsonb, 'https://dl.flipkart.com/s/lSoGqVuuuN', true, 1),
  ('charger-25w-pd', 'Amblaze 25 W PD Wall Charger for Mobile with Detachable Cable', 'A 25 W PD wall charger with a detachable Type-C to Type-C cable.', 560, '{"wattage_w":25,"ports":["USB-C"],"connector":"USB-C to USB-C","detachable_cable":true,"charging_technology":"PD","warranty_listed":"6 months"}'::jsonb, 'https://dl.flipkart.com/s/WCARCUNNNN', true, 2),
  ('charger-80w', 'Amblaze 80 W Adaptive Fast Charging 3 A Wall Charger for Mobile with Detachable Cable', '80 W adaptive fast charging with a detachable cable.', 498, '{"wattage_w":80,"output_current_a":3,"ports":["USB-A"],"cable_connector":"USB-A to USB-C","detachable_cable":true,"charging_technology":"Adaptive Fast Charging","cable_color":"Red","warranty_listed":"6 months"}'::jsonb, 'https://dl.flipkart.com/s/Wm1DPONNNN', true, 3),
  ('charger-25w-pd-3a', 'Amblaze 25 W PD 3 A Wall Charger for Mobile with Detachable Cable', 'A 25 W PD charger with a listed 3 A output and detachable cable.', 475, '{"wattage_w":25,"output_current_a":3,"ports":["USB-C"],"connector":"USB-C to USB-C","detachable_cable":true,"charging_technology":"PD","warranty_listed":"6 months"}'::jsonb, 'https://dl.flipkart.com/s/WC84YYNNNN', false, 4),
  ('charger-65w', 'Amblaze 65 W Adaptive Fast Charging 5.4 A Wall Charger for Mobile with Detachable Cable', '65 W adaptive fast charging with a detachable red cable.', 464, '{"wattage_w":65,"output_current_a":5.4,"ports":["USB-A"],"cable_connector":"USB-A to USB-C","detachable_cable":true,"charging_technology":"Adaptive Fast Charging","cable_color":"Red","warranty_listed":"6 months"}'::jsonb, 'https://dl.flipkart.com/s/Wm6ns0NNNN', true, 5),
  ('cable-lightning', 'Amblaze Lightning Cable 1 m 27 W Type-C to Lightning Fast Charging | 5 Core Data Cable', 'A 1 m Type-C to Lightning cable listed for 27 W charging.', 375, '{"wattage_w":27,"length_m":1,"connector":"USB-C to Lightning","core_count":5,"data_speed_mbps":480,"warranty_listed":"3 months"}'::jsonb, 'https://dl.flipkart.com/s/ldyp5HuuuN', false, 6),
  ('cable-4-in-1', 'Amblaze 4-in-1 Cable 1 m Braided Fast Charging 5-Core Data Cable | Type-C to C / Lightning to C / USB-A to C', 'A 1 m braided 4-in-1 cable with the connector options stated in the listing.', 448, '{"length_m":1,"braided":true,"connectors":["USB-C to USB-C","Lightning to USB-C","USB-A to USB-C"],"core_count":5,"data_speed_mbps":480,"color":"Black","warranty_listed":"3 months"}'::jsonb, 'https://dl.flipkart.com/s/ldrQiIuuuN', false, 7),
  ('cable-usb-a-to-c', 'Amblaze USB Type-C Cable 1 m 65 Watts USB Type-A to C Fast Charging | 5 Core Data Cable', 'A 1 m red USB-A to USB-C cable listed for up to 65 W charging. The seller title and gallery disagree on the core count, so that detail is not treated as verified.', 351, '{"wattage_w":65,"length_m":1,"connector":"USB-A to USB-C","seller_title_core_count":5,"gallery_core_count":4,"verified_core_count":null,"data_speed_mbps":480,"color":"Red","warranty_listed":"3 months"}'::jsonb, 'https://dl.flipkart.com/s/Wm1iKXNNNN', false, 8),
  ('cable-type-c-to-c', 'Amblaze USB Type-C Cable 1 m 65 Watts, 5 Core USB Type-C to C Fast Charging PD Data Cable', 'A 1 m USB-C to USB-C PD cable listed for up to 65 W charging.', 375, '{"wattage_w":65,"length_m":1,"connector":"USB-C to USB-C","core_count":5,"charging_technology":"PD","data_speed_mbps":480,"warranty_listed":"3 months"}'::jsonb, 'https://dl.flipkart.com/s/WC4Q!YNNNN', false, 9)
) AS p(slug, name, description, price_inr, specifications, source_listing_url, is_featured, sort_order)
WHERE c.slug = CASE WHEN p.slug LIKE 'charger-%' THEN 'chargers' ELSE 'cables' END;

INSERT INTO public.site_settings(setting_key, value, is_public) VALUES
  ('announcement_bar', '{"enabled":true,"text":"YOUR EVERYDAY POWER UPGRADE STARTS HERE."}'::jsonb, true),
  ('hero', '{"eyebrow":"POWER FOR EVERYDAY","headline":"POWER YOUR EVERYDAY.","body":"Charging essentials designed to keep up with your everyday.","primary_cta":"EXPLORE THE COLLECTION"}'::jsonb, true),
  ('campaign', '{"headline":"YOUR DAY DOESN’T WAIT.","subhead":"WHY SHOULD YOUR CHARGER?"}'::jsonb, true),
  ('contact', '{"email":"","phone":"","address":""}'::jsonb, true),
  ('social_links', '{"instagram":"","facebook":"","youtube":""}'::jsonb, true),
  ('featured_products', '{"slugs":["charger-adaptive","charger-25w-pd","charger-80w","charger-65w"]}'::jsonb, true);

SELECT 1;