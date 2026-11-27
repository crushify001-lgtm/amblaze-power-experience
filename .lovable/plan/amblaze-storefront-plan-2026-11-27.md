# AMBLAZE storefront plan

## Current state
The repository is a clean TanStack Start template: it has one placeholder home route and shared UI primitives, with no product catalog, commerce flows, authentication, admin features, configured database, or product media. There is no existing customer data or production schema to preserve. Keep the existing framework and build on the current design-token system.

## Build
1. Verify the nine supplied listing links and identify which genuine product photos and specifications can be accessed. Record uncertainty honestly; for blocked product photos, provide a product-image import flow and label any temporary artwork as a placeholder.
2. Establish the AMBLAZE design system using the supplied palette and a premium display/body type pairing. Build a distinct, mobile-first home experience with restrained scroll-linked storytelling and reduced-motion behavior, plus reusable product/category layouts.
3. Add the requested shopping, product, support, policy, account, checkout, and admin screens. Keep product prices and claims data-driven; do not invent pricing, stock, business details, discounts, or compatibility. Implement search, filters, cart interactions, checkout validation, and the explicit unpaid payment-coming-soon state.
4. After the plan is approved, connect Lovable Cloud because this project has no backend. Implement persistent catalog, cart, order, inventory, and editable marketing data with authenticated owner/admin access and row-level protections. Choose profile storage only after the account-data question is answered. Do not connect a payment gateway or mark unpaid orders as paid.
5. Verify the storefront in the running preview at mobile and desktop sizes, exercise core shopping states and navigation, run relevant tests, and fix issues found. Clearly list any remaining blocker that depends on inaccessible seller data or user-provided product photos.

## Technical approach
Use the existing TanStack Start file routes, React, Tailwind v4 tokens, and shadcn primitives. Keep shared shell/navigation separate from route content and keep product data and commerce logic out of presentation components. Use GSAP ScrollTrigger only for a few bounded scroll-story sections; avoid smooth-scroll hijacking and honor reduced-motion preferences. Use the existing managed Cloud integration and generated clients for persistence; keep privileged operations server-side and never expose service credentials.

## Acceptance checks
The home route is no longer a template placeholder; supplied product names are represented distinctly; unavailable original photos/specifications are disclosed rather than fabricated; core navigation/search/cart/checkout states are usable; the payment prompt cannot create a paid order; mobile layouts do not overflow; and the preview shows no build or runtime errors.
