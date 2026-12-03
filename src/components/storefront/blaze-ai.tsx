import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Layers,
  MapPin,
  Package,
  PackageCheck,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice, productImage, productsQueryOptions, type CatalogProduct } from "@/lib/catalog";
import { lookupOrderByTrackingFn, type LookupTrackingResult } from "@/lib/razorpay.functions";
import { useAuth, useCart } from "./app-context";
import { promotionalBannersQueryOptions, type PromotionalBanner } from "./top-banner-slider";

/* ============================================================================
 * AMBLAZE — Blaze AI ⚡ Conversational Hardware & Charging Concierge
 * 100% client-side + live Supabase catalog/banners/coupons + secure server tracking
 * Zero external LLM credits | Strict stock privacy | Strict TS compliant
 * ========================================================================== */

interface ActiveCoupon {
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

interface StockStatusBadge {
  label: string;
  shortLabel: string;
  tone: "in" | "low" | "out";
  available: boolean;
}

interface PhoneProfile {
  id: string;
  brandLabel: string;
  matchKeywords: string[];
  displayTitle: string;
  wattageRecommended: string;
  estimatedChargeTime: string;
  chargerSlug: string;
  cableSlug: string;
  why: string;
}

interface ProductKnowledgeEntry {
  slug: string;
  category: "charger" | "cable";
  wattageLabel: string;
  amperageLabel: string;
  protocol: string;
  inTheBox: string;
  specs: string;
  bestFor: string;
  pairSlugs: string[];
  kitTip: string;
}

interface PincodeZoneInfo {
  city: string;
  days: string;
  courier: string;
}

type ChatCardPayload =
  | { kind: "brand-chips" }
  | {
      kind: "phone-match";
      profile: PhoneProfile;
      charger: CatalogProduct | null;
      cable: CatalogProduct | null;
    }
  | { kind: "order-tracker"; prefillOrderNumber: string }
  | {
      kind: "pincode-estimate";
      pincode: string | null;
      city: string;
      days: string;
      courier: string;
    }
  | { kind: "spec-comparison"; slugs: string[] }
  | {
      kind: "kit-builder";
      headline: string;
      tip: string;
      couponCode: string | null;
      chargerSlug: string;
      cableSlug: string;
    }
  | { kind: "product-cards"; slugs: string[]; badgeLabel?: string }
  | { kind: "offers"; banners: PromotionalBanner[]; coupons: ActiveCoupon[] };

interface ChatMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  card?: ChatCardPayload;
  chips?: string[];
  timestamp: string;
}

/**
 * STRICT STOCK PRIVACY RULE:
 * Never disclose exact numerical inventory quantities anywhere in Blaze AI.
 */
function getBlazeStockStatus(stockQty: number | null): StockStatusBadge {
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

function isSafeInternalPath(path: string | null | undefined): path is string {
  return typeof path === "string" && path.startsWith("/") && !path.startsWith("//");
}

const PRODUCT_KNOWLEDGE: Record<string, ProductKnowledgeEntry> = {
  "charger-adaptive": {
    slug: "charger-adaptive",
    category: "charger",
    wattageLabel: "Adaptive Fast",
    amperageLabel: "Multi-Voltage",
    protocol: "Adaptive Fast Charging",
    inTheBox: "Wall brick + bundled detachable cable",
    specs: "Indian standard 2-pin plug, multi-voltage adaptive fast charging, bundled cable.",
    bestFor: "Everyday smartphones, TWS earbuds, Bluetooth speakers, and backup travel carry.",
    pairSlugs: ["cable-usb-a-to-c", "cable-4-in-1"],
    kitTip:
      "Pair with our 1m 4-in-1 Braided Cable so one brick handles your phone, earbuds, and powerbank.",
  },
  "charger-25w-pd": {
    slug: "charger-25w-pd",
    category: "charger",
    wattageLabel: "25W",
    amperageLabel: "3A PD",
    protocol: "USB-C PD 3.0",
    inTheBox: "25W PD brick + bundled detachable cable",
    specs: "25W USB-C Power Delivery, compact brick, multi-layer thermal protection, bundled cable.",
    bestFor: "iPhone 11–16 series, Samsung Galaxy S21–S25 & A/M series, Google Pixel 6–9, Nothing Phone.",
    pairSlugs: ["cable-type-c-to-c", "cable-lightning"],
    kitTip:
      "Bundle with our 65W 5-Core Type-C to C Cable (or 27W Lightning Cable for iPhone 14 & older) for optimal PD speeds.",
  },
  "charger-25w-pd-3a": {
    slug: "charger-25w-pd-3a",
    category: "charger",
    wattageLabel: "25W",
    amperageLabel: "3A Sustained",
    protocol: "USB-C PD 3.0 (3A)",
    inTheBox: "25W PD 3A brick + bundled fast-charge cable",
    specs: "25W USB-C PD delivering full 3A sustained output, bundled detachable fast-charge cable.",
    bestFor: "Steady 3A high-current top-ups on iPhones, Samsung Galaxy devices, and iPads.",
    pairSlugs: ["cable-type-c-to-c", "cable-lightning"],
    kitTip:
      "Bundle with our 65W Type-C to C 5-Core Cable for rock-steady 3A charging with zero voltage drop.",
  },
  "charger-65w": {
    slug: "charger-65w",
    category: "charger",
    wattageLabel: "65W",
    amperageLabel: "5.4A High-Current",
    protocol: "Adaptive / High Current",
    inTheBox: "65W brick + bundled high-amperage cable",
    specs: "65W peak output, massive 5.4A current delivery, low-heat architecture, bundled high-amperage cable.",
    bestFor: "OnePlus, Realme, Redmi Note, Xiaomi, Poco, Vivo, iQOO, and power users.",
    pairSlugs: ["cable-4-in-1", "cable-type-c-to-c", "cable-usb-a-to-c"],
    kitTip:
      "Bundle with our 1m 4-in-1 Braided Cable for multi-device charging across iPhone, Android, and earbuds.",
  },
  "charger-80w": {
    slug: "charger-80w",
    category: "charger",
    wattageLabel: "80W",
    amperageLabel: "3A Flagship",
    protocol: "Flagship Rapid Adaptive",
    inTheBox: "80W brick + bundled 3A high-gauge cable",
    specs: "80W high-speed charging brick, 3A high-gauge detachable cable included.",
    bestFor: "Flagship rapid top-ups on OnePlus 10/11/12, Realme GT, Vivo X-series, and iQOO Neo/Pro.",
    pairSlugs: ["cable-type-c-to-c", "cable-usb-a-to-c"],
    kitTip: "Pair with our 65W 5-Core Type-C to C Cable for a travel-ready flagship rapid charging setup.",
  },
  "cable-lightning": {
    slug: "cable-lightning",
    category: "cable",
    wattageLabel: "27W PD",
    amperageLabel: "5-Core",
    protocol: "USB-C to Lightning PD",
    inTheBox: "1m 5-Core Type-C to Lightning Cable",
    specs: "1m length, 27W PD fast charge rating, 5-Core reinforced wiring, aluminum alloy connectors.",
    bestFor: "iPhone 14 / 13 / 12 / 11 / X / SE, Lightning AirPods, and Lightning iPads.",
    pairSlugs: ["charger-25w-pd", "charger-25w-pd-3a"],
    kitTip: "Pair with our 25W PD Wall Charger to hit 0–50% in ~30 minutes on Lightning iPhones.",
  },
  "cable-type-c-to-c": {
    slug: "cable-type-c-to-c",
    category: "cable",
    wattageLabel: "65W PD",
    amperageLabel: "5-Core Pure Copper",
    protocol: "USB-C to USB-C PD",
    inTheBox: "1m 65W 5-Core C-to-C Cable + silicone tie",
    specs: "1m length, 65W Power Delivery rated, 5-Core pure copper data & power cores, silicone tie included.",
    bestFor: "iPhone 15 & 16, Samsung Galaxy, Pixel, Nothing Phone, USB-C iPads, and powerbanks.",
    pairSlugs: ["charger-25w-pd", "charger-65w", "charger-80w"],
    kitTip: "Pair with our 25W PD or 65W Wall Charger for cool, full-speed USB-C Power Delivery.",
  },
  "cable-usb-a-to-c": {
    slug: "cable-usb-a-to-c",
    category: "cable",
    wattageLabel: "65W",
    amperageLabel: "High-Current",
    protocol: "USB-A to Type-C Fast Charge",
    inTheBox: "1m 65W USB-A to Type-C Cable",
    specs: "1m length, supports up to 65W high-current fast charging from USB-A adapters and car chargers.",
    bestFor: "USB-A wall bricks, in-car charging ports, and PC data sync.",
    pairSlugs: ["charger-65w", "charger-80w"],
    kitTip: "Pair with our 65W Adaptive 5.4A Wall Charger for high-current Android top-ups.",
  },
  "cable-4-in-1": {
    slug: "cable-4-in-1",
    category: "cable",
    wattageLabel: "Multi-Mode Fast",
    amperageLabel: "5-Core Braided",
    protocol: "C-C / C-Lightning / A-C / A-Lightning",
    inTheBox: "1m 4-in-1 Braided Cable with modular swivel tips",
    specs: "1m high-density braided sleeve with modular swivel tips: C-to-C, C-to-Lightning, A-to-C, A-to-Lightning.",
    bestFor: "Travel, daily office carry, and anyone juggling both iPhone and Android devices.",
    pairSlugs: ["charger-65w", "charger-25w-pd"],
    kitTip: "Bundle with our 65W Wall Charger for an all-in-one desk or travel power kit.",
  },
};

const PHONE_PROFILES: PhoneProfile[] = [
  {
    id: "iphone-usb-c",
    brandLabel: "iPhone 15 / 16",
    matchKeywords: ["iphone 16", "iphone 15", "16 pro", "15 pro", "16 plus", "15 plus", "iphone"],
    displayTitle: "iPhone 15 & 16 Series (USB-C)",
    wattageRecommended: "Supports up to 27W USB-PD (optimal 20W–25W curve)",
    estimatedChargeTime: "0 to 50% in ~25 minutes with our 25W PD Wall Charger",
    chargerSlug: "charger-25w-pd",
    cableSlug: "cable-type-c-to-c",
    why: "Delivers Apple's optimal 20W–25W USB-PD charging curve with low heat and long-term battery protection.",
  },
  {
    id: "iphone-lightning",
    brandLabel: "iPhone 11–14 (Lightning)",
    matchKeywords: ["iphone 14", "iphone 13", "iphone 12", "iphone 11", "iphone x", "iphone se", "lightning"],
    displayTitle: "iPhone 14 / 13 / 12 / 11 / SE (Lightning)",
    wattageRecommended: "Supports up to 27W USB-PD via Lightning",
    estimatedChargeTime: "0 to 50% in ~30 minutes with our 25W PD 3A Charger",
    chargerSlug: "charger-25w-pd-3a",
    cableSlug: "cable-lightning",
    why: "Matches Apple's fast-charge USB-C PD handshake with a reinforced 5-Core Lightning cable.",
  },
  {
    id: "samsung",
    brandLabel: "Samsung",
    matchKeywords: ["samsung", "galaxy", "s25", "s24", "s23", "s22", "s21", "z fold", "z flip", "a55", "a54", "m34"],
    displayTitle: "Samsung Galaxy S / Z / A / M Series",
    wattageRecommended: "Supports 25W Super Fast Charging (USB-PD / PPS)",
    estimatedChargeTime: "0 to 50% in ~27 minutes with our 25W PD Wall Charger",
    chargerSlug: "charger-25w-pd",
    cableSlug: "cable-type-c-to-c",
    why: "Triggers Samsung Super Fast Charging cleanly while keeping thermals in check.",
  },
  {
    id: "oneplus-realme",
    brandLabel: "OnePlus / Realme",
    matchKeywords: ["oneplus", "realme", "oppo", "vivo", "iqoo", "nord", "gt", "supervooc", "vooc", "dash"],
    displayTitle: "OnePlus / Realme / Oppo / Vivo / iQOO",
    wattageRecommended: "Supports 65W–80W High-Current Rapid Charging",
    estimatedChargeTime: "0 to 50% in ~16–20 minutes with our 80W Adaptive Charger",
    chargerSlug: "charger-80w",
    cableSlug: "cable-type-c-to-c",
    why: "High-amperage adaptive power delivery engineered for flagship rapid battery replenishment.",
  },
  {
    id: "xiaomi-poco",
    brandLabel: "Xiaomi / Poco",
    matchKeywords: ["xiaomi", "poco", "redmi", "mi ", "note 13", "note 14", "hypercharge"],
    displayTitle: "Xiaomi / Redmi / Poco Series",
    wattageRecommended: "Supports up to 65W High-Current Fast Charging (5.4A)",
    estimatedChargeTime: "0 to 50% in ~19 minutes with our 65W 5.4A Wall Charger",
    chargerSlug: "charger-65w",
    cableSlug: "cable-usb-a-to-c",
    why: "Sustains up to 5.4A high-current throughput with low-heat architecture for high-drain Android phones.",
  },
  {
    id: "pixel-nothing",
    brandLabel: "Pixel / Nothing",
    matchKeywords: ["pixel", "nothing", "motorola", "moto", "cmf", "ipad"],
    displayTitle: "Google Pixel / Nothing Phone / USB-C Tablets",
    wattageRecommended: "Supports up to 25W–30W USB-PD",
    estimatedChargeTime: "0 to 50% in ~28 minutes with our 25W PD 3A Charger",
    chargerSlug: "charger-25w-pd-3a",
    cableSlug: "cable-type-c-to-c",
    why: "Clean USB-PD compliance that protects battery health without thermal throttling.",
  },
];

const QUICK_BRAND_CHIPS = [
  "iPhone",
  "Samsung",
  "OnePlus / Realme",
  "Xiaomi / Poco",
  "Pixel",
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

async function fetchActiveCoupons(): Promise<ActiveCoupon[]> {
  try {
    const { data, error } = await supabase
      .from("coupons")
      .select(
        "code, discount_kind, discount_value, minimum_order_inr, is_active, starts_at, expires_at, max_uses, uses_count",
      )
      .eq("is_active", true);

    if (error || !data) return [];
    const now = Date.now();
    return (data as ActiveCoupon[]).filter(
      (c) =>
        (!c.starts_at || new Date(c.starts_at).getTime() <= now) &&
        (!c.expires_at || new Date(c.expires_at).getTime() >= now) &&
        (c.max_uses === null || c.uses_count < c.max_uses),
    );
  } catch {
    return [];
  }
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function matchPhoneProfile(text: string): PhoneProfile | null {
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

function resolvePincodeZone(text: string): { pincode: string | null; info: PincodeZoneInfo } | null {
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

function InChatOrderTrackerCard({
  prefillOrderNumber,
  defaultEmail,
}: {
  prefillOrderNumber: string;
  defaultEmail: string;
}) {
  const [orderNumber, setOrderNumber] = useState(prefillOrderNumber);
  const [email, setEmail] = useState(defaultEmail);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LookupTrackingResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleTrack(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleanedOrder = orderNumber.trim();
    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedOrder || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setErrorMsg("Enter both your Order ID (e.g. AMB-1001) and checkout email.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await lookupOrderByTrackingFn({
        data: { orderNumber: cleanedOrder, email: cleanedEmail },
      });
      if (!data) {
        setResult(null);
        setErrorMsg("No matching order found. Check your Order ID and checkout email.");
      } else {
        setResult(data);
      }
    } catch {
      setErrorMsg("Unable to look up that order right now. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  const steps = [
    { key: "placed", label: "Confirmed" },
    { key: "processing", label: "Packed" },
    { key: "shipped", label: "Shipped" },
    { key: "delivered", label: "Delivered" },
  ];

  const activeStepIndex = result
    ? result.status === "delivered"
      ? 3
      : result.status === "shipped"
        ? 2
        : result.status === "processing"
          ? 1
          : result.status === "placed"
            ? 0
            : -1
    : -1;

  const estimatedDeliveryDate = result
    ? new Date(new Date(result.placed_at).getTime() + 4 * 24 * 60 * 60 * 1000).toLocaleDateString(
        "en-IN",
        { day: "numeric", month: "short" },
      )
    : "";

  return (
    <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50/90 p-3 text-xs text-slate-800">
      <div className="mb-2 flex items-center gap-1.5 font-semibold text-[#080D19]">
        <Package className="h-3.5 w-3.5 text-[#245FFF]" />
        <span>Live Order Lookup</span>
      </div>

      <form onSubmit={(e) => void handleTrack(e)} className="space-y-2">
        <input
          type="text"
          value={orderNumber}
          onChange={(e) => setOrderNumber(e.target.value)}
          placeholder="Order ID (e.g. AMB-1001)"
          aria-label="Order Number"
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base text-[#080D19] outline-none focus:border-[#245FFF] sm:text-xs"
        />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Checkout email address"
          aria-label="Checkout email"
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base text-[#080D19] outline-none focus:border-[#245FFF] sm:text-xs"
        />
        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#080D19] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#101A2D] disabled:opacity-60"
        >
          {loading ? "Checking status..." : "Check Order Status"}
        </button>
      </form>

      {errorMsg && (
        <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-700">
          {errorMsg}
        </p>
      )}

      {result && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-bold text-[#080D19]">{result.order_number}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                result.status === "cancelled"
                  ? "bg-red-50 text-red-700"
                  : result.status === "delivered"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-blue-50 text-[#245FFF]"
              }`}
            >
              {result.status}
            </span>
          </div>

          {result.status === "cancelled" ? (
            <div className="flex items-center gap-2 rounded-lg bg-red-50/80 p-2 text-[11px] text-red-700">
              <XCircle className="h-4 w-4 shrink-0" />
              <span>
                This order is cancelled (Payment: {result.payment_status}). Need help? Visit{" "}
                <Link to="/contact" className="font-semibold underline">
                  Support
                </Link>
                .
              </span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-1 pt-1">
                {steps.map((step, idx) => {
                  const done = idx <= activeStepIndex;
                  const current = idx === activeStepIndex;
                  return (
                    <div key={step.key} className="flex flex-col items-center gap-1 text-center">
                      <div
                        className={`flex h-6 w-6 items-center justify-center rounded-full border transition-all ${
                          done
                            ? "border-[#245FFF] bg-[#245FFF] text-white"
                            : "border-slate-200 bg-slate-100 text-slate-400"
                        } ${current ? "ring-2 ring-[#245FFF]/30" : ""}`}
                      >
                        {idx === 3 ? (
                          <PackageCheck className="h-3.5 w-3.5" />
                        ) : idx === 2 ? (
                          <Truck className="h-3.5 w-3.5" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <span
                        className={`text-[10px] leading-tight ${
                          done ? "font-semibold text-[#080D19]" : "text-slate-400"
                        }`}
                      >
                        {step.label}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="rounded-lg bg-emerald-50/80 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
                {result.status === "delivered"
                  ? "Delivered — thank you for powering up with AMBLAZE!"
                  : `Estimated Delivery: ${estimatedDeliveryDate}`}
              </p>
            </>
          )}

          <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-600">
            {result.order_items.map((item) => (
              <div key={item.id} className="flex justify-between gap-2 py-0.5">
                <span className="truncate">
                  {item.product_name} × {item.quantity}
                </span>
                <span className="shrink-0 font-semibold text-[#080D19]">
                  {formatPrice(item.unit_price_inr * item.quantity)}
                </span>
              </div>
            ))}
            <div className="mt-1 flex justify-between border-t border-slate-100 pt-1 font-bold text-[#080D19]">
              <span>Total</span>
              <span>{formatPrice(result.total_inr ?? result.subtotal_inr)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function BlazeAI() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const { user } = useAuth();
  const { add, setCartOpen } = useCart();

  const productsQuery = useQuery(productsQueryOptions);
  const bannersQuery = useQuery(promotionalBannersQueryOptions);
  const couponsQuery = useQuery({
    queryKey: ["blaze-ai", "active-coupons"],
    queryFn: fetchActiveCoupons,
    staleTime: 30_000,
  });

  const products = productsQuery.data ?? [];
  const banners = bannersQuery.data ?? [];
  const coupons = couponsQuery.data ?? [];

  const productBySlug = useMemo(() => {
    const map: Record<string, CatalogProduct> = {};
    for (const p of products) {
      map[p.slug] = p;
    }
    return map;
  }, [products]);

  const featuredProducts = useMemo(() => products.filter((p) => p.is_featured), [products]);

  const bestCouponCode = useMemo(() => {
    const first = coupons[0];
    if (first?.code) return first.code;
    for (const b of banners) {
      const match = `${b.headline} ${b.subtext ?? ""}`.match(/\bcode[:\s]+([A-Z0-9]{4,16})\b/i);
      if (match && match[1]) return match[1].toUpperCase();
    }
    return "AMBLAZE10";
  }, [banners, coupons]);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: "welcome",
      role: "assistant",
      text: "Hey, I'm Blaze AI ⚡ — your AMBLAZE charging specialist. Tap your phone brand for an exact wattage + cable match, compare 25W vs 65W vs 80W, check pincode delivery, or track an order right here.",
      card: { kind: "brand-chips" },
      chips: ["Compare chargers", "Track my order", "Delivery to 560001", "Active offers"],
      timestamp: nowTimeLabel(),
    },
  ]);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open]);

  function handleAddSingle(product: CatalogProduct | null | undefined) {
    if (!product) {
      toast.error("Product is currently unavailable.");
      return;
    }
    const status = getBlazeStockStatus(product.stock_qty);
    if (!status.available) {
      toast.error(`${product.name} is currently out of stock.`);
      return;
    }
    add(product);
    toast.success(`Added ${product.name} to your bag.`);
    setCartOpen(true);
  }

  function handleAddKit(chargerSlug: string, cableSlug: string) {
    const charger = productBySlug[chargerSlug];
    const cable = productBySlug[cableSlug];
    let addedCount = 0;

    if (charger && getBlazeStockStatus(charger.stock_qty).available) {
      add(charger);
      addedCount += 1;
    }
    if (cable && getBlazeStockStatus(cable.stock_qty).available) {
      add(cable);
      addedCount += 1;
    }

    if (addedCount === 2) {
      toast.success("Complete charging kit added to your bag!");
      setCartOpen(true);
    } else if (addedCount === 1) {
      toast.success("Available item from the kit added to your bag.");
      setCartOpen(true);
    } else {
      toast.error("Items in this kit are currently out of stock.");
    }
  }

  function generateReply(rawQuery: string): ChatMessage {
    const q = rawQuery.trim();
    const lower = q.toLowerCase();
    const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const timestamp = nowTimeLabel();

    // 1. In-Chat Order Tracking
    const orderMatch = q.match(/\b(AMB-[A-Z0-9-]+)\b/i);
    if (
      orderMatch ||
      /\b(track|where is my|package|order status|shipment|my order)\b/i.test(lower)
    ) {
      return {
        id,
        role: "assistant",
        text: orderMatch?.[1]
          ? `Got it — enter your checkout email below to pull live tracking for ${orderMatch[1].toUpperCase()}.`
          : "Let's pull up your live order status. Enter your AMBLAZE Order ID and the email used at checkout:",
        card: {
          kind: "order-tracker",
          prefillOrderNumber: orderMatch?.[1]?.toUpperCase() ?? "",
        },
        chips: ["Shipping policy", "7-day replacement", "Shop chargers"],
        timestamp,
      };
    }

    // 2. Interactive Spec Comparison (25W vs 65W vs 80W)
    if (
      /\b(compare|difference|vs|versus|25w.*65w|65w.*80w|25w.*80w|which charger is better)\b/i.test(
        lower,
      )
    ) {
      return {
        id,
        role: "assistant",
        text: "Here's a side-by-side breakdown of our 25W PD, 65W (5.4A), and 80W (3A) wall chargers. Every AMBLAZE wall charger ships with a bundled detachable cable in the box:",
        card: {
          kind: "spec-comparison",
          slugs: ["charger-25w-pd", "charger-65w", "charger-80w"],
        },
        chips: ["iPhone", "Samsung", "OnePlus / Realme", "Build a 65W Kit"],
        timestamp,
      };
    }

    // 3. Phone Compatibility & Charging Speed Estimator
    const phoneMatch = matchPhoneProfile(q);
    if (phoneMatch) {
      const charger = productBySlug[phoneMatch.chargerSlug] ?? null;
      const cable = productBySlug[phoneMatch.cableSlug] ?? null;
      return {
        id,
        role: "assistant",
        text: `Matched hardware for ${phoneMatch.displayTitle}:`,
        card: {
          kind: "phone-match",
          profile: phoneMatch,
          charger,
          cable,
        },
        chips: ["Compare chargers", "Delivery to 560001", "Active offers"],
        timestamp,
      };
    }

    if (/\b(will this charge|compatible|compatibility|my phone|which charger for)\b/i.test(lower)) {
      return {
        id,
        role: "assistant",
        text: "Tap your phone brand below or type your exact model (like “iPhone 16 Pro” or “Samsung S24 Ultra”) for an instant wattage, charge-time, and cable match:",
        card: { kind: "brand-chips" },
        timestamp,
      };
    }

    // 4. In-Chat Pincode Delivery Estimator
    const pincodeMatch = resolvePincodeZone(q);
    if (pincodeMatch) {
      return {
        id,
        role: "assistant",
        text: pincodeMatch.pincode
          ? `Delivery to ${pincodeMatch.info.city} (${pincodeMatch.pincode}): Estimated ${pincodeMatch.info.days} via ${pincodeMatch.info.courier}. Free shipping on orders over ₹499.`
          : `Delivery to ${pincodeMatch.info.city}: Estimated ${pincodeMatch.info.days} via ${pincodeMatch.info.courier}. Drop your 6-digit pincode for an exact zone estimate.`,
        card: {
          kind: "pincode-estimate",
          pincode: pincodeMatch.pincode,
          city: pincodeMatch.info.city,
          days: pincodeMatch.info.days,
          courier: pincodeMatch.info.courier,
        },
        chips: ["Track my order", "Return policy", "Shop chargers"],
        timestamp,
      };
    }

    // 5. Offers, Discounts, Coupons & Active Admin Banners
    if (/\b(offer|offers|discount|coupon|coupons|deal|deals|promo|code|sale)\b/i.test(lower)) {
      return {
        id,
        role: "assistant",
        text: "Here are the live AMBLAZE store promotions and active codes right now:",
        card: {
          kind: "offers",
          banners: banners.filter((b) => b.is_active),
          coupons,
        },
        chips: ["Build a 65W Kit", "Trending picks", "Compare chargers"],
        timestamp,
      };
    }

    // 6. Featured / Trending Products (Live Admin Sync)
    if (/\b(trending|featured|top pick|best seller|bestseller|popular|recommend)\b/i.test(lower)) {
      const slugs =
        featuredProducts.length > 0
          ? featuredProducts.slice(0, 3).map((p) => p.slug)
          : ["charger-65w", "charger-25w-pd", "cable-4-in-1"];
      return {
        id,
        role: "assistant",
        text: "Here's what's currently spotlighted as Trending / Featured by AMBLAZE:",
        card: {
          kind: "product-cards",
          slugs,
          badgeLabel: "Trending / Featured by AMBLAZE",
        },
        chips: ["Compare chargers", "Active offers", "iPhone"],
        timestamp,
      };
    }

    // 7. Smart Kit Builder & Specific Product Queries
    if (/\b(kit|bundle|combo|travel|multi-device|multi device|4-in-1|4 in 1)\b/i.test(lower)) {
      return {
        id,
        role: "assistant",
        text: "Smart Power Kit ready — one 65W high-current brick paired with our 1m 4-in-1 Braided 5-Core Cable covers iPhone, Android, earbuds, and powerbanks.",
        card: {
          kind: "kit-builder",
          headline: "65W + 4-in-1 Multi-Device Power Kit",
          tip: `Tip: Bundle with our 1m 4-in-1 Braided Cable for multi-device charging and apply code ${bestCouponCode} at checkout.`,
          couponCode: bestCouponCode,
          chargerSlug: "charger-65w",
          cableSlug: "cable-4-in-1",
        },
        chips: ["Compare chargers", "Active offers", "Delivery to 560001"],
        timestamp,
      };
    }

    if (/\b(80w|80 w)\b/i.test(lower)) {
      const k = PRODUCT_KNOWLEDGE["charger-80w"];
      return {
        id,
        role: "assistant",
        text: `The 80W Adaptive Fast Charging 3A Wall Charger is our flagship rapid brick (${k?.specs ?? ""}). Best for ${k?.bestFor ?? ""}`,
        card: {
          kind: "kit-builder",
          headline: "Flagship 80W Rapid Kit",
          tip: k?.kitTip ?? "Pair with our 65W 5-Core Type-C to C Cable.",
          couponCode: bestCouponCode,
          chargerSlug: "charger-80w",
          cableSlug: "cable-type-c-to-c",
        },
        chips: ["Compare chargers", "OnePlus / Realme", "Track my order"],
        timestamp,
      };
    }

    if (/\b(65w|65 w|5\.4a)\b/i.test(lower)) {
      const k = PRODUCT_KNOWLEDGE["charger-65w"];
      return {
        id,
        role: "assistant",
        text: `The 65W Adaptive Fast Charging 5.4A Wall Charger pushes 5.4A sustained current with low-heat architecture and includes a bundled high-amperage cable. ${k?.bestFor ?? ""}`,
        card: {
          kind: "kit-builder",
          headline: "65W + 4-in-1 Multi-Device Power Kit",
          tip: `Tip: Bundle with our 1m 4-in-1 Braided Cable for multi-device charging and save with code ${bestCouponCode}.`,
          couponCode: bestCouponCode,
          chargerSlug: "charger-65w",
          cableSlug: "cable-4-in-1",
        },
        chips: ["Compare chargers", "Xiaomi / Poco", "Active offers"],
        timestamp,
      };
    }

    if (/\b(25w|25 w|pd charger)\b/i.test(lower)) {
      return {
        id,
        role: "assistant",
        text: "Our 25W PD and 25W PD 3A wall chargers are engineered for iPhone 11–16, Samsung Galaxy S/A/M series, Pixel, and Nothing Phone — both include a detachable fast-charge cable in the box.",
        card: {
          kind: "kit-builder",
          headline: "25W PD + 65W C-to-C Fast Kit",
          tip: `Bundle with our 65W 5-Core Type-C to C Cable for cool, full-speed USB-PD charging. Try code ${bestCouponCode} at checkout.`,
          couponCode: bestCouponCode,
          chargerSlug: "charger-25w-pd",
          cableSlug: "cable-type-c-to-c",
        },
        chips: ["iPhone", "Samsung", "Compare chargers"],
        timestamp,
      };
    }

    if (/\b(cable|cables|lightning|type-c|type c|usb-c|usb c|braided)\b/i.test(lower)) {
      return {
        id,
        role: "assistant",
        text: "All 4 AMBLAZE 1m charging & data cables use reinforced 5-Core wiring for fast power delivery and reliable data sync:",
        card: {
          kind: "product-cards",
          slugs: ["cable-type-c-to-c", "cable-4-in-1", "cable-lightning", "cable-usb-a-to-c"],
        },
        chips: ["iPhone", "Compare chargers", "Active offers"],
        timestamp,
      };
    }

    if (/\b(charger|chargers|adapter|brick)\b/i.test(lower)) {
      return {
        id,
        role: "assistant",
        text: "Every AMBLAZE wall charger includes a bundled detachable cable in the retail box. Here's our full lineup:",
        card: {
          kind: "product-cards",
          slugs: [
            "charger-25w-pd",
            "charger-25w-pd-3a",
            "charger-65w",
            "charger-80w",
            "charger-adaptive",
          ],
        },
        chips: ["Compare chargers", "Build a 65W Kit", "iPhone"],
        timestamp,
      };
    }

    // 8. Store Policies (Returns, Warranty, Payments)
    if (/\b(return|replace|replacement|warranty|refund|defect|damaged)\b/i.test(lower)) {
      return {
        id,
        role: "assistant",
        text: "AMBLAZE offers a 7-day hassle-free replacement for any transit damage or manufacturing defects. Keep your order ID handy and reach out via our Contact page if anything arrives less than spotless.",
        chips: ["Track my order", "Payment methods", "Shop chargers"],
        timestamp,
      };
    }

    if (/\b(pay|payment|upi|razorpay|card|cod|netbanking|safe|secure)\b/i.test(lower)) {
      return {
        id,
        role: "assistant",
        text: "All checkouts run through Razorpay with encrypted support for UPI (GPay, PhonePe, Paytm), Credit/Debit Cards, and NetBanking. Payment is verified server-to-server before dispatch.",
        chips: ["Active offers", "Delivery to 560001", "Track my order"],
        timestamp,
      };
    }

    return {
      id,
      role: "assistant",
      text: "I can match the exact charger & cable for your phone, compare 25W vs 65W vs 80W, estimate pincode delivery speed, build a bundle kit, or track your order. Pick a quick option below or type your phone model:",
      card: { kind: "brand-chips" },
      chips: ["Compare chargers", "Track my order", "Active offers", "Trending picks"],
      timestamp,
    };
  }

  function sendUserMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: "user",
      text: trimmed,
      timestamp: nowTimeLabel(),
    };
    const reply = generateReply(trimmed);
    setMessages((prev) => [...prev, userMsg, reply]);
    setInput("");
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    sendUserMessage(input);
  }

  function renderStockPill(stockQty: number | null) {
    const st = getBlazeStockStatus(stockQty);
    const cls =
      st.tone === "out"
        ? "bg-red-50 text-red-700 border-red-200"
        : st.tone === "low"
          ? "bg-amber-50 text-amber-800 border-amber-200"
          : "bg-emerald-50 text-emerald-800 border-emerald-200";
    return (
      <span
        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cls}`}
      >
        {st.shortLabel}
      </span>
    );
  }

  function renderCard(card: ChatCardPayload) {
    switch (card.kind) {
      case "brand-chips":
        return (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {QUICK_BRAND_CHIPS.map((brand) => (
              <button
                key={brand}
                type="button"
                onClick={() => sendUserMessage(brand)}
                className="rounded-full border border-[#245FFF]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#080D19] shadow-xs transition hover:border-[#245FFF] hover:bg-[#245FFF] hover:text-white"
              >
                {brand}
              </button>
            ))}
          </div>
        );

      case "phone-match": {
        const { profile, charger, cable } = card;
        const chargerStock = getBlazeStockStatus(charger?.stock_qty ?? null);
        const cableStock = getBlazeStockStatus(cable?.stock_qty ?? null);
        return (
          <div className="mt-2.5 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/90 p-3 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-start gap-2">
                <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF6538]" />
                <div>
                  <span className="font-semibold text-[#080D19]">Recommended Wattage: </span>
                  <span className="text-slate-700">{profile.wattageRecommended}</span>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#245FFF]" />
                <div>
                  <span className="font-semibold text-[#080D19]">Estimated Speed: </span>
                  <span className="text-slate-700">{profile.estimatedChargeTime}</span>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="text-slate-600">{profile.why}</span>
              </div>
            </div>

            {charger && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2">
                <div className="min-w-0">
                  <Link
                    to="/product/$slug"
                    params={{ slug: charger.slug }}
                    onClick={() => setOpen(false)}
                    className="block truncate font-semibold text-[#080D19] hover:text-[#245FFF]"
                  >
                    {charger.name}
                  </Link>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-[#080D19]">{formatPrice(charger.price_inr)}</span>
                    {renderStockPill(charger.stock_qty)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!chargerStock.available}
                  onClick={() => handleAddSingle(charger)}
                  className="shrink-0 rounded-full bg-[#FF6538] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#FF8A54] disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {chargerStock.available ? "Add to Bag" : "Sold Out"}
                </button>
              </div>
            )}

            {cable && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2">
                <div className="min-w-0">
                  <Link
                    to="/product/$slug"
                    params={{ slug: cable.slug }}
                    onClick={() => setOpen(false)}
                    className="block truncate font-semibold text-[#080D19] hover:text-[#245FFF]"
                  >
                    Pair with: {cable.name}
                  </Link>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-[#080D19]">{formatPrice(cable.price_inr)}</span>
                    {renderStockPill(cable.stock_qty)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!cableStock.available}
                  onClick={() => handleAddSingle(cable)}
                  className="shrink-0 rounded-full border border-[#080D19] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#080D19] transition hover:bg-[#080D19] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  + Cable
                </button>
              </div>
            )}

            {charger && cable && chargerStock.available && cableStock.available && (
              <button
                type="button"
                onClick={() => handleAddKit(charger.slug, cable.slug)}
                className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#080D19] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#101A2D]"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                Add Both to Bag ({formatPrice(charger.price_inr + cable.price_inr)})
              </button>
            )}
          </div>
        );
      }

      case "order-tracker":
        return (
          <InChatOrderTrackerCard
            prefillOrderNumber={card.prefillOrderNumber}
            defaultEmail={user?.email ?? ""}
          />
        );

      case "pincode-estimate":
        return (
          <div className="mt-2.5 rounded-xl border border-blue-200/80 bg-blue-50/70 p-3 text-xs text-[#080D19]">
            <div className="flex items-center gap-1.5 font-bold text-[#245FFF]">
              <MapPin className="h-3.5 w-3.5" />
              <span>
                {card.city}
                {card.pincode ? ` (${card.pincode})` : ""}
              </span>
            </div>
            <p className="mt-1 text-slate-700">
              <strong>Estimated Arrival:</strong> {card.days} via {card.courier}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              Free shipping on orders over ₹499 · Safe transit packaging.
            </p>
          </div>
        );

      case "spec-comparison":
        return (
          <div className="mt-2.5 -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {card.slugs.map((slug) => {
              const knowledge = PRODUCT_KNOWLEDGE[slug];
              const product = productBySlug[slug];
              const st = getBlazeStockStatus(product?.stock_qty ?? null);
              if (!knowledge) return null;
              return (
                <div
                  key={slug}
                  className="flex w-[168px] shrink-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-2.5 text-[11px] shadow-2xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="rounded-md bg-[#080D19] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {knowledge.wattageLabel}
                      </span>
                      {product && (
                        <span className="font-bold text-[#080D19]">
                          {formatPrice(product.price_inr)}
                        </span>
                      )}
                    </div>
                    <p className="font-bold leading-snug text-[#080D19]">
                      {product?.name ?? `${knowledge.wattageLabel} Wall Charger`}
                    </p>
                    <dl className="space-y-1 border-t border-slate-100 pt-1.5 text-[10px] text-slate-600">
                      <div>
                        <dt className="font-semibold text-slate-800">Output</dt>
                        <dd>
                          {knowledge.wattageLabel} ({knowledge.amperageLabel})
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-slate-800">Protocol</dt>
                        <dd>{knowledge.protocol}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-slate-800">In the Box</dt>
                        <dd>{knowledge.inTheBox}</dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2">
                    {renderStockPill(product?.stock_qty ?? null)}
                    <div className="flex gap-1">
                      <Link
                        to="/product/$slug"
                        params={{ slug }}
                        onClick={() => setOpen(false)}
                        className="flex flex-1 items-center justify-center gap-0.5 rounded-lg border border-slate-200 py-1.5 text-[10px] font-semibold text-[#080D19] hover:bg-slate-50"
                      >
                        View <ExternalLink className="h-2.5 w-2.5" />
                      </Link>
                      {product && (
                        <button
                          type="button"
                          disabled={!st.available}
                          onClick={() => handleAddSingle(product)}
                          className="flex-1 rounded-lg bg-[#FF6538] py-1.5 text-[10px] font-semibold text-white hover:bg-[#FF8A54] disabled:bg-slate-300"
                        >
                          {st.available ? "Add" : "Out"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        );

      case "kit-builder": {
        const charger = productBySlug[card.chargerSlug];
        const cable = productBySlug[card.cableSlug];
        const bothReady =
          Boolean(charger && getBlazeStockStatus(charger.stock_qty).available) &&
          Boolean(cable && getBlazeStockStatus(cable.stock_qty).available);

        return (
          <div className="mt-2.5 space-y-2 rounded-xl border border-orange-200/80 bg-gradient-to-br from-orange-50/70 to-white p-3 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[#080D19]">
              <Layers className="h-3.5 w-3.5 text-[#FF6538]" />
              <span>{card.headline}</span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-700">{card.tip}</p>

            <div className="space-y-1.5">
              {[charger, cable].map((item, idx) =>
                item ? (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5"
                  >
                    <span className="truncate font-medium text-[#080D19]">
                      {idx === 0 ? "1. " : "2. "}
                      {item.name}
                    </span>
                    <span className="shrink-0 font-bold text-[#080D19]">
                      {formatPrice(item.price_inr)}
                    </span>
                  </div>
                ) : null,
              )}
            </div>

            {card.couponCode && (
              <div className="flex items-center gap-1.5 rounded-lg bg-[#080D19]/5 px-2.5 py-1 text-[11px] font-semibold text-[#080D19]">
                <Tag className="h-3 w-3 text-[#245FFF]" />
                <span>Promo code: {card.couponCode}</span>
              </div>
            )}

            <button
              type="button"
              disabled={!bothReady}
              onClick={() => handleAddKit(card.chargerSlug, card.cableSlug)}
              className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#FF6538] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#FF8A54] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              {bothReady && charger && cable
                ? `Add Kit to Bag (${formatPrice(charger.price_inr + cable.price_inr)})`
                : "Kit Partially Out of Stock"}
            </button>
          </div>
        );
      }

      case "product-cards":
        return (
          <div className="mt-2.5 space-y-2">
            {card.slugs.map((slug) => {
              const p = productBySlug[slug];
              if (!p) return null;
              const img = productImage(p);
              const st = getBlazeStockStatus(p.stock_qty);
              return (
                <div
                  key={p.id}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2 text-xs"
                >
                  {img && (
                    <img
                      src={img}
                      alt={p.name}
                      className="h-12 w-12 shrink-0 rounded-lg border border-slate-100 bg-slate-50 object-contain p-1"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    {card.badgeLabel && p.is_featured && (
                      <span className="mb-0.5 inline-block rounded bg-[#245FFF]/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#245FFF]">
                        {card.badgeLabel}
                      </span>
                    )}
                    <Link
                      to="/product/$slug"
                      params={{ slug: p.slug }}
                      onClick={() => setOpen(false)}
                      className="block truncate font-semibold text-[#080D19] hover:text-[#245FFF]"
                    >
                      {p.name}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[#080D19]">{formatPrice(p.price_inr)}</span>
                      {renderStockPill(p.stock_qty)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!st.available}
                    onClick={() => handleAddSingle(p)}
                    className="shrink-0 rounded-full bg-[#080D19] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#101A2D] disabled:bg-slate-300"
                  >
                    {st.available ? "Add" : "Out"}
                  </button>
                </div>
              );
            })}
          </div>
        );

      case "offers":
        return (
          <div className="mt-2.5 space-y-2 text-xs">
            {card.coupons.map((c) => (
              <div
                key={c.code}
                className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2"
              >
                <div>
                  <span className="font-bold text-[#080D19]">{c.code}</span>
                  <p className="text-[11px] text-emerald-900">
                    {c.discount_kind === "percentage"
                      ? `${c.discount_value}% off`
                      : `${formatPrice(c.discount_value)} off`}
                    {c.minimum_order_inr > 0
                      ? ` on orders over ${formatPrice(c.minimum_order_inr)}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(c.code);
                    toast.success(`Copied code ${c.code}`);
                  }}
                  className="rounded-full bg-[#080D19] px-2.5 py-1 text-[10px] font-semibold text-white"
                >
                  Copy
                </button>
              </div>
            ))}
            {card.banners.slice(0, 3).map((b) => (
              <div key={b.id} className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                {b.badge_text && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#FF6538]">
                    {b.badge_text}
                  </span>
                )}
                <p className="font-semibold text-[#080D19]">{b.headline}</p>
                {b.subtext && <p className="text-[11px] text-slate-600">{b.subtext}</p>}
                {isSafeInternalPath(b.cta_link) && (
                  <a
                    href={b.cta_link}
                    onClick={() => setOpen(false)}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#245FFF] hover:underline"
                  >
                    {b.cta_label ?? "Explore"} <ArrowRight className="h-3 w-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        );
    }
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Blaze AI charging concierge"
          className="fixed bottom-4 right-4 z-50 flex h-13 items-center gap-2 rounded-full bg-[#080D19] px-4 text-sm font-semibold text-white shadow-xl ring-2 ring-[#FF6538]/40 transition hover:scale-[1.03] hover:bg-[#101A2D] sm:bottom-6 sm:right-6"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-tr from-[#FF6538] to-[#245FFF]">
            <Zap className="h-4 w-4 text-white" />
          </span>
          <span>Blaze AI</span>
        </button>
      )}

      {open && (
        <section
          aria-label="Blaze AI Charging Concierge"
          className="fixed inset-x-2 bottom-2 top-16 z-50 flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[min(680px,calc(100dvh-3rem))] sm:w-[420px]"
        >
          {/* Header */}
          <header className="flex shrink-0 items-center justify-between bg-[#080D19] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-[#FF6538] to-[#245FFF]">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
              <div>
                <h2 className="text-sm font-bold leading-tight">Blaze AI ⚡</h2>
                <p className="text-[11px] text-slate-300">AMBLAZE Charging Specialist</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Blaze AI"
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-3.5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-2xs ${
                    msg.role === "user"
                      ? "rounded-br-sm bg-[#080D19] text-white"
                      : "rounded-bl-sm border border-slate-200/80 bg-white text-slate-800"
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.text}</p>
                  {msg.card && renderCard(msg.card)}
                </div>

                {msg.role === "assistant" && msg.chips && msg.chips.length > 0 && (
                  <div className="mt-1.5 flex max-w-[95%] flex-wrap gap-1.5">
                    {msg.chips.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => sendUserMessage(chip)}
                        className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-[#080D19] hover:text-[#080D19]"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}

                <span className="mt-0.5 px-1 text-[10px] text-slate-400">{msg.timestamp}</span>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          {/* Disclaimer + Input Bar */}
          <div className="shrink-0 border-t border-slate-200 bg-white px-3 pt-2 pb-3">
            <p className="mb-1.5 text-center text-[10.5px] leading-snug text-slate-400">
              Blaze A.I can make mistakes. Please refer to the product page for further details.
            </p>
            <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask phone model, pincode, or AMB- order ID..."
                aria-label="Ask Blaze AI"
                className="h-11 flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 text-base text-[#080D19] outline-none transition focus:border-[#245FFF] focus:bg-white sm:h-10 sm:text-xs"
              />
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send message"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FF6538] text-white transition hover:bg-[#FF8A54] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 sm:h-10 sm:w-10"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </section>
      )}
    </>
  );
}

export const BlazeAi = BlazeAI;
export const BlazeAiWidget = BlazeAI;
export const BlazeAssistant = BlazeAI;
export default BlazeAI;
