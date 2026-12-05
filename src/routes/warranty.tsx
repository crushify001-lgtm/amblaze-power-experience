import { useEffect, useMemo, useState, type FormEvent, type RefObject } from "react";
import { Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Truck,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PRODUCT_KNOWLEDGE } from "@/lib/blaze-ai-knowledge";
import { formatPrice, productImage, type CatalogProduct } from "@/lib/catalog";
import { useAuth, useCart } from "./app-context";

const DEFAULT_WHATSAPP_NUMBER = "917388493786";

/* ============================================================================
 * 1. Pincode Delivery Estimator (India Post Free API + Offline Zone Fallback)
 * ========================================================================== */

function estimateDaysFromPin(pin: string): string {
  const prefix = pin.slice(0, 2);
  if (["11", "20"].includes(prefix)) return "1–2 business days";
  if (["12", "30", "38", "40", "41", "50", "56", "60", "70"].includes(prefix)) {
    return "2–3 business days";
  }
  if (["78", "79", "18", "19"].includes(prefix)) return "4–6 business days";
  return "3–5 business days";
}

export function PincodeDeliveryWidget() {
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ text: string; tone: "ok" | "error" } | null>(null);

  async function handleCheck(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = pin.trim();
    if (!/^[1-9]\d{5}$/.test(cleaned)) {
      setResult({ text: "Enter a valid 6-digit Indian PIN code.", tone: "error" });
      return;
    }

    setLoading(true);
    const days = estimateDaysFromPin(cleaned);
    try {
      const res = await fetch(`https://api.postalpincode.in/pincode/${cleaned}`);
      const json = (await res.json()) as unknown;
      const first = Array.isArray(json)
        ? (json[0] as { Status?: string; PostOffice?: Array<{ District?: string; State?: string }> })
        : null;
      const office = first?.Status === "Success" ? first.PostOffice?.[0] : null;
      if (office?.District) {
        setResult({
          text: `Delivery in ${days} to ${office.District} (${cleaned}) • Free Shipping`,
          tone: "ok",
        });
      } else {
        setResult({
          text: `Delivery in ${days} to PIN ${cleaned} • Free Shipping`,
          tone: "ok",
        });
      }
    } catch {
      setResult({
        text: `Delivery in ${days} to PIN ${cleaned} • Free Shipping`,
        tone: "ok",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-5 rounded-2xl border border-border bg-[#f5f7fc] p-4">
      <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#080D19]">
        <MapPin className="h-3.5 w-3.5 text-[#245FFF]" />
        <span>Check Delivery Speed</span>
      </div>
      <form onSubmit={(e) => void handleCheck(e)} className="flex gap-2">
        <Input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          placeholder="Enter 6-digit pincode (e.g. 400001)"
          aria-label="Enter 6-digit pincode"
          className="h-10 bg-white text-sm"
        />
        <Button
          type="submit"
          variant="outline"
          disabled={loading}
          className="h-10 shrink-0 rounded-xl border-[#080D19] px-4 text-xs font-semibold text-[#080D19]"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Check"}
        </Button>
      </form>
      {result && (
        <p
          className={`mt-2.5 flex items-center gap-1.5 text-xs font-semibold ${
            result.tone === "ok" ? "text-emerald-700" : "text-red-600"
          }`}
        >
          {result.tone === "ok" && <Truck className="h-3.5 w-3.5 shrink-0" />}
          <span>{result.text}</span>
        </p>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. "Will It Fast-Charge My Phone?" Brand + Model Compatibility Finder
 * ========================================================================== */

interface DeviceCompatibilitySpec {
  model: string;
  port: "usb-c" | "lightning";
  maxWattLabel: string;
  chargeTime: string;
  recommendedCharger: string;
  recommendedCable: string;
}

const PHONE_CATALOG: Record<string, DeviceCompatibilitySpec[]> = {
  Apple: [
    {
      model: "iPhone 16 / 16 Pro / 16 Pro Max",
      port: "usb-c",
      maxWattLabel: "25W–27W USB-PD",
      chargeTime: "0 to 50% in ~25 mins",
      recommendedCharger: "charger-25w-pd",
      recommendedCable: "cable-type-c-to-c",
    },
    {
      model: "iPhone 15 / 15 Plus / 15 Pro",
      port: "usb-c",
      maxWattLabel: "25W–27W USB-PD",
      chargeTime: "0 to 50% in ~25 mins",
      recommendedCharger: "charger-25w-pd",
      recommendedCable: "cable-type-c-to-c",
    },
    {
      model: "iPhone 14 / 13 / 12 / 11 (Lightning)",
      port: "lightning",
      maxWattLabel: "20W–27W USB-PD (Lightning)",
      chargeTime: "0 to 50% in ~30 mins",
      recommendedCharger: "charger-25w-pd-3a",
      recommendedCable: "cable-lightning",
    },
  ],
  Samsung: [
    {
      model: "Galaxy S25 / S24 / S23 Ultra & Plus",
      port: "usb-c",
      maxWattLabel: "25W Super Fast Charging (USB-PD)",
      chargeTime: "0 to 50% in ~27 mins",
      recommendedCharger: "charger-25w-pd",
      recommendedCable: "cable-type-c-to-c",
    },
    {
      model: "Galaxy A55 / A35 / M-Series / Z Flip",
      port: "usb-c",
      maxWattLabel: "25W Super Fast Charging",
      chargeTime: "0 to 50% in ~28 mins",
      recommendedCharger: "charger-25w-pd",
      recommendedCable: "cable-type-c-to-c",
    },
  ],
  OnePlus: [
    {
      model: "OnePlus 12 / 12R / 11 / 10 Pro",
      port: "usb-c",
      maxWattLabel: "65W–80W High-Current Rapid Charge",
      chargeTime: "0 to 50% in ~16–20 mins",
      recommendedCharger: "charger-80w",
      recommendedCable: "cable-type-c-to-c",
    },
    {
      model: "OnePlus Nord 4 / Nord CE 4",
      port: "usb-c",
      maxWattLabel: "65W High-Current Fast Charge",
      chargeTime: "0 to 50% in ~19 mins",
      recommendedCharger: "charger-65w",
      recommendedCable: "cable-type-c-to-c",
    },
  ],
  "Xiaomi / Redmi / Poco": [
    {
      model: "Xiaomi 14 / Redmi Note 13–14 Pro / Poco F6",
      port: "usb-c",
      maxWattLabel: "65W High-Current Fast Charge (5.4A)",
      chargeTime: "0 to 50% in ~19 mins",
      recommendedCharger: "charger-65w",
      recommendedCable: "cable-usb-a-to-c",
    },
  ],
  "Google Pixel / Nothing": [
    {
      model: "Pixel 9 / 8 / 7 / Nothing Phone (2 / 2a)",
      port: "usb-c",
      maxWattLabel: "25W–30W USB-PD",
      chargeTime: "0 to 50% in ~28 mins",
      recommendedCharger: "charger-25w-pd-3a",
      recommendedCable: "cable-type-c-to-c",
    },
  ],
};

export function PhoneCompatibilityWidget({ product }: { product: CatalogProduct }) {
  const brands = Object.keys(PHONE_CATALOG);
  const [brand, setBrand] = useState(brands[0] ?? "Apple");
  const models = PHONE_CATALOG[brand] ?? [];
  const [modelIndex, setModelIndex] = useState(0);

  const selectedModel = models[modelIndex] ?? models[0];
  const isCable = product.slug.startsWith("cable-");

  const compatibility = useMemo(() => {
    if (!selectedModel) return null;
    if (isCable) {
      if (product.slug === "cable-4-in-1") {
        return {
          compatible: true,
          message: `100% Compatible! Modular 4-in-1 tips support ${selectedModel.model} (${selectedModel.maxWattLabel}) with 5-Core temperature-safe wiring.`,
          altSlug: null,
        };
      }
      if (selectedModel.port === "lightning" && product.slug !== "cable-lightning") {
        return {
          compatible: false,
          message: `${selectedModel.model} uses a Lightning port. Switch to our 27W Type-C to Lightning Cable or 4-in-1 Braided Cable.`,
          altSlug: selectedModel.recommendedCable,
        };
      }
      if (selectedModel.port === "usb-c" && product.slug === "cable-lightning") {
        return {
          compatible: false,
          message: `${selectedModel.model} uses a USB-C port. Switch to our 65W 5-Core Type-C to C Cable or 4-in-1 Braided Cable.`,
          altSlug: selectedModel.recommendedCable,
        };
      }
      return {
        compatible: true,
        message: `100% Compatible! Delivers ${selectedModel.maxWattLabel} (${selectedModel.chargeTime}) with 5-Core pure copper protection.`,
        altSlug: null,
      };
    }

    return {
      compatible: true,
      message: `100% Compatible! Safely delivers ${selectedModel.maxWattLabel} (${selectedModel.chargeTime}) with multi-layer thermal protection.`,
      altSlug: null,
    };
  }, [isCable, product.slug, selectedModel]);

  return (
    <div className="mt-5 rounded-2xl border border-border bg-white p-4">
      <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#080D19]">
        <Smartphone className="h-3.5 w-3.5 text-[#FF6538]" />
        <span>Will It Fast-Charge My Phone?</span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <select
          aria-label="Select phone brand"
          value={brand}
          onChange={(e) => {
            setBrand(e.target.value);
            setModelIndex(0);
          }}
          className="h-10 rounded-xl border border-border bg-slate-50 px-3 text-sm text-[#080D19] outline-none focus:border-[#245FFF]"
        >
          {brands.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <select
          aria-label="Select phone model"
          value={modelIndex}
          onChange={(e) => setModelIndex(Number(e.target.value))}
          className="h-10 rounded-xl border border-border bg-slate-50 px-3 text-sm text-[#080D19] outline-none focus:border-[#245FFF]"
        >
          {models.map((m, idx) => (
            <option key={m.model} value={idx}>
              {m.model}
            </option>
          ))}
        </select>
      </div>

      {compatibility && (
        <div
          className={`mt-3 flex items-start gap-2 rounded-xl p-3 text-xs leading-relaxed ${
            compatibility.compatible
              ? "border border-emerald-200 bg-emerald-50/80 text-emerald-900"
              : "border border-amber-200 bg-amber-50/90 text-amber-950"
          }`}
        >
          {compatibility.compatible ? (
            <Zap className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          )}
          <div>
            <p className="font-medium">{compatibility.message}</p>
            {compatibility.altSlug && (
              <Link
                to="/product/$slug"
                params={{ slug: compatibility.altSlug }}
                className="mt-1 inline-block font-bold text-[#245FFF] underline"
              >
                View recommended match →
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 3. "Frequently Bought Together" 1-Click Bundle
 * ========================================================================== */

export function FrequentlyBoughtTogetherWidget({
  product,
  allProducts,
}: {
  product: CatalogProduct;
  allProducts: CatalogProduct[];
}) {
  const { add, setCartOpen } = useCart();

  const companion = useMemo(() => {
    const knowledge = PRODUCT_KNOWLEDGE[product.slug];
    const preferredSlugs = knowledge?.pairSlugs ?? [];
    for (const slug of preferredSlugs) {
      const found = allProducts.find(
        (p) => p.slug === slug && (p.stock_qty === null || p.stock_qty > 0),
      );
      if (found) return found;
    }
    const oppositePrefix = product.slug.startsWith("charger-") ? "cable-" : "charger-";
    return (
      allProducts.find(
        (p) => p.slug.startsWith(oppositePrefix) && (p.stock_qty === null || p.stock_qty > 0),
      ) ?? null
    );
  }, [allProducts, product.slug]);

  if (!companion || product.stock_qty === 0) return null;

  const bundleTotal = product.price_inr + companion.price_inr;
  const imgA = productImage(product);
  const imgB = productImage(companion);

  function handleAddBoth() {
    if (!companion) return;
    add(product);
    add(companion);
    toast.success("Power Duo added to your bag!");
    setCartOpen(true);
  }

  return (
    <section className="mt-6 rounded-2xl border border-orange-200/80 bg-gradient-to-br from-orange-50/50 to-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-[#FF6538]">
          Frequently Bought Together · Power Duo
        </p>
        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
          Optimal Speed Pairing
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          {imgA && (
            <img
              src={imgA}
              alt={product.name}
              className="h-14 w-14 rounded-xl border border-border bg-white object-contain p-1.5"
            />
          )}
          <Plus className="h-4 w-4 text-muted-foreground" />
          {imgB && (
            <img
              src={imgB}
              alt={companion.name}
              className="h-14 w-14 rounded-xl border border-border bg-white object-contain p-1.5"
            />
          )}
        </div>

        <div className="min-w-0 flex-1 text-xs">
          <p className="font-semibold text-[#080D19]">
            {product.name} + {companion.name}
          </p>
          <p className="mt-1 text-sm font-bold text-[#080D19]">
            Total: {formatPrice(bundleTotal)}
          </p>
        </div>

        <Button
          type="button"
          onClick={handleAddBoth}
          className="h-10 w-full rounded-full bg-[#080D19] px-5 text-xs font-semibold text-white hover:bg-[#101A2D] sm:w-auto"
        >
          <ShoppingBag className="h-3.5 w-3.5" /> 1-Click Add Both to Bag
        </Button>
      </div>
    </section>
  );
}

/* ============================================================================
 * 4. Mobile Sticky "Add to Bag / Buy Now" Bar (IntersectionObserver)
 * ========================================================================== */

export function MobileStickyBuyBar({
  product,
  targetRef,
  onAddToBag,
  onBuyNow,
}: {
  product: CatalogProduct;
  targetRef: RefObject<HTMLDivElement | null>;
  onAddToBag: () => void;
  onBuyNow: () => void;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = targetRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setVisible(!entry.isIntersecting);
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [targetRef]);

  if (!visible || product.stock_qty === 0) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-2xl backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-[#080D19]">{product.name}</p>
          <p className="text-sm font-extrabold text-[#245FFF]">{formatPrice(product.price_inr)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onAddToBag}
            className="h-10 rounded-full border-[#080D19] px-3.5 text-xs font-semibold text-[#080D19]"
          >
            Add
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onBuyNow}
            className="h-10 rounded-full bg-[#FF6538] px-4 text-xs font-semibold text-white hover:bg-[#FF8A54]"
          >
            Buy Now
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. Floating WhatsApp Instant Help Button (Positioned Bottom-Left)
 * ========================================================================== */

export function WhatsAppHelpFloat({ productName }: { productName: string }) {
  const { user } = useAuth();
  const rawPhone =
    (import.meta.env["VITE_WHATSAPP_NUMBER"] as string | undefined)?.replace(/\D/g, "") ||
    DEFAULT_WHATSAPP_NUMBER;
  const emailSuffix = user?.email ? ` My account email is ${user.email}.` : "";
  const message = encodeURIComponent(
    `Hi AMBLAZE Team, I'm looking at the ${productName} and have a quick question before placing my order.${emailSuffix}`,
  );
  const href = `https://wa.me/${rawPhone}?text=${message}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Ask about ${productName} on WhatsApp`}
      className="fixed bottom-4 left-4 z-40 inline-flex h-11 items-center gap-2 rounded-full bg-[#25D366] px-4 text-xs font-bold text-white shadow-lg transition hover:scale-[1.03] hover:bg-[#1ebe5d] sm:bottom-6 sm:left-6"
    >
      <MessageCircle className="h-4 w-4" />
      <span className="hidden sm:inline">WhatsApp Help</span>
    </a>
  );
}

export function ProductVerifiedTrustStrip() {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> 7-Day Replacement
      </span>
      <span className="inline-flex items-center gap-1">
        <ShieldCheck className="h-3.5 w-3.5 text-[#245FFF]" />{" "}
        <Link to="/warranty" className="underline hover:text-[#080D19]">
          +3M Free Extended Warranty (6M Total)
        </Link>
      </span>
    </div>
  );
}
