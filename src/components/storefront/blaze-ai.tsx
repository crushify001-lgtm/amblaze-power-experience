import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, MessageCircle, Send, Sparkles, X, Zap } from "lucide-react";
import {
  formatPrice,
  productCategory,
  productsQueryOptions,
  readSpec,
  type CatalogProduct,
} from "@/lib/catalog";

interface RecommendedProduct {
  slug: string;
  name: string;
  priceInr: number;
}

interface ChatMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  products?: RecommendedProduct[];
  showContactCta?: boolean;
}

interface ProductKnowledge {
  slug: string;
  shortName: string;
  category: "charger" | "cable";
  specsSummary: string;
  inTheBox: string;
  bestFor: string;
  pairWith: string[];
  keywords: string[];
}

const PRODUCT_KB: Record<string, ProductKnowledge> = {
  "charger-adaptive": {
    slug: "charger-adaptive",
    shortName: "Adaptive Fast Charging Wall Charger",
    category: "charger",
    specsSummary: "Adaptive Fast Charging wall adapter with Indian 2-pin plug and bundled detachable cable.",
    inTheBox: "1× AMBLAZE Adaptive Fast Wall Charger + 1× Detachable Cable.",
    bestFor: "Everyday smartphone charging, earbuds, powerbanks, and backup desk/travel setups.",
    pairWith: ["cable-usb-a-to-c", "cable-4-in-1"],
    keywords: ["adaptive", "basic charger", "everyday charger"],
  },
  "charger-25w-pd": {
    slug: "charger-25w-pd",
    shortName: "25W PD Wall Charger",
    category: "charger",
    specsSummary: "25W USB-C Power Delivery (PD) compact wall charger with detachable cable and Indian standard pins.",
    inTheBox: "1× AMBLAZE 25W PD Wall Charger + 1× Detachable Cable.",
    bestFor: "iPhone 11–16 series, Samsung Galaxy S/A/M series, Google Pixel, Nothing Phone, and iPads.",
    pairWith: ["cable-type-c-to-c", "cable-lightning"],
    keywords: ["25w pd", "25 w pd", "compact pd"],
  },
  "charger-25w-pd-3a": {
    slug: "charger-25w-pd-3a",
    shortName: "25W PD 3A Wall Charger",
    category: "charger",
    specsSummary: "25W Power Delivery (PD) 3A output wall charger with detachable fast-charge cable.",
    inTheBox: "1× AMBLAZE 25W PD 3A Wall Charger + 1× Detachable Cable.",
    bestFor: "Consistent 3A PD charging for iPhones, Samsung Galaxy, Pixel, and daily Type-C devices.",
    pairWith: ["cable-type-c-to-c", "cable-lightning"],
    keywords: ["25w pd 3a", "3a pd", "25w 3a"],
  },
  "charger-65w": {
    slug: "charger-65w",
    shortName: "65W Adaptive Fast Charging 5.4A Wall Charger",
    category: "charger",
    specsSummary: "65W high-output Adaptive Fast Charger delivering up to 5.4A with bundled high-amperage detachable cable.",
    inTheBox: "1× AMBLAZE 65W 5.4A Wall Charger + 1× High-Amperage Detachable Cable.",
    bestFor: "High-speed Android smartphones (OnePlus, Realme, Redmi, Xiaomi, Poco, Vivo, iQOO) and power users.",
    pairWith: ["cable-type-c-to-c", "cable-usb-a-to-c"],
    keywords: ["65w", "65 w", "5.4a", "5.4 a"],
  },
  "charger-80w": {
    slug: "charger-80w",
    shortName: "80W Adaptive Fast Charging 3A Wall Charger",
    category: "charger",
    specsSummary: "Our flagship 80W Adaptive Fast Charging 3A wall brick with high-gauge detachable 3A cable.",
    inTheBox: "1× AMBLAZE 80W Adaptive Fast Charger + 1× Detachable 3A Cable.",
    bestFor: "Fastest rapid top-ups on flagship OnePlus, Realme, Oppo, Vivo, iQOO, and Xiaomi/Redmi phones.",
    pairWith: ["cable-type-c-to-c", "cable-usb-a-to-c"],
    keywords: ["80w", "80 w", "fastest", "flagship"],
  },
  "cable-lightning": {
    slug: "cable-lightning",
    shortName: "27W Type-C to Lightning Cable (1m, 5-Core)",
    category: "cable",
    specsSummary: "1 meter, 27W fast charging, 5-Core data & power cable with aluminum Type-C to Lightning shells and strain relief.",
    inTheBox: "1× AMBLAZE 1m 27W Type-C to Lightning Cable.",
    bestFor: "iPhone 14, 13, 12, 11, X, SE, AirPods (Lightning), and Lightning iPads paired with a 25W PD charger.",
    pairWith: ["charger-25w-pd", "charger-25w-pd-3a"],
    keywords: ["lightning", "27w", "27 w", "iphone cable"],
  },
  "cable-4-in-1": {
    slug: "cable-4-in-1",
    shortName: "4-in-1 Braided Fast Charging Cable (1m, 5-Core)",
    category: "cable",
    specsSummary: "1 meter braided 5-Core data cable with interchangeable Type-C, Lightning, and USB-A modular tips (supports C-to-C, C-to-Lightning, A-to-C, A-to-Lightning).",
    inTheBox: "1× AMBLAZE 1m 4-in-1 Braided 5-Core Cable.",
    bestFor: "Travel, college bags, and multi-device households mixing iPhone + Android + powerbanks.",
    pairWith: ["charger-25w-pd", "charger-65w"],
    keywords: ["4-in-1", "4 in 1", "four in one", "multi", "braided", "travel"],
  },
  "cable-usb-a-to-c": {
    slug: "cable-usb-a-to-c",
    shortName: "65W USB Type-A to Type-C Cable (1m)",
    category: "cable",
    specsSummary: "1 meter 65W fast-charging USB Type-A to Type-C data cable with durable weave. (Note: exact core count is unverified on the seller listing, so we keep it honestly unlisted.)",
    inTheBox: "1× AMBLAZE 1m 65W USB-A to Type-C Cable.",
    bestFor: "Adaptive wall chargers with USB-A ports, car chargers, PCs, and 65W Android fast charging.",
    pairWith: ["charger-65w", "charger-80w", "charger-adaptive"],
    keywords: ["usb-a", "type-a", "a to c", "a-to-c"],
  },
  "cable-type-c-to-c": {
    slug: "cable-type-c-to-c",
    shortName: "65W 5-Core Type-C to Type-C PD Cable (1m)",
    category: "cable",
    specsSummary: "1 meter, 65W Power Delivery (PD), 5-Core USB Type-C to Type-C fast-charging data cable with strain relief and silicone organizer tie.",
    inTheBox: "1× AMBLAZE 1m 65W 5-Core Type-C to Type-C PD Cable.",
    bestFor: "iPhone 15/16, Samsung Galaxy, Pixel, Nothing Phone, OnePlus, iPads, and USB-C PD chargers.",
    pairWith: ["charger-25w-pd", "charger-65w", "charger-80w"],
    keywords: ["type-c to c", "c to c", "c-to-c", "pd cable"],
  },
};

interface PhoneProfile {
  keywords: string[];
  label: string;
  recommendedChargerSlugs: string[];
  recommendedCableSlugs: string[];
  note: string;
}

const PHONE_PROFILES: PhoneProfile[] = [
  {
    keywords: ["iphone 17", "iphone 16", "iphone 15", "ipad pro", "ipad air", "ipad mini", "macbook"],
    label: "iPhone 15 / 16 / USB-C Apple devices",
    recommendedChargerSlugs: ["charger-25w-pd", "charger-25w-pd-3a"],
    recommendedCableSlugs: ["cable-type-c-to-c", "cable-4-in-1"],
    note: "Uses USB-C Power Delivery (PD). Pair our 25W PD Wall Charger with the 65W 5-Core Type-C to C PD Cable (or 4-in-1 Braided Cable) for fast, battery-safe charging.",
  },
  {
    keywords: ["iphone 14", "iphone 13", "iphone 12", "iphone 11", "iphone x", "iphone se", "airpods", "iphone"],
    label: "iPhone (Lightning series)",
    recommendedChargerSlugs: ["charger-25w-pd", "charger-25w-pd-3a"],
    recommendedCableSlugs: ["cable-lightning", "cable-4-in-1"],
    note: "Uses Lightning with USB-C PD fast charging (up to 20W–27W). Pair our 25W PD Wall Charger with our 1m 27W Type-C to Lightning 5-Core Cable.",
  },
  {
    keywords: ["samsung", "galaxy", "s25", "s24", "s23", "s22", "s21", "a55", "a54", "a35", "a15", "m34", "m55", "f54", "z flip", "z fold"],
    label: "Samsung Galaxy",
    recommendedChargerSlugs: ["charger-25w-pd", "charger-25w-pd-3a", "charger-65w"],
    recommendedCableSlugs: ["cable-type-c-to-c", "cable-4-in-1"],
    note: "Supports USB-C PD Super Fast Charging (25W–45W). Our 25W PD Wall Chargers are a direct daily match, or pick the 65W Charger for extra headroom.",
  },
  {
    keywords: ["oneplus", "nord", "oppo", "reno", "realme", "narzo", "gt ", "vivo", "iqoo"],
    label: "OnePlus / Realme / Oppo / Vivo / iQOO",
    recommendedChargerSlugs: ["charger-80w", "charger-65w"],
    recommendedCableSlugs: ["cable-type-c-to-c", "cable-usb-a-to-c"],
    note: "Built for high-wattage fast charging. Our flagship 80W Adaptive Fast Charger (3A) or 65W Adaptive Charger (5.4A) paired with a 65W USB-C cable are your best picks.",
  },
  {
    keywords: ["xiaomi", "redmi", "poco", "note 14", "note 13", "note 12", "hyperos"],
    label: "Xiaomi / Redmi / Poco",
    recommendedChargerSlugs: ["charger-65w", "charger-80w", "charger-adaptive"],
    recommendedCableSlugs: ["cable-usb-a-to-c", "cable-type-c-to-c"],
    note: "Matches well with our 65W (5.4A) or 80W (3A) Adaptive Fast Chargers and our 65W USB-A to C or Type-C to C cables.",
  },
  {
    keywords: ["pixel", "nothing", "cmf", "motorola", "moto", "edge", "sony", "asus", "honor"],
    label: "Google Pixel / Nothing / Motorola",
    recommendedChargerSlugs: ["charger-25w-pd", "charger-65w"],
    recommendedCableSlugs: ["cable-type-c-to-c", "cable-4-in-1"],
    note: "Uses standard USB-C Power Delivery (PD). Choose our 25W PD Wall Charger or 65W Charger with the 65W 5-Core Type-C to C PD Cable.",
  },
];

function toRec(product: CatalogProduct): RecommendedProduct {
  return { slug: product.slug, name: product.name, priceInr: product.price_inr };
}

function buildProductDetails(product: CatalogProduct): string {
  const kb = PRODUCT_KB[product.slug];
  const stockText =
    product.stock_qty === 0
      ? "Currently out of stock"
      : product.stock_qty === null
        ? "Stock availability to be confirmed"
        : `In stock (${product.stock_qty} available)`;

  if (kb) {
    return `${product.name} — ${formatPrice(product.price_inr)} (${stockText}).\n• Specs: ${kb.specsSummary}\n• In the box: ${kb.inTheBox}\n• Best for: ${kb.bestFor}`;
  }

  const wattage = readSpec(product.specifications, "wattage_w");
  const connector = readSpec(product.specifications, "connector");
  return `${product.name} — ${formatPrice(product.price_inr)} (${stockText}). ${
    typeof wattage === "number" ? `${wattage}W · ` : ""
  }${typeof connector === "string" ? `${connector} · ` : ""}${product.description}`;
}

function generateBlazeReply(
  input: string,
  products: CatalogProduct[],
  currentProduct: CatalogProduct | null,
): Omit<ChatMessage, "id" | "role"> {
  const q = input.trim().toLocaleLowerCase();
  const bySlug = (slug: string) => products.find((p) => p.slug === slug);
  const chargers = products.filter((p) => productCategory(p) === "chargers");
  const cables = products.filter((p) => productCategory(p) === "cables");

  // 1. Phone / device model recommendation
  const matchedPhone = PHONE_PROFILES.find((profile) =>
    profile.keywords.some((kw) => q.includes(kw)),
  );
  if (matchedPhone) {
    const recs = [
      ...matchedPhone.recommendedChargerSlugs.map(bySlug),
      ...matchedPhone.recommendedCableSlugs.map(bySlug),
    ]
      .filter((p): p is CatalogProduct => Boolean(p))
      .slice(0, 3)
      .map(toRec);

    return {
      text: `For ${matchedPhone.label}: ${matchedPhone.note}`,
      products: recs,
    };
  }

  // 2. Context-aware queries on an open /product/$slug page
  if (
    currentProduct &&
    (q.includes("this") ||
      q.includes("current") ||
      q.includes("spec") ||
      q.includes("price") ||
      q.includes("cost") ||
      q.includes("stock") ||
      q.includes("available") ||
      q.includes("compatible") ||
      q.includes("pair") ||
      q.includes("box") ||
      q.includes("included") ||
      q.includes("safe"))
  ) {
    const kb = PRODUCT_KB[currentProduct.slug];
    if (q.includes("pair") || q.includes("best with") || q.includes("match")) {
      const paired = (kb?.pairWith ?? [])
        .map(bySlug)
        .filter((p): p is CatalogProduct => Boolean(p));
      const fallback =
        paired.length > 0
          ? paired
          : productCategory(currentProduct) === "chargers"
            ? cables.slice(0, 2)
            : chargers.slice(0, 2);
      return {
        text: `Best AMBLAZE pairings for ${currentProduct.name}:`,
        products: fallback.map(toRec),
      };
    }
    if (q.includes("box") || q.includes("included")) {
      return {
        text: kb
          ? `What's in the box for ${currentProduct.name}: ${kb.inTheBox}`
          : `${currentProduct.name} comes in retail AMBLAZE packaging (all AMBLAZE wall chargers include a bundled detachable cable).`,
        products: [toRec(currentProduct)],
      };
    }
    if (q.includes("compatible") || q.includes("my phone") || q.includes("safe")) {
      return {
        text: `${kb ? `Best for: ${kb.bestFor} ` : ""}Modern smartphones negotiate charging voltage automatically for battery safety. Tell me your exact phone model (e.g., iPhone 15, Samsung S24, OnePlus 12, Redmi) and I'll confirm!`,
        products: [toRec(currentProduct)],
      };
    }
    return {
      text: buildProductDetails(currentProduct),
      products: [toRec(currentProduct)],
    };
  }

  // 3. Direct product match from KB
  for (const kb of Object.values(PRODUCT_KB)) {
    if (kb.keywords.some((kw) => q.includes(kw))) {
      const prod = bySlug(kb.slug);
      if (prod) {
        return { text: buildProductDetails(prod), products: [toRec(prod)] };
      }
    }
  }

  // 4. Wattage comparison & catalog overview
  if (q.includes("compare") || q.includes("difference") || (q.includes("25w") && (q.includes("65w") || q.includes("80w")))) {
    return {
      text: "AMBLAZE Wall Charger Comparison:\n• 25W PD / 25W PD 3A — Compact PD charging for iPhone, Samsung Galaxy & Pixel.\n• 65W Adaptive (5.4A) — High-current everyday fast charging.\n• 80W Adaptive (3A) — Flagship rapid charging for OnePlus, Realme, Redmi & Vivo.\nAll 5 wall chargers include a detachable cable in the box!",
      products: ["charger-25w-pd", "charger-65w", "charger-80w"]
        .map(bySlug)
        .filter((p): p is CatalogProduct => Boolean(p))
        .map(toRec),
    };
  }

  if (q.includes("cheapest") || q.includes("budget") || q.includes("lowest price") || q.includes("price list")) {
    const sorted = [...products].sort((a, b) => a.price_inr - b.price_inr);
    const lines = sorted.map((p) => `• ${p.name} — ${formatPrice(p.price_inr)}`).join("\n");
    return {
      text: `Current AMBLAZE catalog prices (lowest to highest):\n${lines}`,
      products: sorted.slice(0, 3).map(toRec),
    };
  }

  if (q.includes("all product") || q.includes("catalog") || q.includes("what do you sell")) {
    return {
      text: `AMBLAZE offers ${chargers.length} wall chargers (Adaptive, 25W PD, 25W PD 3A, 65W 5.4A, 80W 3A) and ${cables.length} 1m fast-charging cables (27W Lightning, 4-in-1 Braided 5-Core, 65W USB-A to C, 65W Type-C to C PD).`,
      products: products.slice(0, 3).map(toRec),
    };
  }

  if (q.includes("charger")) {
    return {
      text: `We have ${chargers.length} verified AMBLAZE wall chargers (all with detachable cables included), from 25W PD up to 65W (5.4A) and 80W (3A). Tell me your phone model for an exact match!`,
      products: chargers.slice(0, 3).map(toRec),
    };
  }

  if (q.includes("cable") || q.includes("5-core") || q.includes("5 core") || q.includes("length")) {
    return {
      text: "All 4 AMBLAZE cables are 1 meter long: 27W Type-C to Lightning (5-Core), 4-in-1 Braided (5-Core), 65W Type-C to C PD (5-Core), and 65W USB-A to C (core count unverified on listing).",
      products: cables.map(toRec),
    };
  }

  if (q.includes("shipping") || q.includes("delivery") || q.includes("payment") || q.includes("cod") || q.includes("pay") || q.includes("coupon") || q.includes("discount")) {
    return {
      text: "Standard shipping across India takes 3–5 business days. Use codes like AMBLAZE10 or FREESHIP at your bag when active. Online payments are launching very soon—checkout saves your draft order safely without collecting card or UPI data.",
    };
  }

  if (q.includes("warranty") || q.includes("return") || q.includes("refund") || q.includes("track")) {
    return {
      text: "Defective or damaged items are eligible for return/replacement within 7 days of delivery. You can track orders on the Track Order page, or contact our team for warranty help.",
      showContactCta: true,
    };
  }

  if (q.includes("hi") || q.includes("hello") || q.includes("hey") || q.includes("recommend") || q.includes("help")) {
    return {
      text: "Hey! Tell me your phone model (e.g., iPhone 15, iPhone 13, Samsung S24, OnePlus 12, Redmi Note, Pixel) or ask about any AMBLAZE charger or cable, and I'll guide you right away.",
    };
  }

  // Fallback for unknown queries
  return {
    text: "Hmm, I don't know that yet — but you can contact us for further queries!",
    showContactCta: true,
  };
}

export function BlazeAI() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const productsQuery = useQuery(productsQueryOptions);
  const products = productsQuery.data ?? [];

  const activeSlug = pathname.startsWith("/product/")
    ? pathname.slice("/product/".length).split("/")[0] ?? null
    : null;
  const currentProduct = useMemo(
    () => (activeSlug ? products.find((p) => p.slug === activeSlug) ?? null : null),
    [activeSlug, products],
  );

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hey! I'm Blaze A.I ⚡ Ask me anything about AMBLAZE chargers & cables, or tell me your phone model for an instant match.",
    },
  ]);
  const lastAnnouncedSlug = useRef<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && currentProduct && lastAnnouncedSlug.current !== currentProduct.slug) {
      lastAnnouncedSlug.current = currentProduct.slug;
      setMessages((prev) => [
        ...prev,
        {
          id: `ctx-${currentProduct.slug}-${Date.now()}`,
          role: "assistant",
          text: `You're viewing ${currentProduct.name} (${formatPrice(currentProduct.price_inr)}). Ask me about its specs, what's in the box, phone compatibility, or best pairing!`,
        },
      ]);
    }
  }, [open, currentProduct]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open]);

  const quickPrompts = useMemo(
    () =>
      currentProduct
        ? [
            "Full specs & stock of this?",
            "What's in the box?",
            "Best pairing with this?",
            "Is this compatible with my phone?",
          ]
        : [
            "Best charger for iPhone 15?",
            "Compare 25W vs 65W vs 80W",
            "Tell me about the 4-in-1 cable",
            "Best charger for OnePlus / Redmi?",
          ],
    [currentProduct],
  );

  function askQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed) return;
    const reply = generateBlazeReply(trimmed, products, currentProduct);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: trimmed },
      { id: `a-${Date.now() + 1}`, role: "assistant", ...reply },
    ]);
    setInput("");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    askQuestion(input);
  }

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex items-end justify-end sm:bottom-5 sm:right-5">
      <section
        aria-label="Blaze A.I Product Assistant"
        aria-hidden={!open}
        className={`fixed bottom-[76px] right-3 left-3 sm:left-auto sm:bottom-5 sm:right-[78px] sm:w-[364px] max-h-[72vh] flex flex-col overflow-hidden rounded-3xl border border-[#245FFF]/35 bg-[#080D19] text-white shadow-2xl shadow-black/45 origin-bottom-right transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open
            ? "pointer-events-auto scale-100 translate-x-0 translate-y-0 opacity-100"
            : "pointer-events-none scale-75 translate-x-5 translate-y-3 opacity-0"
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-[#080D19] via-[#101A2D] to-[#245FFF]/30 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FF6538] text-white shadow-md shadow-[#FF6538]/30">
              <Zap className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-tight text-white">Blaze A.I</p>
              <p className="truncate text-[11px] text-[#9FC5FF]">
                {currentProduct ? `Viewing: ${currentProduct.name}` : "AMBLAZE Product Expert"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close Blaze A.I"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3 text-xs">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[90%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                  msg.role === "user"
                    ? "rounded-br-sm bg-[#245FFF] text-white"
                    : "rounded-bl-sm border border-white/10 bg-[#101A2D] text-[#E6ECF8]"
                }`}
              >
                {msg.text}
              </div>

              {msg.products && msg.products.length > 0 && (
                <div className="mt-2 flex w-[90%] flex-col gap-1.5">
                  {msg.products.map((prod) => (
                    <Link
                      key={prod.slug}
                      to="/product/$slug"
                      params={{ slug: prod.slug }}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#245FFF]/30 bg-white/5 px-3 py-2 text-[11px] text-white transition hover:border-[#FF6538] hover:bg-white/10"
                    >
                      <span className="truncate font-semibold">{prod.name}</span>
                      <span className="inline-flex shrink-0 items-center gap-1 font-bold text-[#FF8A54]">
                        {formatPrice(prod.priceInr)} <ArrowRight className="h-3 w-3" />
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {msg.showContactCta && (
                <Link
                  to="/contact"
                  onClick={() => setOpen(false)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#FF6538] px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-[#FF8A54]"
                >
                  Contact Us <ArrowRight className="h-3 w-3" />
                </Link>
              )}
            </div>
          ))}
          <div ref={scrollEndRef} />
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-white/10 bg-[#0B1222] px-3 py-2">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => askQuestion(prompt)}
              className="rounded-full border border-[#4789FF]/30 bg-[#245FFF]/15 px-2.5 py-1 text-[11px] font-medium text-[#CFE1FF] transition hover:border-[#FF6538] hover:bg-[#FF6538]/20 hover:text-white"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-white/10 bg-[#080D19] px-3 py-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Ask about a phone or product..."
            aria-label="Ask Blaze A.I"
            className="h-9 flex-1 rounded-full border border-white/15 bg-[#101A2D] px-3.5 text-xs text-white placeholder:text-white/40 outline-none focus:border-[#4789FF]"
          />
          <button
            type="submit"
            aria-label="Send message to Blaze A.I"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FF6538] text-white transition hover:bg-[#FF8A54]"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </section>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? "Close Blaze A.I assistant" : "Open Blaze A.I assistant"}
        className="pointer-events-auto group relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#FF6538] to-[#245FFF] text-white shadow-xl shadow-[#080D19]/35 ring-2 ring-white/25 transition-transform duration-200 hover:scale-105 active:scale-95"
      >
        {open ? (
          <X className="h-5 w-5" aria-hidden="true" />
        ) : (
          <>
            <Sparkles className="h-5 w-5" aria-hidden="true" />
            <span className="sr-only">Blaze A.I</span>
          </>
        )}
        {!open && (
          <span className="pointer-events-none absolute -top-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#080D19] text-[9px] font-bold text-[#FF8A54] ring-1 ring-white/30">
            <MessageCircle className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
        )}
      </button>
    </div>
  );
}
