-- Seed all 44 verified AMBLAZE studio photographs into public.product_images
-- Idempotent: clears existing image rows for the 9 catalog slugs and inserts exact sequence 0..4

DELETE FROM public.product_images
WHERE product_id IN (
  SELECT id FROM public.products
  WHERE slug IN (
    'charger-adaptive',
    'charger-25w-pd',
    'charger-80w',
    'charger-25w-pd-3a',
    'charger-65w',
    'cable-lightning',
    'cable-4-in-1',
    'cable-usb-a-to-c',
    'cable-type-c-to-c'
  )
);

WITH image_seed (slug, sort_order, is_primary, asset_key, image_url, alt_text) AS (
  VALUES
    -- 01: charger-adaptive (5 views)
    ('charger-adaptive', 0, true,  'charger-adaptive-view-01', '/products/charger-adaptive/charger-adaptive-view-01.jpg', 'Amblaze Adaptive Fast Charger frontal hero studio view'),
    ('charger-adaptive', 1, false, 'charger-adaptive-view-02', '/products/charger-adaptive/charger-adaptive-view-02.jpg', 'Amblaze Adaptive Fast Charger pin and wall plug angle'),
    ('charger-adaptive', 2, false, 'charger-adaptive-view-03', '/products/charger-adaptive/charger-adaptive-view-03.jpg', 'Amblaze Adaptive Fast Charger USB output port detail'),
    ('charger-adaptive', 3, false, 'charger-adaptive-view-04', '/products/charger-adaptive/charger-adaptive-view-04.jpg', 'Amblaze Adaptive Fast Charger with bundled detachable cable'),
    ('charger-adaptive', 4, false, 'charger-adaptive-view-05', '/products/charger-adaptive/charger-adaptive-view-05.jpg', 'Amblaze Adaptive Fast Charger packaging and certification info'),

    -- 02: charger-25w-pd (5 views)
    ('charger-25w-pd', 0, true,  'charger-25w-pd-view-01', '/products/charger-25w-pd/charger-25w-pd-view-01.jpg', 'Amblaze 25W PD Wall Charger front hero view'),
    ('charger-25w-pd', 1, false, 'charger-25w-pd-view-02', '/products/charger-25w-pd/charger-25w-pd-view-02.jpg', 'Amblaze 25W PD Wall Charger Type-C PD port top angle'),
    ('charger-25w-pd', 2, false, 'charger-25w-pd-view-03', '/products/charger-25w-pd/charger-25w-pd-view-03.jpg', 'Amblaze 25W PD Wall Charger specifications and Indian standard pins'),
    ('charger-25w-pd', 3, false, 'charger-25w-pd-view-04', '/products/charger-25w-pd/charger-25w-pd-view-04.jpg', 'Amblaze 25W PD Wall Charger paired with detachable Type-C cable'),
    ('charger-25w-pd', 4, false, 'charger-25w-pd-view-05', '/products/charger-25w-pd/charger-25w-pd-view-05.jpg', 'Amblaze 25W PD Wall Charger box packaging'),

    -- 03: charger-80w (5 views)
    ('charger-80w', 0, true,  'charger-80w-view-01', '/products/charger-80w/charger-80w-view-01.jpg', 'Amblaze 80W Adaptive Fast Charger hero studio profile'),
    ('charger-80w', 1, false, 'charger-80w-view-02', '/products/charger-80w/charger-80w-view-02.jpg', 'Amblaze 80W Adaptive Fast Charger high-current output port'),
    ('charger-80w', 2, false, 'charger-80w-view-03', '/products/charger-80w/charger-80w-view-03.jpg', 'Amblaze 80W Adaptive Fast Charger prongs and certification print'),
    ('charger-80w', 3, false, 'charger-80w-view-04', '/products/charger-80w/charger-80w-view-04.jpg', 'Amblaze 80W Adaptive Fast Charger complete set with 3A cable'),
    ('charger-80w', 4, false, 'charger-80w-view-05', '/products/charger-80w/charger-80w-view-05.jpg', 'Amblaze 80W Adaptive Fast Charger retail package box'),

    -- 04: charger-25w-pd-3a (5 views)
    ('charger-25w-pd-3a', 0, true,  'charger-25w-pd-3a-view-01', '/products/charger-25w-pd-3a/charger-25w-pd-3a-view-01.jpg', 'Amblaze 25W PD 3A Wall Charger hero front angle'),
    ('charger-25w-pd-3a', 1, false, 'charger-25w-pd-3a-view-02', '/products/charger-25w-pd-3a/charger-25w-pd-3a-view-02.jpg', 'Amblaze 25W PD 3A Wall Charger top port perspective'),
    ('charger-25w-pd-3a', 2, false, 'charger-25w-pd-3a-view-03', '/products/charger-25w-pd-3a/charger-25w-pd-3a-view-03.jpg', 'Amblaze 25W PD 3A Wall Charger dual pin connector base'),
    ('charger-25w-pd-3a', 3, false, 'charger-25w-pd-3a-view-04', '/products/charger-25w-pd-3a/charger-25w-pd-3a-view-04.jpg', 'Amblaze 25W PD 3A Wall Charger with detachable fast-charge cable'),
    ('charger-25w-pd-3a', 4, false, 'charger-25w-pd-3a-view-05', '/products/charger-25w-pd-3a/charger-25w-pd-3a-view-05.jpg', 'Amblaze 25W PD 3A Wall Charger box packaging'),

    -- 05: charger-65w (5 views)
    ('charger-65w', 0, true,  'charger-65w-view-01', '/products/charger-65w/charger-65w-view-01.jpg', 'Amblaze 65W Adaptive Fast Charger 5.4A front hero studio view'),
    ('charger-65w', 1, false, 'charger-65w-view-02', '/products/charger-65w/charger-65w-view-02.jpg', 'Amblaze 65W Adaptive Fast Charger 5.4A port interface'),
    ('charger-65w', 2, false, 'charger-65w-view-03', '/products/charger-65w/charger-65w-view-03.jpg', 'Amblaze 65W Adaptive Fast Charger 5.4A pins and specifications'),
    ('charger-65w', 3, false, 'charger-65w-view-04', '/products/charger-65w/charger-65w-view-04.jpg', 'Amblaze 65W Adaptive Fast Charger paired with 5.4A cable'),
    ('charger-65w', 4, false, 'charger-65w-view-05', '/products/charger-65w/charger-65w-view-05.jpg', 'Amblaze 65W Adaptive Fast Charger official box packaging'),

    -- 06: cable-lightning (4 views — view-04 excluded due to seller mismatch)
    ('cable-lightning', 0, true,  'cable-lightning-view-01', '/products/cable-lightning/cable-lightning-view-01.jpg', 'Amblaze 27W Type-C to Lightning cable coiled studio view'),
    ('cable-lightning', 1, false, 'cable-lightning-view-02', '/products/cable-lightning/cable-lightning-view-02.jpg', 'Amblaze 27W Type-C to Lightning connector tips closeup'),
    ('cable-lightning', 2, false, 'cable-lightning-view-03', '/products/cable-lightning/cable-lightning-view-03.jpg', 'Amblaze 27W Type-C to Lightning braided wire and strain relief'),
    ('cable-lightning', 3, false, 'cable-lightning-view-05', '/products/cable-lightning/cable-lightning-view-05.jpg', 'Amblaze 27W Type-C to Lightning packaging sleeve'),

    -- 07: cable-4-in-1 (5 views)
    ('cable-4-in-1', 0, true,  'cable-4-in-1-view-01', '/products/cable-4-in-1/cable-4-in-1-view-01.jpg', 'Amblaze 4-in-1 Braided Fast Charging Cable coiled view'),
    ('cable-4-in-1', 1, false, 'cable-4-in-1-view-02', '/products/cable-4-in-1/cable-4-in-1-view-02.jpg', 'Amblaze 4-in-1 Braided Cable modular tip switching detail'),
    ('cable-4-in-1', 2, false, 'cable-4-in-1-view-03', '/products/cable-4-in-1/cable-4-in-1-view-03.jpg', 'Amblaze 4-in-1 Braided Cable reinforced joints'),
    ('cable-4-in-1', 3, false, 'cable-4-in-1-view-04', '/products/cable-4-in-1/cable-4-in-1-view-04.jpg', 'Amblaze 4-in-1 Braided Cable C-to-C and Lightning modes'),
    ('cable-4-in-1', 4, false, 'cable-4-in-1-view-05', '/products/cable-4-in-1/cable-4-in-1-view-05.jpg', 'Amblaze 4-in-1 Braided Cable retail packaging'),

    -- 08: cable-usb-a-to-c (5 views)
    ('cable-usb-a-to-c', 0, true,  'cable-usb-a-to-c-view-01', '/products/cable-usb-a-to-c/cable-usb-a-to-c-view-01.jpg', 'Amblaze 65W USB-A to Type-C Cable coiled view'),
    ('cable-usb-a-to-c', 1, false, 'cable-usb-a-to-c-view-02', '/products/cable-usb-a-to-c/cable-usb-a-to-c-view-02.jpg', 'Amblaze 65W USB-A to Type-C Cable connector pins closeup'),
    ('cable-usb-a-to-c', 2, false, 'cable-usb-a-to-c-view-03', '/products/cable-usb-a-to-c/cable-usb-a-to-c-view-03.jpg', 'Amblaze 65W USB-A to Type-C Cable braided weave'),
    ('cable-usb-a-to-c', 3, false, 'cable-usb-a-to-c-view-04', '/products/cable-usb-a-to-c/cable-usb-a-to-c-view-04.jpg', 'Amblaze 65W USB-A to Type-C Cable full 1m length view'),
    ('cable-usb-a-to-c', 4, false, 'cable-usb-a-to-c-view-05', '/products/cable-usb-a-to-c/cable-usb-a-to-c-view-05.jpg', 'Amblaze 65W USB-A to Type-C Cable box packaging'),

    -- 09: cable-type-c-to-c (5 views)
    ('cable-type-c-to-c', 0, true,  'cable-type-c-to-c-view-01', '/products/cable-type-c-to-c/cable-type-c-to-c-view-01.jpg', 'Amblaze 65W Type-C to Type-C PD Cable coiled studio view'),
    ('cable-type-c-to-c', 1, false, 'cable-type-c-to-c-view-02', '/products/cable-type-c-to-c/cable-type-c-to-c-view-02.jpg', 'Amblaze 65W Type-C to Type-C PD Cable plug closeup'),
    ('cable-type-c-to-c', 2, false, 'cable-type-c-to-c-view-03', '/products/cable-type-c-to-c/cable-type-c-to-c-view-03.jpg', 'Amblaze 65W Type-C to Type-C PD Cable strain relief view'),
    ('cable-type-c-to-c', 3, false, 'cable-type-c-to-c-view-04', '/products/cable-type-c-to-c/cable-type-c-to-c-view-04.jpg', 'Amblaze 65W Type-C to Type-C PD Cable with organizer tie'),
    ('cable-type-c-to-c', 4, false, 'cable-type-c-to-c-view-05', '/products/cable-type-c-to-c/cable-type-c-to-c-view-05.jpg', 'Amblaze 65W Type-C to Type-C PD Cable package box')
)
INSERT INTO public.product_images (
  product_id,
  sort_order,
  is_primary,
  asset_key,
  image_url,
  alt_text,
  source_url
)
SELECT
  p.id,
  s.sort_order,
  s.is_primary,
  s.asset_key,
  s.image_url,
  s.alt_text,
  p.source_listing_url
FROM image_seed s
JOIN public.products p ON p.slug = s.slug;
