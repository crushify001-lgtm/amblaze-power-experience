# AMBLAZE Complete Build Repair & Missing Routes Patch

Drop the `src/` folder from this archive directly into the root of `amblaze-power-experience` (overwriting the 6 existing files and adding the 16 new route files).

## How to Apply

1. Extract `amblaze-complete-patch.zip` into the root directory of your `amblaze-power-experience` repository so `src/` merges with your existing `src/`.
2. Run the dev server or build so TanStack Router regenerates `src/routeTree.gen.ts` automatically:
   ```bash
   npm run build
   # or: bun run build
   npx tsc --noEmit
   ```

## Files Included

### Modified Existing Files (6)
- `src/components/storefront/catalog-pages.tsx` — Added missing `supabase` import, typed `SORT_OPTIONS as const` for `exactOptionalPropertyTypes` & `noUncheckedIndexedAccess`, fixed `product` null-safety inside nested handlers, typed `ReviewItem`, added customer review submission form, wattage filters (`25W`, `65W`, `80W`), cable connector filters, and charger wattage comparison table.
- `src/components/storefront/home.tsx` — Replaced invalid `variant="hero"` and `variant="hero-outline"` Button props with styled Tailwind classes; replaced `params={{ category: undefined }}` with `params={{}}` for `exactOptionalPropertyTypes`.
- `src/components/storefront/chrome.tsx` — Fixed `exactOptionalPropertyTypes` on `ShopLink` (`params={category ? { category } : {}}` and conditional `onClick` spread).
- `src/routes/__root.tsx` — Added Space Grotesk & Manrope Google Fonts, AMBLAZE metadata, `AuthProvider`, `CartProvider`, `StorefrontChrome`, and Sonner `<Toaster position="top-right" richColors />`.
- `src/routes/index.tsx` — Replaced the Lovable blank placeholder with `<HomePage />`, query prefetch loader, and leaf `head()` metadata.
- `src/styles.css` — Added AMBLAZE `@theme` font/color tokens and complete responsive CSS rules for all storefront classes used in `chrome.tsx`, `home.tsx`, `catalog-pages.tsx`, and `product.tsx` (zero horizontal overflow on 384px/430px viewports).

### New Route Files (16)
- `src/routes/shop/{-$category}.tsx` — Matches `/shop`, `/shop/chargers`, and `/shop/cables` (exact match for `<Link to="/shop/{-$category}">` in the repo).
- `src/routes/product/$slug.tsx` — Dynamic Product Detail Page.
- `src/routes/cart.tsx` — Full-page bag with quantity controls and live Supabase `coupons` validation.
- `src/routes/checkout.tsx` — Delivery form with 6-digit PIN validation, draft order persistence (`status: "placed"`, `payment_status: "unpaid"` matching `src/integrations/supabase/types.ts`), and mandatory **PAYMENTS ARE COMING SOON** modal.
- `src/routes/about.tsx`
- `src/routes/contact.tsx`
- `src/routes/faq.tsx`
- `src/routes/track-order.tsx`
- `src/routes/shipping-policy.tsx`
- `src/routes/return-policy.tsx`
- `src/routes/privacy-policy.tsx`
- `src/routes/terms.tsx`
- `src/routes/account/index.tsx`
- `src/routes/account/orders.tsx`
- `src/routes/account/profile.tsx`
- `src/routes/admin/index.tsx`

## Schema Alignment Notes
- `orders.status` uses your actual Supabase enum (`placed | processing | shipped | delivered | cancelled`) and `payment_status: "unpaid"` from `src/integrations/supabase/types.ts`.
- Admin access checks `supabase.rpc("has_role", { _role: "admin", _user_id })` and stock updates use `supabase.rpc("set_product_stock", ...)`.
- `src/routeTree.gen.ts` is intentionally omitted because TanStack Router regenerates it automatically when `vite dev` or `vite build` runs.
