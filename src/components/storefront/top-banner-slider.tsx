import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronLeft, ChevronRight, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export interface PromotionalBanner {
  id: string;
  badge_text: string | null;
  headline: string;
  subtext: string | null;
  cta_label: string | null;
  cta_link: string | null;
  bg_gradient: string;
  is_active: boolean;
  sort_order: number;
}

export const DEFAULT_PROMO_BANNERS: PromotionalBanner[] = [
  {
    id: "default-1",
    badge_text: "⚡ FAST CHARGE",
    headline: "POWER YOUR EVERYDAY — ULTRA FAST CHARGING TECH",
    subtext: "25W PD, 65W & 80W adaptive wall chargers",
    cta_label: "Shop Chargers",
    cta_link: "/shop/chargers",
    bg_gradient: "from-[#080D19] via-[#101A2D] to-[#245FFF]/35",
    is_active: true,
    sort_order: 0,
  },
  {
    id: "default-2",
    badge_text: "🔥 FREE SHIPPING",
    headline: "FREE NATIONWIDE SHIPPING ON ORDERS OVER ₹999",
    subtext: "Use Code: FREESHIP",
    cta_label: "Shop Now",
    cta_link: "/shop",
    bg_gradient: "from-[#080D19] via-[#1B1328] to-[#FF6538]/30",
    is_active: true,
    sort_order: 1,
  },
  {
    id: "default-3",
    badge_text: "🛡️ 5-CORE BUILD",
    headline: "100% AUTHENTIC 5-CORE FAST CHARGING CABLES",
    subtext: "Braided 4-in-1, Lightning & 65W USB-C PD",
    cta_label: "Explore Cables",
    cta_link: "/shop/cables",
    bg_gradient: "from-[#080D19] via-[#0F213D] to-[#4789FF]/30",
    is_active: true,
    sort_order: 2,
  },
];

interface DynamicTableClient {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (col: string, val: boolean) => {
        order: (col: string, opts: { ascending: boolean }) => Promise<{
          data: PromotionalBanner[] | null;
          error: unknown;
        }>;
      };
    };
  };
}

async function fetchActivePromotionalBanners(): Promise<PromotionalBanner[]> {
  try {
    const client = supabase as unknown as DynamicTableClient;
    const { data, error } = await client
      .from("promotional_banners")
      .select("id, badge_text, headline, subtext, cta_label, cta_link, bg_gradient, is_active, sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error || !data || data.length === 0) {
      return DEFAULT_PROMO_BANNERS;
    }
    return data;
  } catch {
    return DEFAULT_PROMO_BANNERS;
  }
}

export const promotionalBannersQueryOptions = queryOptions({
  queryKey: ["catalog", "promotional-banners"],
  queryFn: fetchActivePromotionalBanners,
  staleTime: 60_000,
});

function BannerCta({ label, link }: { label: string; link: string }) {
  const clean = link.trim();
  const ctaClass =
    "inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FF6538] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-[#FF8A54]";

  if (clean === "/shop/chargers") {
    return (
      <Link
        to="/shop/{-$category}"
        params={{ category: "chargers" }}
        search={{ q: "", sort: "featured" }}
        className={ctaClass}
      >
        {label} <ArrowRight className="h-3 w-3" aria-hidden="true" />
      </Link>
    );
  }

  if (clean === "/shop/cables") {
    return (
      <Link
        to="/shop/{-$category}"
        params={{ category: "cables" }}
        search={{ q: "", sort: "featured" }}
        className={ctaClass}
      >
        {label} <ArrowRight className="h-3 w-3" aria-hidden="true" />
      </Link>
    );
  }

  if (clean === "/shop" || clean === "/shop/") {
    return (
      <Link
        to="/shop/{-$category}"
        params={{}}
        search={{ q: "", sort: "featured" }}
        className={ctaClass}
      >
        {label} <ArrowRight className="h-3 w-3" aria-hidden="true" />
      </Link>
    );
  }

  return (
    <a href={clean || "/shop"} className={ctaClass}>
      {label} <ArrowRight className="h-3 w-3" aria-hidden="true" />
    </a>
  );
}

export function TopBannerSlider() {
  const { data } = useQuery(promotionalBannersQueryOptions);
  const slides = data && data.length > 0 ? data : DEFAULT_PROMO_BANNERS;

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const safeIndex = activeIndex % slides.length;
  const current = slides[safeIndex] ?? DEFAULT_PROMO_BANNERS[0];

  useEffect(() => {
    if (paused || dismissed || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused, dismissed, slides.length]);

  if (dismissed || !current) return null;

  function step(delta: number) {
    setActiveIndex((prev) => (prev + delta + slides.length) % slides.length);
  }

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Promotional announcements"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const start = touchStartX.current;
        const end = event.changedTouches[0]?.clientX;
        if (start !== null && typeof end === "number" && Math.abs(start - end) > 40) {
          step(start > end ? 1 : -1);
        }
        touchStartX.current = null;
      }}
      className={`relative w-full overflow-hidden border-b border-[#245FFF]/25 bg-gradient-to-r ${current.bg_gradient || "from-[#080D19] via-[#101A2D] to-[#245FFF]/35"} bg-[#080D19] text-white`}
    >
      <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-2 px-3 py-2 sm:px-5">
        {slides.length > 1 ? (
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label="Previous announcement"
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 transition hover:bg-white/15 hover:text-white sm:inline-flex"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : (
          <span className="hidden w-7 sm:block" />
        )}

        <div className="min-w-0 flex-1 overflow-hidden">
          <div
            className="flex transition-transform duration-500 ease-out"
            style={{ transform: `translateX(-${safeIndex * 100}%)` }}
          >
            {slides.map((slide) => (
              <div
                key={slide.id}
                className="flex w-full shrink-0 flex-wrap items-center justify-center gap-x-2.5 gap-y-1 px-1 text-center"
              >
                {slide.badge_text && (
                  <span className="rounded-full border border-[#4789FF]/40 bg-[#245FFF]/25 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#9FC5FF]">
                    {slide.badge_text}
                  </span>
                )}
                <span className="font-display text-xs font-semibold tracking-wide text-white sm:text-[13px]">
                  {slide.headline}
                </span>
                {slide.subtext && (
                  <span className="hidden text-xs text-white/70 md:inline">
                    · {slide.subtext}
                  </span>
                )}
                {slide.cta_label && (
                  <BannerCta label={slide.cta_label} link={slide.cta_link ?? "/shop"} />
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {slides.length > 1 && (
            <div className="hidden items-center gap-1 md:flex" aria-label="Slide indicators">
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  aria-label={`Show announcement ${idx + 1}`}
                  aria-current={idx === safeIndex ? "true" : undefined}
                  onClick={() => setActiveIndex(idx)}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === safeIndex ? "w-4 bg-[#FF6538]" : "w-1.5 bg-white/30 hover:bg-white/60"
                  }`}
                />
              ))}
            </div>
          )}

          {slides.length > 1 && (
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next announcement"
              className="hidden h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 transition hover:bg-white/15 hover:text-white sm:inline-flex"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss promotional banner"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
