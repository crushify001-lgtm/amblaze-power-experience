import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  MessageCircle,
  Send,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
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

interface PhoneProfile {
  keywords: string[];
  label: string;
  port: "lightning" | "usb-c";
  recommendedChargerSlugs: string[];
  recommendedCableSlugs: string[];
  note: string;
}

const PHONE_PROFILES: PhoneProfile[] = [
  {
    keywords: ["iphone 15", "iphone 16", "iphone 17", "ipad pro", "ipad air"],
    label: "iPhone 15 / 16 series (USB-C)",
    port: "usb-c",
    recommendedChargerSlugs: ["charger-25w-pd", "charger-25w-pd-3a"],
    recommendedCableSlugs: ["cable-type-c-to-c", "cable-4-in-1"],
    note: "Supports USB-C Power Delivery (PD) fast charging. A 25W PD Wall Charger paired with our 65W Type-C to C PD Cable gives safe, fast daily charging.",
  },
  {
    keywords: ["iphone 14", "iphone 13", "iphone 12", "iphone 11", "iphone x", "iphone se", "iphone"],
    label: "iPhone (Lightning)",
    port: "lightning",
    recommendedChargerSlugs: ["charger-25w-pd", "charger-25w-pd-3a"],
    recommendedCableSlugs: ["cable-lightning", "cable-4-in-1"],
    note: "Uses a Lightning port with USB-C PD fast charging. Pair our 25W PD Wall Charger with the 27W Type-C to Lightning 5-Core Cable for rapid charging.",
  },
  {
    keywords: ["samsung", "galaxy", "s25", "s24", "s23", "s22", "s21", "a55", "a54", "a35", "m34", "f54", "z flip", "z fold"],
    label: "Samsung Galaxy",
    port: "usb-c",
    recommendedChargerSlugs: ["charger-25w-pd", "charger-25w-pd-3a", "charger-65w"],
    recommendedCableSlugs: ["cable-type-c-to-c", "cable-4-in-1"],
    note: "Samsung Galaxy phones use USB-C PD fast charging (25W–45W). Our 25W PD Wall Chargers are an exact daily match, or pick the 65W Adaptive Charger for extra headroom.",
  },
  {
    keywords: ["oneplus", "nord", "oppo", "realme", "vivo", "iqoo", "narzo"],
    label: "OnePlus / Realme / Oppo / Vivo / iQOO",
    port: "usb-c",
    recommendedChargerSlugs: ["charger-80w", "charger-65w"],
    recommendedCableSlugs: ["cable-type-c-to-c", "cable-usb-a-to-c"],
    note: "These devices benefit from high-wattage adaptive charging. Our 80W Adaptive Fast Charger (3A) or 65W Adaptive Fast Charger (5.4A) with a 65W USB-C cable are our top picks.",
  },
  {
    keywords: ["xiaomi", "redmi", "poco", "mi ", "note 13", "note 14", "note 12"],
    label: "Xiaomi / Redmi / Poco",
    port: "usb-c",
    recommendedChargerSlugs: ["charger-65w", "charger-80w", "charger-adaptive"],
    recommendedCableSlugs: ["cable-usb-a-to-c", "cable-type-c-to-c"],
    note: "Works great with our 65W (5.4A) or 80W (3A) Adaptive Fast Chargers and our 65W Type-A to C or Type-C to C cables.",
  },
  {
    keywords: ["pixel", "nothing", "motorola", "moto", "edge", "cmf", "sony", "asus"],
    label: "Google Pixel / Nothing / Motorola",
    port: "usb-c",
    recommendedChargerSlugs: ["charger-25w-pd", "charger-65w"],
    recommendedCableSlugs: ["cable-type-c-to-c", "cable-4-in-1"],
    note: "Uses standard USB-C Power Delivery (PD). Pair our 25W PD Wall Charger or 65W Charger with the 65W Type-C to C PD Cable.",
  },
];

function toRec(product: CatalogProduct): RecommendedProduct {
  return {
    slug: product.slug,
    name: product.name,
    priceInr: product.price_inr,
  };
}

function summarizeProductSpecs(product: CatalogProduct): string {
  const parts: string[] = [];
  const wattage = readSpec(product.specifications, "wattage_w");
  const current = readSpec(product.specifications, "output_current_a");
  const length = readSpec(product.specifications, "length_m");
  const connector = readSpec(product.specifications, "connector");
  const tech = readSpec(product.specifications, "charging_technology");

  if (typeof wattage === "number") parts.push(`${wattage}W output`);
  if (typeof current === "number") parts.push(`${current}A current`);
  if (typeof length === "number") parts.push(`${length}m length`);
  if (typeof connector === "string") parts.push(connector);
  if (typeof tech === "string") parts.push(tech);
  if (product.slug === "cable-usb-a-to-c") {
    parts.push("core count unverified on listing");
  }

  const stockText =
    product.stock_qty === 0
      ? "Currently out of stock"
      : product.stock_qty === null
        ? "Stock availability to be confirmed"
        : `In stock (${product.stock_qty} available)`;

  return `${product.name} — ${formatPrice(product.price_inr)}. ${
    parts.length > 0 ? `Specs: ${parts.join(" · ")}. ` : ""
  }${stockText}.`;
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

  // 1. Phone model recommendation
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

  // 2. Context-aware queries about the currently opened product page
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
      q.includes("cable included") ||
      q.includes("box"))
  ) {
    if (q.includes("pair") || q.includes("best with") || q.includes("match")) {
      const opposite =
        productCategory(currentProduct) === "chargers" ? cables.slice(0, 2) : chargers.slice(0, 2);
      return {
        text: `Great pairing options with ${currentProduct.name}:`,
        products: opposite.map(toRec),
      };
    }
    if (q.includes("compatible") || q.includes("my phone")) {
      const cat = productCategory(currentProduct);
      return {
        text:
          cat === "chargers"
            ? `${currentProduct.name} works with smartphones that match its listed output and connector. Tell me your exact phone model (e.g., iPhone 15, Samsung S24, OnePlus 12, Redmi) and I'll confirm the best match!`
            : `${currentProduct.name} is designed for devices matching its connector (${String(
                readSpec(currentProduct.specifications, "connector") ?? "see listing specs",
              )}). Tell me your phone model and I'll double-check compatibility!`,
        products: [toRec(currentProduct)],
      };
    }
    return {
      text: summarizeProductSpecs(currentProduct),
      products: [toRec(currentProduct)],
    };
  }

  // 3. Wattage comparisons & charger recommendations
  if (q.includes("compare") || (q.includes("25w") && (q.includes("65w") || q.includes("80w")))) {
    return {
      text: "Quick AMBLAZE wattage guide:\n• 25W PD — Ideal for iPhones, Samsung Galaxy, and Google Pixel.\n• 65W Adaptive (5.4A) — High-current everyday fast charging for power users.\n• 80W Adaptive (3A) — Flagship rapid charging for high-wattage Android phones (OnePlus, Realme, Redmi, Vivo).",
      products: ["charger-25w-pd", "charger-65w", "charger-80w"]
        .map(bySlug)
        .filter((p): p is CatalogProduct => Boolean(p))
        .map(toRec),
    };
  }

  if (q.includes("80w") || q.includes("80 w") || q.includes("fastest")) {
    const p = bySlug("charger-80w");
    return p
      ? { text: summarizeProductSpecs(p), products: [toRec(p)] }
      : { text: "Our 80W Adaptive Fast Charging 3A Wall Charger is our highest-wattage charger." };
  }

  if (q.includes("65w") || q.includes("65 w")) {
    const list = ["charger-65w", "cable-type-c-to-c", "cable-usb-a-to-c"]
      .map(bySlug)
      .filter((p): p is CatalogProduct => Boolean(p));
    return {
      text: "Here are our verified 65W AMBLAZE charging essentials (wall charger + 65W Type-C cables):",
      products: list.map(toRec),
    };
  }

  if (q.includes("25w") || q.includes("25 w") || q.includes("pd")) {
    const list = ["charger-25w-pd", "charger-25w-pd-3a"]
      .map(bySlug)
      .filter((p): p is CatalogProduct => Boolean(p));
    return {
      text: "Our 25W PD Wall Chargers come with a detachable cable and compact form factor for everyday PD charging:",
      products: list.map(toRec),
    };
  }

  if (q.includes("4-in-1") || q.includes("4 in 1") || q.includes("braided") || q.includes("multi")) {
    const p = bySlug("cable-4-in-1");
    return p
      ? {
          text: `${summarizeProductSpecs(p)} Features interchangeable Type-C, Lightning, and USB-A tips in one 1m 5-core braided cable.`,
          products: [toRec(p)],
        }
      : { text: "Our 4-in-1 1m Braided 5-Core Cable combines Type-C, Lightning, and USB-A in one cable." };
  }

  if (q.includes("lightning")) {
    const p = bySlug("cable-lightning");
    return p
      ? { text: summarizeProductSpecs(p), products: [toRec(p)] }
      : { text: "Our 1m 27W Type-C to Lightning 5-Core Cable is built for Lightning iPhones and iPads." };
  }

  if (q.includes("charger")) {
    return {
      text: `We have ${chargers.length} verified AMBLAZE wall chargers ranging from Adaptive & 25W PD up to 65W (5.4A) and 80W (3A). Tell me your phone model for an exact pick!`,
      products: chargers.slice(0, 3).map(toRec),
    };
  }

  if (q.includes("cable")) {
    return {
      text: `We carry ${cables.length} genuine 1m AMBLAZE cables: 27W Type-C to Lightning, 4-in-1 Braided 5-Core, 65W USB-A to C, and 65W Type-C to C PD.`,
      products: cables.map(toRec),
    };
  }

  if (q.includes("shipping") || q.includes("delivery") || q.includes("payment") || q.includes("cod") || q.includes("pay")) {
    return {
      text: "Orders typically deliver in 3–5 business days across India. Online payments are launching very soon—you can browse, add to bag, and save a draft order at checkout without entering any card or UPI details.",
    };
  }

  if (q.includes("warranty") || q.includes("return") || q.includes("refund")) {
    return {
      text: "Defective or damaged items can be requested for return/replacement within 7 days of delivery. Check each product page for listing warranty details, or reach out to our team directly.",
      showContactCta: true,
    };
  }

  if (q.includes("recommend") || q.includes("best") || q.includes("which") || q.includes("help")) {
    return {
      text: "Tell me your phone brand or model (for example: iPhone 15, iPhone 13, Samsung S24, OnePlus 12, or Redmi Note), and I'll match you with the exact AMBLAZE charger and cable!",
    };
  }

  // 4. Fallback for unknown questions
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
      text: "Hey! I'm Blaze A.I ⚡ Ask me anything about AMBLAZE chargers & cables, or tell me your phone model for an instant recommendation.",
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
          text: `I see you're checking out ${currentProduct.name} (${formatPrice(currentProduct.price_inr)}). Ask me about its specs, phone compatibility, or best pairing!`,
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
            "Specs & stock of this product?",
            "Is this compatible with my phone?",
            "Best pairing with this?",
            "Shipping & payment info",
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
      {/* Non-blocking popup evolving from the bubble to the left */}
      <section
        aria-label="Blaze A.I Product Assistant"
        aria-hidden={!open}
        className={`fixed bottom-[76px] right-3 left-3 sm:left-auto sm:bottom-5 sm:right-[78px] sm:w-[356px] max-h-[72vh] flex flex-col overflow-hidden rounded-3xl border border-[#245FFF]/35 bg-[#080D19] text-white shadow-2xl shadow-black/40 origin-bottom-right transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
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
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white"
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
                className={`max-w-[88%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                  msg.role === "user"
                    ? "rounded-br-sm bg-[#245FFF] text-white"
                    : "rounded-bl-sm border border-white/10 bg-[#101A2D] text-[#E6ECF8]"
                }`}
              >
                {msg.text}
              </div>

              {msg.products && msg.products.length > 0 && (
                <div className="mt-2 flex w-[88%] flex-col gap-1.5">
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

        {/* Pre-loaded quick question chips */}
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

      {/* Bottom-right floating bubble */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? "Close Blaze A.I assistant" : "Open Blaze A.I assistant"}
        className="pointer-events-auto group relative flex h-13 w-13 items-center justify-center rounded-full bg-gradient-to-br from-[#FF6538] to-[#245FFF] text-white shadow-xl shadow-[#080D19]/35 ring-2 ring-white/20 transition-transform duration-200 hover:scale-105 active:scale-95"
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
