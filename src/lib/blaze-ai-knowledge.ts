import type { CatalogProduct } from "@/lib/catalog";

/* ============================================================================
 * AMBLAZE — Blaze AI Deep Knowledge Graph & Intent Resolvers
 * 100% client-side | Zero LLM credits | Strict stock privacy | Strict TS
 * ========================================================================== */

export interface ActiveCoupon {
  code: string;
  discount_kind: string;
  discount_value: number;
  minimum_order_inr: number;
  is_active: boolean;
  starts_at: string | null;
  expires_at: string | null;
  max_uses: number | null;
  uses_count: number;
}

export interface StockStatusBadge {
  label: string;
  shortLabel: string;
  tone: "in" | "low" | "out";
  available: boolean;
}

export interface PhoneProfile {
  id: string;
  brandLabel: string;
  matchKeywords: string[];
  displayTitle: string;
  portType: "usb-c" | "lightning";
  wattageRecommended: string;
  estimatedChargeTime: string;
  chargerSlug: string;
  cableSlug: string;
  compatibleChargerSlugs: string[];
  compatibleCableSlugs: string[];
  why: string;
}

export interface ProductKnowledgeEntry {
  slug: string;
  shortName: string;
  aliases: string[];
  category: "charger" | "cable";
  wattageLabel: string;
  amperageLabel: string;
  protocol: string;
  lengthLabel: string;
  inTheBox: string;
  specs: string;
  benefits: string[];
  safetyNotes: string;
  dataTransferNotes: string;
  bestFor: string;
  pairSlugs: string[];
  kitTip: string;
}

export interface PincodeZoneInfo {
  city: string;
  days: string;
  courier: string;
}

/**
 * STRICT STOCK PRIVACY RULE:
 * Never disclose exact numerical inventory quantities anywhere in Blaze AI.
 */
export function getBlazeStockStatus(stockQty: number | null): StockStatusBadge {
  if (stockQty === 0) {
    return {
      label: "Currently Out of Stock — restocking soon.",
      shortLabel: "Out of Stock",
      tone: "out",
      available: false,
    };
  }
  if (stockQty !== null && stockQty > 0 && stockQty <= 5) {
    return {
      label: "Limited Stock Available.",
      shortLabel: "Limited Stock",
      tone: "low",
      available: true,
    };
  }
  return {
    label: "In Stock — ready to dispatch.",
    shortLabel: "In Stock",
    tone: "in",
    available: true,
  };
}

export function isSafeInternalPath(path: string | null | undefined): path is string {
  return typeof path === "string" && path.startsWith("/") && !path.startsWith("//");
}

export const QUICK_BRAND_CHIPS = [
  "iPhone",
  "Samsung",
  "OnePlus / Realme",
  "Xiaomi / Poco",
  "Pixel",
];

export const PRODUCT_KNOWLEDGE: Record<string, ProductKnowledgeEntry> = {
  "charger-adaptive": {
    slug: "charger-adaptive",
    shortName: "Adaptive Fast Charging Wall Charger",
    aliases: ["adaptive", "standard charger", "basic charger", "normal charger", "everyday charger"],
    category: "charger",
    wattageLabel: "Adaptive Fast",
    amperageLabel: "Multi-Voltage",
    protocol: "Adaptive Fast Charging",
    lengthLabel: "Compact 2-Pin Brick",
    inTheBox: "Adaptive Fast Wall Brick + bundled detachable charging cable",
    specs: "Indian standard 2-pin plug, multi-voltage adaptive fast charging, bundled detachable cable.",
    benefits: [
      "Automatically regulates voltage to match your phone, TWS earbuds, or Bluetooth speaker safely.",
      "Includes a bundled detachable cable in the retail box — ready to plug in immediately.",
      "Compact, lightweight Indian 2-pin design that sits firmly in wall sockets.",
      "Built-in multi-layer over-voltage, over-current, and thermal protection for overnight safety.",
    ],
    safetyNotes:
      "Smart thermal control plus over-voltage, over-current, and short-circuit safeguards let you charge overnight with zero battery stress.",
    dataTransferNotes:
      "The brick handles power delivery; the bundled detachable cable also supports everyday charging and syncing.",
    bestFor: "Everyday smartphones, TWS earbuds, Bluetooth speakers, and backup travel carry.",
    pairSlugs: ["cable-usb-a-to-c", "cable-4-in-1"],
    kitTip:
      "Pair with our 1m 4-in-1 Braided Cable so one brick handles your phone, earbuds, and powerbank.",
  },
  "charger-25w-pd": {
    slug: "charger-25w-pd",
    shortName: "25W PD Wall Charger",
    aliases: ["25w pd", "25w charger", "25 w pd", "25w wall", "pd charger", "iphone charger", "samsung charger"],
    category: "charger",
    wattageLabel: "25W",
    amperageLabel: "3A PD",
    protocol: "USB-C PD 3.0",
    lengthLabel: "Compact 2-Pin Brick",
    inTheBox: "25W USB-C PD Brick + bundled detachable cable",
    specs: "25W USB-C Power Delivery (PD 3.0), compact brick, multi-layer thermal protection, bundled detachable cable.",
    benefits: [
      "Hits Apple's optimal 20W–25W USB-PD curve (0 to 50% in ~25 mins on iPhone 11–16) without excess heat.",
      "Triggers Samsung Super Fast Charging (25W) on Galaxy S, Z, A, and M series.",
      "Ships with a bundled detachable cable inside the retail box.",
      "Cool-running compact build protects long-term battery health.",
    ],
    safetyNotes:
      "Multi-layer thermal protection and strict USB-PD 3.0 voltage negotiation prevent overheating and protect battery longevity.",
    dataTransferNotes:
      "Dedicated USB-C Power Delivery brick; pair with our 65W 5-Core Type-C to C Cable for fast charging plus reliable data sync.",
    bestFor: "iPhone 11–16 series, Samsung Galaxy S21–S25 & A/M series, Google Pixel 6–9, Nothing Phone.",
    pairSlugs: ["cable-type-c-to-c", "cable-lightning"],
    kitTip:
      "Bundle with our 65W 5-Core Type-C to C Cable (or 27W Lightning Cable for iPhone 14 & older) for optimal PD speeds.",
  },
  "charger-25w-pd-3a": {
    slug: "charger-25w-pd-3a",
    shortName: "25W PD 3A Wall Charger",
    aliases: ["25w pd 3a", "25w 3a", "pd 3a", "3a charger", "25 w 3a"],
    category: "charger",
    wattageLabel: "25W",
    amperageLabel: "3A Sustained",
    protocol: "USB-C PD 3.0 (3A)",
    lengthLabel: "Compact 2-Pin Brick",
    inTheBox: "25W PD 3A Brick + bundled detachable fast-charge cable",
    specs: "25W USB-C PD delivering full 3A sustained current, bundled detachable fast-charge cable.",
    benefits: [
      "Sustains a steady 3A high-current output for consistent top-up speeds even while using your phone.",
      "Ideal for iPhones, Samsung Galaxy phones, Google Pixel, and USB-C iPads.",
      "Includes a detachable fast-charge cable in the box.",
      "Engineered with surge and thermal protection to keep battery temperatures low.",
    ],
    safetyNotes:
      "Regulated 3A USB-PD circuit prevents voltage spikes and thermal throttling during back-to-back charges.",
    dataTransferNotes:
      "Dedicated USB-C PD wall brick; pair with our 5-Core PD cables when you also need high-speed file transfer.",
    bestFor: "Steady 3A high-current top-ups on iPhones, Samsung Galaxy devices, Pixel, and iPads.",
    pairSlugs: ["cable-type-c-to-c", "cable-lightning"],
    kitTip:
      "Bundle with our 65W Type-C to C 5-Core Cable for rock-steady 3A charging with zero voltage drop.",
  },
  "charger-65w": {
    slug: "charger-65w",
    shortName: "65W Adaptive Fast Charging 5.4A Wall Charger",
    aliases: ["65w", "65 w", "5.4a", "65w charger", "65w adaptive"],
    category: "charger",
    wattageLabel: "65W",
    amperageLabel: "5.4A High-Current",
    protocol: "Adaptive / High Current",
    lengthLabel: "High-Output 2-Pin Brick",
    inTheBox: "65W 5.4A Wall Brick + bundled high-amperage detachable cable",
    specs: "65W peak output, massive 5.4A current delivery, low-heat architecture, bundled high-amperage cable.",
    benefits: [
      "Massive 5.4A current delivery rapidly replenishes high-capacity Android batteries (0–50% in ~19 mins on compatible phones).",
      "Low-heat internal architecture keeps both brick and phone cooler during high-wattage sessions.",
      "Includes a high-amperage detachable cable right in the box.",
      "Versatile enough to fast-charge OnePlus, Realme, Xiaomi, Redmi Note, Poco, Vivo, and iQOO.",
    ],
    safetyNotes:
      "Low-heat thermal architecture with over-current, over-voltage, and short-circuit protection engineered for sustained 5.4A loads.",
    dataTransferNotes:
      "Wall charger designed for rapid 65W power delivery; its detachable cable handles everyday data sync too.",
    bestFor: "OnePlus, Realme, Redmi Note, Xiaomi, Poco, Vivo, iQOO, and heavy power users.",
    pairSlugs: ["cable-4-in-1", "cable-type-c-to-c", "cable-usb-a-to-c"],
    kitTip:
      "Bundle with our 1m 4-in-1 Braided Cable for multi-device charging across iPhone, Android, and earbuds.",
  },
  "charger-80w": {
    slug: "charger-80w",
    shortName: "80W Adaptive Fast Charging 3A Wall Charger",
    aliases: ["80w", "80 w", "80w charger", "80w adaptive", "flagship charger", "fastest charger"],
    category: "charger",
    wattageLabel: "80W",
    amperageLabel: "3A Flagship",
    protocol: "Flagship Rapid Adaptive",
    lengthLabel: "Flagship 2-Pin Brick",
    inTheBox: "80W Flagship Brick + bundled 3A high-gauge detachable cable",
    specs: "80W high-speed flagship charging brick with 3A high-gauge detachable cable included.",
    benefits: [
      "AMBLAZE's highest-wattage brick — built for ultra-rapid flagship top-ups (0–50% in ~16–20 mins on compatible phones).",
      "Ships with a thick 3A high-gauge detachable cable engineered for 80W peak delivery.",
      "Intelligently steps down wattage for earbuds, powerbanks, and standard phones without harming them.",
      "Multi-stage thermal and surge shielding for safe everyday rapid charging.",
    ],
    safetyNotes:
      "Smart adaptive handshake automatically steps down power for lower-wattage accessories, with built-in heat and surge protection.",
    dataTransferNotes:
      "Flagship 80W wall brick; pair with our 65W 5-Core Type-C to C Cable for a spare travel/data cable.",
    bestFor: "Flagship rapid top-ups on OnePlus 10/11/12, Realme GT, Vivo X-series, and iQOO Neo/Pro.",
    pairSlugs: ["cable-type-c-to-c", "cable-usb-a-to-c"],
    kitTip: "Pair with our 65W 5-Core Type-C to C Cable for a travel-ready flagship rapid charging setup.",
  },
  "cable-lightning": {
    slug: "cable-lightning",
    shortName: "27W Type-C to Lightning Cable (1m, 5-Core)",
    aliases: ["lightning", "27w cable", "iphone cable", "c to lightning", "type c to lightning"],
    category: "cable",
    wattageLabel: "27W PD",
    amperageLabel: "5-Core",
    protocol: "USB-C to Lightning PD",
    lengthLabel: "1 Meter",
    inTheBox: "1m 27W 5-Core Type-C to Lightning Cable",
    specs: "1m length, 27W PD fast charge rating, 5-Core reinforced wiring, aluminum alloy connectors.",
    benefits: [
      "Unlocks full 27W USB-C Power Delivery fast charging on iPhone 14, 13, 12, 11, X, and SE (0–50% in ~30 mins).",
      "5-Core reinforced pure copper wiring eliminates voltage drop and supports stable high-speed data sync.",
      "Aluminum alloy connector shells resist bending, fraying, and loose-port wobble.",
      "Practical 1-meter length keeps desks, bedside tables, and powerbank setups tidy.",
    ],
    safetyNotes:
      "5-Core shielded copper conductors prevent overheating at the Lightning tip and maintain stable voltage.",
    dataTransferNotes:
      "Yes — 5-Core wiring supports full-speed data sync between your Lightning iPhone/iPad and Mac/PC, plus Apple CarPlay.",
    bestFor: "iPhone 14 / 13 / 12 / 11 / X / SE, Lightning AirPods, and Lightning iPads.",
    pairSlugs: ["charger-25w-pd", "charger-25w-pd-3a"],
    kitTip: "Pair with our 25W PD Wall Charger to hit 0–50% in ~30 minutes on Lightning iPhones.",
  },
  "cable-type-c-to-c": {
    slug: "cable-type-c-to-c",
    shortName: "65W 5-Core Type-C to Type-C PD Cable (1m)",
    aliases: ["type-c to c", "type c to c", "c to c", "c-to-c", "usb-c to usb-c", "65w pd cable", "pd cable"],
    category: "cable",
    wattageLabel: "65W PD",
    amperageLabel: "5-Core Pure Copper",
    protocol: "USB-C to USB-C PD",
    lengthLabel: "1 Meter",
    inTheBox: "1m 65W 5-Core Type-C to C Cable + silicone cable tie",
    specs: "1m length, 65W Power Delivery rated, 5-Core pure copper data & power cores, silicone tie included.",
    benefits: [
      "Rated up to 65W USB-C Power Delivery — powers iPhone 15/16, Samsung Galaxy, Pixel, iPad Pro/Air, and powerbanks at full speed.",
      "5-Core pure copper conductors deliver cleaner power with minimal heat and fast data transfer.",
      "Includes a reusable silicone cable tie so it packs neatly in pockets or backpacks without tangling.",
      "Works seamlessly with 25W PD, 65W, and 80W USB-C adapters.",
    ],
    safetyNotes:
      "Thick 5-Core pure copper lanes reduce electrical resistance and prevent connector overheating even at 65W.",
    dataTransferNotes:
      "Yes — supports fast USB data transfer, Android Auto, and Apple CarPlay (USB-C) alongside 65W charging.",
    bestFor: "iPhone 15 & 16, Samsung Galaxy, Pixel, Nothing Phone, USB-C iPads, and powerbanks.",
    pairSlugs: ["charger-25w-pd", "charger-65w", "charger-80w"],
    kitTip: "Pair with our 25W PD or 65W Wall Charger for cool, full-speed USB-C Power Delivery.",
  },
  "cable-usb-a-to-c": {
    slug: "cable-usb-a-to-c",
    shortName: "65W USB Type-A to Type-C Cable (1m)",
    aliases: ["usb-a to c", "usb a to c", "a to c", "a-to-c", "usb a cable", "car cable"],
    category: "cable",
    wattageLabel: "65W",
    amperageLabel: "High-Current",
    protocol: "USB-A to Type-C Fast Charge",
    lengthLabel: "1 Meter",
    inTheBox: "1m 65W USB Type-A to Type-C Cable",
    specs: "1m length, supports up to 65W high-current fast charging from standard USB-A adapters and car chargers.",
    benefits: [
      "Handles up to 65W high-current fast charging from standard USB-A wall bricks and car chargers.",
      "Reinforced strain-relief collars prevent the neck breakage common on ordinary cables.",
      "Supports fast PC data sync and wired Android Auto in cars with USB-A dashboard ports.",
      "1-meter length is ideal for car consoles, desktops, and wall outlets without excess slack.",
    ],
    safetyNotes:
      "High-gauge internal wiring handles high-amperage adaptive charging safely without warming up.",
    dataTransferNotes:
      "Yes — supports reliable PC/laptop file transfer and wired Android Auto connections.",
    bestFor: "USB-A wall adapters, in-car charging ports, Android Auto, and PC data sync.",
    pairSlugs: ["charger-65w", "charger-80w"],
    kitTip: "Pair with our 65W Adaptive 5.4A Wall Charger for high-current Android top-ups.",
  },
  "cable-4-in-1": {
    slug: "cable-4-in-1",
    shortName: "4-in-1 Braided Fast Charging Cable (1m, 5-Core)",
    aliases: ["4-in-1", "4 in 1", "4in1", "four in one", "braided", "multi cable", "all in one", "travel cable"],
    category: "cable",
    wattageLabel: "Multi-Mode Fast",
    amperageLabel: "5-Core Braided",
    protocol: "C-C / C-Lightning / A-C / A-Lightning",
    lengthLabel: "1 Meter",
    inTheBox: "1m 4-in-1 Braided Cable with attached modular swivel tips",
    specs: "1m high-density braided sleeve, 5-Core wiring, modular swivel tips: Type-C to C, Type-C to Lightning, USB-A to C, USB-A to Lightning.",
    benefits: [
      "Replaces 4 separate cables with 1 — switches instantly between C-to-C, C-to-Lightning, A-to-C, and A-to-Lightning.",
      "Tangle-free high-density nylon braided jacket resists fraying and daily backpack wear.",
      "Attached swivel adapter tips never get lost in your bag or car.",
      "5-Core reinforced copper wiring supports fast charging AND data transfer across both iPhone and Android.",
      "Built for travelers, office bags, cars, and multi-device households (iPhone + Android + earbuds + powerbank).",
    ],
    safetyNotes:
      "5-Core insulated conductors and precision metal-housed swivel connectors ensure tight fit and safe current delivery across all 4 modes.",
    dataTransferNotes:
      "Yes — 5-Core architecture supports both fast charging and stable data transfer across USB-C and Lightning modes.",
    bestFor: "Travel, daily office carry, cars, and anyone using both iPhone (Lightning or USB-C) and Android.",
    pairSlugs: ["charger-65w", "charger-25w-pd"],
    kitTip: "Bundle with our 65W Wall Charger for an all-in-one desk or travel power kit.",
  },
};

export const PHONE_PROFILES: PhoneProfile[] = [
  {
    id: "iphone-usb-c",
    brandLabel: "iPhone 15 / 16",
    matchKeywords: ["iphone 16", "iphone 15", "16 pro", "15 pro", "16 plus", "15 plus", "iphone"],
    displayTitle: "iPhone 15 & 16 Series (USB-C)",
    portType: "usb-c",
    wattageRecommended: "Supports up to 27W USB-PD (optimal 20W–25W curve)",
    estimatedChargeTime: "0 to 50% in ~25 minutes with our 25W PD Wall Charger",
    chargerSlug: "charger-25w-pd",
    cableSlug: "cable-type-c-to-c",
    compatibleChargerSlugs: ["charger-25w-pd", "charger-25w-pd-3a", "charger-65w", "charger-80w", "charger-adaptive"],
    compatibleCableSlugs: ["cable-type-c-to-c", "cable-4-in-1", "cable-usb-a-to-c"],
    why: "Delivers Apple's optimal 20W–25W USB-PD charging curve with low heat and long-term battery protection.",
  },
  {
    id: "iphone-lightning",
    brandLabel: "iPhone 11–14 (Lightning)",
    matchKeywords: ["iphone 14", "iphone 13", "iphone 12", "iphone 11", "iphone x", "iphone se", "lightning"],
    displayTitle: "iPhone 14 / 13 / 12 / 11 / SE (Lightning)",
    portType: "lightning",
    wattageRecommended: "Supports up to 27W USB-PD via Lightning",
    estimatedChargeTime: "0 to 50% in ~30 minutes with our 25W PD 3A Charger",
    chargerSlug: "charger-25w-pd-3a",
    cableSlug: "cable-lightning",
    compatibleChargerSlugs: ["charger-25w-pd", "charger-25w-pd-3a", "charger-65w", "charger-80w", "charger-adaptive"],
    compatibleCableSlugs: ["cable-lightning", "cable-4-in-1"],
    why: "Matches Apple's fast-charge USB-C PD handshake with a reinforced 5-Core Lightning cable.",
  },
  {
    id: "samsung",
    brandLabel: "Samsung",
    matchKeywords: ["samsung", "galaxy", "s25", "s24", "s23", "s22", "s21", "z fold", "z flip", "a55", "a54", "m34"],
    displayTitle: "Samsung Galaxy S / Z / A / M Series",
    portType: "usb-c",
    wattageRecommended: "Supports 25W Super Fast Charging (USB-PD / PPS)",
    estimatedChargeTime: "0 to 50% in ~27 minutes with our 25W PD Wall Charger",
    chargerSlug: "charger-25w-pd",
    cableSlug: "cable-type-c-to-c",
    compatibleChargerSlugs: ["charger-25w-pd", "charger-25w-pd-3a", "charger-65w", "charger-80w", "charger-adaptive"],
    compatibleCableSlugs: ["cable-type-c-to-c", "cable-4-in-1", "cable-usb-a-to-c"],
    why: "Triggers Samsung Super Fast Charging cleanly while keeping thermals in check.",
  },
  {
    id: "oneplus-realme",
    brandLabel: "OnePlus / Realme",
    matchKeywords: ["oneplus", "realme", "oppo", "vivo", "iqoo", "nord", "gt", "supervooc", "vooc", "dash"],
    displayTitle: "OnePlus / Realme / Oppo / Vivo / iQOO",
    portType: "usb-c",
    wattageRecommended: "Supports 65W–80W High-Current Rapid Charging",
    estimatedChargeTime: "0 to 50% in ~16–20 minutes with our 80W Adaptive Charger",
    chargerSlug: "charger-80w",
    cableSlug: "cable-type-c-to-c",
    compatibleChargerSlugs: ["charger-80w", "charger-65w", "charger-25w-pd", "charger-25w-pd-3a", "charger-adaptive"],
    compatibleCableSlugs: ["cable-type-c-to-c", "cable-usb-a-to-c", "cable-4-in-1"],
    why: "High-amperage adaptive power delivery engineered for flagship rapid battery replenishment.",
  },
  {
    id: "xiaomi-poco",
    brandLabel: "Xiaomi / Poco",
    matchKeywords: ["xiaomi", "poco", "redmi", "mi ", "note 13", "note 14", "hypercharge"],
    displayTitle: "Xiaomi / Redmi / Poco Series",
    portType: "usb-c",
    wattageRecommended: "Supports up to 65W High-Current Fast Charging (5.4A)",
    estimatedChargeTime: "0 to 50% in ~19 minutes with our 65W 5.4A Wall Charger",
    chargerSlug: "charger-65w",
    cableSlug: "cable-usb-a-to-c",
    compatibleChargerSlugs: ["charger-65w", "charger-80w", "charger-25w-pd", "charger-25w-pd-3a", "charger-adaptive"],
    compatibleCableSlugs: ["cable-usb-a-to-c", "cable-type-c-to-c", "cable-4-in-1"],
    why: "Sustains up to 5.4A high-current throughput with low-heat architecture for high-drain Android phones.",
  },
  {
    id: "pixel-nothing",
    brandLabel: "Pixel / Nothing",
    matchKeywords: ["pixel", "nothing", "motorola", "moto", "cmf", "ipad"],
    displayTitle: "Google Pixel / Nothing Phone / USB-C Tablets",
    portType: "usb-c",
    wattageRecommended: "Supports up to 25W–30W USB-PD",
    estimatedChargeTime: "0 to 50% in ~28 minutes with our 25W PD 3A Charger",
    chargerSlug: "charger-25w-pd-3a",
    cableSlug: "cable-type-c-to-c",
    compatibleChargerSlugs: ["charger-25w-pd-3a", "charger-25w-pd", "charger-65w", "charger-80w", "charger-adaptive"],
    compatibleCableSlugs: ["cable-type-c-to-c", "cable-4-in-1", "cable-usb-a-to-c"],
    why: "Clean USB-PD compliance that protects battery health without thermal throttling.",
  },
];

const PINCODE_PREFIX_ZONES: Record<string, PincodeZoneInfo> = {
  "11": { city: "Delhi NCR", days: "1–2 business days", courier: "Express Courier" },
  "12": { city: "Gurugram / Haryana", days: "2–3 business days", courier: "Express Courier" },
  "14": { city: "Punjab / Chandigarh", days: "2–4 business days", courier: "Express Courier" },
  "20": { city: "Noida / Greater Noida / UP", days: "1–2 business days", courier: "Express Courier" },
  "22": { city: "Lucknow / UP", days: "2–4 business days", courier: "Express Courier" },
  "30": { city: "Jaipur / Rajasthan", days: "2–3 business days", courier: "Express Courier" },
  "38": { city: "Ahmedabad / Gujarat", days: "2–3 business days", courier: "Express Courier" },
  "39": { city: "Surat / Vadodara", days: "2–4 business days", courier: "Express Courier" },
  "40": { city: "Mumbai / Thane", days: "2–3 business days", courier: "Express Courier" },
  "41": { city: "Pune / Maharashtra", days: "2–3 business days", courier: "Express Courier" },
  "45": { city: "Indore / Madhya Pradesh", days: "3–4 business days", courier: "Standard Air" },
  "50": { city: "Hyderabad / Telangana", days: "2–3 business days", courier: "Express Courier" },
  "56": { city: "Bengaluru / Karnataka", days: "2–3 business days", courier: "Express Courier" },
  "60": { city: "Chennai / Tamil Nadu", days: "2–3 business days", courier: "Express Courier" },
  "68": { city: "Kochi / Kerala", days: "3–4 business days", courier: "Standard Air" },
  "70": { city: "Kolkata / West Bengal", days: "2–3 business days", courier: "Express Courier" },
  "75": { city: "Bhubaneswar / Odisha", days: "3–5 business days", courier: "Standard Air" },
  "78": { city: "Guwahati / North-East", days: "4–6 business days", courier: "Regional Express" },
  "79": { city: "North-East India", days: "5–7 business days", courier: "Regional Express" },
  "18": { city: "Jammu & Kashmir", days: "4–6 business days", courier: "Regional Express" },
  "19": { city: "Srinagar / Ladakh", days: "5–7 business days", courier: "Regional Express" },
};

const CITY_NAME_ZONES: Array<{ keywords: string[]; info: PincodeZoneInfo }> = [
  { keywords: ["bengaluru", "bangalore"], info: { city: "Bengaluru", days: "2–3 business days", courier: "Express Courier" } },
  { keywords: ["delhi", "new delhi", "ncr"], info: { city: "Delhi NCR", days: "1–2 business days", courier: "Express Courier" } },
  { keywords: ["noida", "greater noida", "ghaziabad", "gurugram", "gurgaon", "faridabad"], info: { city: "Delhi NCR / Noida", days: "1–2 business days", courier: "Express Courier" } },
  { keywords: ["mumbai", "navi mumbai", "thane"], info: { city: "Mumbai", days: "2–3 business days", courier: "Express Courier" } },
  { keywords: ["pune"], info: { city: "Pune", days: "2–3 business days", courier: "Express Courier" } },
  { keywords: ["hyderabad", "secunderabad"], info: { city: "Hyderabad", days: "2–3 business days", courier: "Express Courier" } },
  { keywords: ["chennai"], info: { city: "Chennai", days: "2–3 business days", courier: "Express Courier" } },
  { keywords: ["kolkata", "calcutta"], info: { city: "Kolkata", days: "2–3 business days", courier: "Express Courier" } },
  { keywords: ["ahmedabad", "surat", "vadodara"], info: { city: "Gujarat Metro", days: "2–3 business days", courier: "Express Courier" } },
  { keywords: ["jaipur", "chandigarh", "lucknow", "indore"], info: { city: "Tier-1 Metro", days: "2–4 business days", courier: "Express Courier" } },
  { keywords: ["kochi", "cochin", "trivandrum", "coimbatore", "bhubaneswar"], info: { city: "South / East Hub", days: "3–4 business days", courier: "Standard Air" } },
];

export function matchPhoneProfile(text: string): PhoneProfile | null {
  const q = text.toLowerCase();
  const lightning = PHONE_PROFILES.find((p) => p.id === "iphone-lightning");
  if (lightning && lightning.matchKeywords.some((kw) => q.includes(kw))) {
    return lightning;
  }
  for (const profile of PHONE_PROFILES) {
    if (profile.id === "iphone-lightning") continue;
    if (profile.matchKeywords.some((kw) => q.includes(kw))) {
      return profile;
    }
  }
  return null;
}

export function resolveTargetProductSlug(
  text: string,
  products: CatalogProduct[],
  pageSlug: string | null,
  lastSlug: string | null,
): { slug: string | null; explicitlyNamed: boolean } {
  const lower = text.toLowerCase();

  const orderedSlugs = [
    "cable-4-in-1",
    "cable-lightning",
    "cable-type-c-to-c",
    "cable-usb-a-to-c",
    "charger-25w-pd-3a",
    "charger-25w-pd",
    "charger-80w",
    "charger-65w",
    "charger-adaptive",
  ];

  for (const slug of orderedSlugs) {
    const entry = PRODUCT_KNOWLEDGE[slug];
    if (!entry) continue;
    if (lower.includes(slug)) return { slug, explicitlyNamed: true };
    if (entry.aliases.some((alias) => lower.includes(alias))) {
      return { slug, explicitlyNamed: true };
    }
  }

  for (const p of products) {
    const words = p.name
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !["wall", "fast", "charging", "charger", "cable", "amblaze"].includes(w));
    if (words.length > 0 && words.every((w) => lower.includes(w))) {
      return { slug: p.slug, explicitlyNamed: true };
    }
  }

  const refersToCurrent =
    /\b(this|it|its|product|item|here|this one|current|benefits|benefit|pros|specs|spec|features|worth|box|length|price|cost|stock|available|safe|heat|heating|data|transfer|braided|good|bad|why buy|tell me about)\b/i.test(
      lower,
    );

  if (pageSlug && PRODUCT_KNOWLEDGE[pageSlug]) {
    return { slug: pageSlug, explicitlyNamed: false };
  }
  if (refersToCurrent && lastSlug && PRODUCT_KNOWLEDGE[lastSlug]) {
    return { slug: lastSlug, explicitlyNamed: false };
  }

  return { slug: null, explicitlyNamed: false };
}

export function resolvePincodeZone(text: string): { pincode: string | null; info: PincodeZoneInfo } | null {
  const pinMatch = text.match(/\b([1-9][0-9]{5})\b/);
  if (pinMatch && pinMatch[1]) {
    const pin = pinMatch[1];
    const prefix = pin.slice(0, 2);
    const zone = PINCODE_PREFIX_ZONES[prefix] ?? {
      city: `PIN ${pin}`,
      days: "3–5 business days",
      courier: "Pan-India Express",
    };
    return { pincode: pin, info: zone };
  }

  const lower = text.toLowerCase();
  for (const entry of CITY_NAME_ZONES) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return { pincode: null, info: entry.info };
    }
  }

  if (/\b(deliver|delivery|shipping|pincode|pin code|how fast|dispatch)\b/i.test(lower)) {
    return {
      pincode: null,
      info: { city: "Pan-India", days: "3–5 business days", courier: "Express Courier" },
    };
  }
  return null;
}
