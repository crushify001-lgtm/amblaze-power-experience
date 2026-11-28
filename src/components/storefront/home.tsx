import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Tag,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatPrice,
  productCategory,
  productsQueryOptions,
  publicSettingsQueryOptions,
  readSpec,
  settingText,
} from "@/lib/catalog";
import type { CatalogProduct } from "@/lib/catalog";
import { ProductGrid, ProductImage } from "./product";
import { ShopLink } from "./chrome";

interface HeroSlide {
  id: string;
  eyebrow: string;
  headline: string;
  highlight: string;
  description: string;
  couponCode?: string;
  couponNote?: string;
  ctaLabel: string;
  ctaType: "product" | "category" | "all";
  ctaTarget?: string;
  specPills: string[];
  accentBg: string;
  product: CatalogProduct | undefined;
}

function useStoryMotion(
  storyRef: RefObject<HTMLElement | null>,
  railRef: RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    let active = true;
    let cleanup = () => {};

    void Promise.all([import("gsap"), import("gsap/ScrollTrigger")])
      .then(([gsapModule, scrollModule]) => {
        if (!active) return;
        const { gsap } = gsapModule;
        const { ScrollTrigger } = scrollModule;
        gsap.registerPlugin(ScrollTrigger);
        const match = gsap.matchMedia();

        match.add("(prefers-reduced-motion: no-preference)", () => {
          const scope = gsap.context(() => {
            if (storyRef.current && window.matchMedia("(min-width: 900px)").matches) {
              const panels = Array.from(
                storyRef.current.querySelectorAll<HTMLElement>("[data-story-panel]"),
              );
              if (panels.length > 1) {
                gsap.set(panels.slice(1), { autoAlpha: 0, y: 24 });
                const timeline = gsap.timeline({
                  scrollTrigger: {
                    trigger: storyRef.current,
                    start: "top top",
                    end: `+=${panels.length * 620}`,
                    pin: true,
                    scrub: 0.8,
                    invalidateOnRefresh: true,
                  },
                });
                panels.slice(1).forEach((panel, index) => {
                  const previous = panels[index];
                  if (!previous) return;
                  timeline.to(previous, { autoAlpha: 0, y: -22, duration: 0.5 }, index + 0.5);
                  timeline.to(panel, { autoAlpha: 1, y: 0, duration: 0.5 }, index + 0.5);
                });
              }
            }

            if (railRef.current && window.matchMedia("(min-width: 900px)").matches) {
              const rail = railRef.current;
              const railContainer = rail.parentElement;
              const distance = () => Math.max(0, rail.scrollWidth - (railContainer?.clientWidth ?? 0));
              if (distance() > 0) {
                gsap.to(rail, {
                  x: () => -distance(),
                  ease: "none",
                  scrollTrigger: {
                    trigger: railContainer ?? rail,
                    start: "top top",
                    end: () => `+=${distance()}`,
                    scrub: 0.8,
                    pin: true,
                    invalidateOnRefresh: true,
                  },
                });
              }
            }
          });
          return () => scope.revert();
        });

        cleanup = () => match.revert();
      })
      .catch(() => {
        // Motion is progressive enhancement.
      });

    return () => {
      active = false;
      cleanup();
    };
  }, [railRef, storyRef]);
}

function specLabel(value: ReturnType<typeof readSpec>, suffix = ""): string {
  if (typeof value === "number") return `${value}${suffix}`;
  if (typeof value === "string") return value;
  return "Not listed";
}

function HeroSlideCta({ slide }: { slide: HeroSlide }) {
  const btnClass =
    "h-12 px-7 rounded-full bg-[#080D19] hover:bg-[#FF6538] text-white font-semibold shadow-lg shadow-[#080D19]/15 transition-all";

  if (slide.ctaType === "product" && slide.ctaTarget) {
    return (
      <Button asChild size="lg" className={btnClass}>
        <Link to="/product/$slug" params={{ slug: slide.ctaTarget }}>
          {slide.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </Button>
    );
  }

  if (slide.ctaType === "category" && slide.ctaTarget) {
    return (
      <Button asChild size="lg" className={btnClass}>
        <Link
          to="/shop/{-$category}"
          params={{ category: slide.ctaTarget }}
          search={{ q: "", sort: "featured" }}
        >
          {slide.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </Button>
    );
  }

  return (
    <Button asChild size="lg" className={btnClass}>
      <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
        {slide.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </Button>
  );
}

function StudioHeroCarousel({
  chargers,
  cables,
}: {
  chargers: CatalogProduct[];
  cables: CatalogProduct[];
}) {
  const charger80w =
    chargers.find((p) => p.slug === "charger-80w" || p.name.includes("80")) ?? chargers[0];
  const cable4in1 =
    cables.find((p) => p.slug === "cable-4-in-1" || p.name.includes("4-in-1")) ?? cables[0];
  const charger65w =
    chargers.find((p) => p.slug === "charger-65w" || p.name.includes("65")) ?? chargers[1] ?? chargers[0];

  const slides: HeroSlide[] = useMemo(
    () => [
      {
        id: "hero-80w",
        eyebrow: "FLAGSHIP FAST CHARGING",
        headline: "Unlock Everyday",
        highlight: "Speed.",
        description:
          "80W Adaptive Fast Charging Wall Charger with detachable 3A cable—engineered for rapid top-ups at home, work, or college.",
        couponCode: "AMBLAZE10",
        couponNote: "10% OFF Launch Offer",
        ctaLabel: "Shop 80W Charger",
        ctaType: charger80w ? "product" : "category",
        ctaTarget: charger80w ? charger80w.slug : "chargers",
        specPills: ["80W Output", "3A Fast Charge", "Detachable Cable"],
        accentBg: "from-[#F4F4F6] via-[#EEF2F9] to-[#E4ECF8]",
        product: charger80w,
      },
      {
        id: "hero-4in1",
        eyebrow: "ONE CABLE FOR EVERY DEVICE",
        headline: "Zero Cable",
        highlight: "Clutter.",
        description:
          "1m Braided 5-Core 4-in-1 Fast Charging Data Cable with Type-C to C, Lightning, and USB-A connectors built for daily carry.",
        couponCode: "FREESHIP",
        couponNote: "Free Shipping Over ₹999",
        ctaLabel: "Explore Cables",
        ctaType: "category",
        ctaTarget: "cables",
        specPills: ["5-Core Build", "Braided 1m", "4-in-1 Multi"],
        accentBg: "from-[#F5F4F2] via-[#F2F3F7] to-[#E8EDF5]",
        product: cable4in1,
      },
      {
        id: "hero-65w",
        eyebrow: "HIGH-CURRENT EVERYDAY POWER",
        headline: "Pocket Power.",
        highlight: "65W Fast.",
        description:
          "65W Adaptive Fast Charging 5.4A Wall Charger with detachable cable—compact form factor, dependable everyday output.",
        ctaLabel: "Shop Collection",
        ctaType: "all",
        specPills: ["65W Output", "5.4A Current", "Verified Listing"],
        accentBg: "from-[#F4F5F7] via-[#EDF1F8] to-[#E6ECF7]",
        product: charger65w,
      },
    ],
    [charger80w, cable4in1, charger65w],
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const safeIndex = activeIndex % slides.length;

  useEffect(() => {
    if (paused || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  function step(delta: number) {
    setActiveIndex((prev) => (prev + delta + slides.length) % slides.length);
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="AMBLAZE featured highlights"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const start = touchStartX.current;
        const end = event.changedTouches[0]?.clientX;
        if (start !== null && typeof end === "number" && Math.abs(start - end) > 44) {
          step(start > end ? 1 : -1);
        }
        touchStartX.current = null;
      }}
      className="relative w-full overflow-hidden border-b border-slate-200/80 bg-[#F4F4F6]"
    >
      <div
        className="flex transition-transform duration-500 ease-out"
        style={{ transform: `translateX(-${safeIndex * 100}%)` }}
      >
        {slides.map((slide) => (
          <div
            key={slide.id}
            className={`w-full shrink-0 bg-gradient-to-br ${slide.accentBg}`}
          >
            <div className="mx-auto grid min-h-[440px] max-w-[1320px] grid-cols-1 items-center gap-8 px-6 py-10 sm:px-14 md:min-h-[520px] md:grid-cols-12 md:py-12">
              <div className="space-y-5 md:col-span-6 lg:col-span-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#245FFF]/20 bg-white/90 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#245FFF] shadow-xs">
                  <Zap className="h-3.5 w-3.5 text-[#FF6538]" aria-hidden="true" />
                  {slide.eyebrow}
                </div>

                <h1 className="font-display text-4xl font-bold leading-[1.02] tracking-tight text-[#080D19] sm:text-5xl lg:text-6xl">
                  {slide.headline}{" "}
                  <span className="text-[#FF6538]">{slide.highlight}</span>
                </h1>

                <p className="max-w-lg text-sm leading-relaxed text-slate-600 sm:text-base">
                  {slide.description}
                </p>

                {slide.couponCode && (
                  <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-[#FF6538]/25 bg-white/95 px-3.5 py-2 text-xs shadow-xs">
                    <Tag className="h-3.5 w-3.5 text-[#FF6538]" aria-hidden="true" />
                    <span className="font-medium text-slate-600">{slide.couponNote}:</span>
                    <span className="rounded bg-[#080D19] px-2 py-0.5 font-mono font-bold tracking-wider text-white">
                      {slide.couponCode}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <HeroSlideCta slide={slide} />
                  <Button
                    asChild
                    variant="outline"
                    size="lg"
                    className="h-12 rounded-full border-slate-300 bg-white/80 px-6 text-[#080D19] hover:bg-white"
                  >
                    <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
                      View All
                    </Link>
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {slide.specPills.map((pill) => (
                    <span
                      key={pill}
                      className="rounded-full bg-white/85 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/80"
                    >
                      {pill}
                    </span>
                  ))}
                </div>
              </div>

              <div className="relative flex items-center justify-center md:col-span-6 lg:col-span-6">
                <div className="relative w-full max-w-[430px] rounded-3xl border border-white/80 bg-white/95 p-6 shadow-xl shadow-slate-900/5">
                  {slide.product ? (
                    <Link
                      to="/product/$slug"
                      params={{ slug: slide.product.slug }}
                      className="block"
                      aria-label={`View ${slide.product.name}`}
                    >
                      <ProductImage product={slide.product} priority={slide.id === "hero-80w"} />
                    </Link>
                  ) : (
                    <div className="flex aspect-square items-center justify-center rounded-2xl bg-slate-100 text-sm text-slate-400">
                      Studio product photography
                    </div>
                  )}
                  {slide.product && (
                    <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                      <span className="truncate text-xs font-semibold text-slate-700">
                        {slide.product.name}
                      </span>
                      <strong className="shrink-0 font-display text-base text-[#080D19]">
                        {formatPrice(slide.product.price_inr)}
                      </strong>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Floating circular Prev / Next arrows */}
      <button
        type="button"
        onClick={() => step(-1)}
        aria-label="Previous hero slide"
        className="absolute left-3 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/90 text-[#080D19] shadow-md backdrop-blur-sm transition hover:bg-[#080D19] hover:text-white sm:inline-flex md:left-4"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={() => step(1)}
        aria-label="Next hero slide"
        className="absolute right-3 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/90 text-[#080D19] shadow-md backdrop-blur-sm transition hover:bg-[#080D19] hover:text-white sm:inline-flex md:right-4"
      >
        <ChevronRight className="h-5 w-5" aria-hidden="true" />
      </button>

      {/* Bottom pagination dots */}
      <div
        className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white/85 px-3 py-1.5 shadow-sm backdrop-blur-sm"
        aria-label="Hero slide pagination"
      >
        {slides.map((slide, idx) => (
          <button
            key={slide.id}
            type="button"
            aria-label={`Go to slide ${idx + 1}`}
            aria-current={idx === safeIndex ? "true" : undefined}
            onClick={() => setActiveIndex(idx)}
            className={`h-2 rounded-full transition-all ${
              idx === safeIndex ? "w-6 bg-[#FF6538]" : "w-2 bg-slate-300 hover:bg-slate-500"
            }`}
          />
        ))}
      </div>
    </section>
  );
}

export function HomePage() {
  const { data: products } = useSuspenseQuery(productsQueryOptions);
  const { data: settings } = useSuspenseQuery(publicSettingsQueryOptions);
  const storyRef = useRef<HTMLElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  useStoryMotion(storyRef, railRef);

  const chargers = products.filter((product) => productCategory(product) === "chargers");
  const cables = products.filter((product) => productCategory(product) === "cables");
  const featured = products.filter((product) => product.is_featured).slice(0, 4);
  const fallbackFeatured = featured.length > 0 ? featured : products.slice(0, 4);
  const storyProducts = chargers.slice(0, 3);
  const campaignSetting = settings["campaign"];

  return (
    <main>
      <StudioHeroCarousel chargers={chargers} cables={cables} />

      <section className="category-section" aria-labelledby="category-title">
        <div className="section-heading category-heading">
          <div>
            <p className="eyebrow">Find your everyday power</p>
            <h2 id="category-title">
              Choose your
              <br />
              connection.
            </h2>
          </div>
          <span className="section-index">01 / 02</span>
        </div>
        <div className="category-panels">
          <Link
            to="/shop/{-$category}"
            params={{ category: "chargers" }}
            search={{ q: "", sort: "featured" }}
            className="category-panel category-panel--charger"
          >
            <span className="category-number">01</span>
            <div className="category-panel-copy">
              <p>CHARGERS</p>
              <h3>
                Find your
                <br />
                charging match.
              </h3>
              <span className="category-discover">
                Explore chargers <ArrowUpRight aria-hidden="true" />
              </span>
            </div>
            <div className="category-panel-product">
              {chargers[1] && <ProductImage product={chargers[1]} />}
            </div>
          </Link>
          <Link
            to="/shop/{-$category}"
            params={{ category: "cables" }}
            search={{ q: "", sort: "featured" }}
            className="category-panel category-panel--cable"
          >
            <span className="category-number">02</span>
            <div className="category-panel-copy">
              <p>CABLES</p>
              <h3>
                Every connection
                <br />
                matters.
              </h3>
              <span className="category-discover">
                Explore cables <ArrowUpRight aria-hidden="true" />
              </span>
            </div>
            <div className="category-panel-product">
              {cables[0] && <ProductImage product={cables[0]} />}
            </div>
          </Link>
        </div>
      </section>

      <section className="featured-section" aria-labelledby="featured-title">
        <div className="section-heading featured-heading">
          <div>
            <p className="eyebrow">The essentials, in focus</p>
            <h2 id="featured-title">Everyday upgrades.</h2>
          </div>
          <ShopLink>
            View all products <ArrowRight aria-hidden="true" />
          </ShopLink>
        </div>
        <ProductGrid
          products={fallbackFeatured}
          emptyMessage="The featured range is being prepared."
        />
      </section>

      <section ref={storyRef} className="charger-story-section" aria-labelledby="story-title">
        <div className="story-section-heading">
          <p className="eyebrow eyebrow--light">A closer look / Chargers</p>
          <h2 id="story-title">
            POWER THAT
            <br />
            KEEPS UP.
          </h2>
          <p>
            Move through the range by the details that matter: listed output, connection, and the
            charger that fits your day.
          </p>
        </div>
        <div className="story-stage">
          {storyProducts.map((product, index) => {
            const wattage = readSpec(product.specifications, "wattage_w");
            const current = readSpec(product.specifications, "output_current_a");
            return (
              <article className="story-panel" data-story-panel key={product.id}>
                <div className="story-product-image">
                  <ProductImage product={product} />
                </div>
                <div className="story-product-copy">
                  <span className="story-step">0{index + 1} / 03</span>
                  <p className="eyebrow eyebrow--light">{product.name}</p>
                  <h3>
                    {typeof wattage === "number" ? `${wattage} W` : "Adaptive"}
                    <br />
                    {typeof current === "number" ? `${current} A` : "fast charging"}
                  </h3>
                  <p className="story-product-desc">{product.description}</p>
                  <Button
                    asChild
                    variant="outline"
                    className="h-12 px-8 rounded-full border-white/20 text-white hover:bg-white/10 transition-all"
                  >
                    <Link to="/product/$slug" params={{ slug: product.slug }}>
                      Explore this charger <ArrowRight aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
        {storyProducts.length === 0 && (
          <p className="story-empty">Charger stories will appear when products are available.</p>
        )}
      </section>

      <section className="comparison-section" aria-labelledby="comparison-title">
        <div className="section-heading comparison-heading">
          <div>
            <p className="eyebrow">Know what you’re choosing</p>
            <h2 id="comparison-title">
              Compare the
              <br />
              charger details.
            </h2>
          </div>
          <p>
            Specifications shown here come from the supplied listings. Check your device’s charging
            requirements before choosing.
          </p>
        </div>
        <div className="comparison-table-wrap">
          <table className="comparison-table">
            <thead>
              <tr>
                <th scope="col">Charger</th>
                <th scope="col">Listed output</th>
                <th scope="col">Output current</th>
                <th scope="col">Connection</th>
                <th scope="col">
                  <span className="sr-only">Product link</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {chargers.map((product) => (
                <tr key={product.id}>
                  <th scope="row">
                    <Link to="/product/$slug" params={{ slug: product.slug }}>
                      {product.name}
                    </Link>
                  </th>
                  <td>{specLabel(readSpec(product.specifications, "wattage_w"), " W")}</td>
                  <td>{specLabel(readSpec(product.specifications, "output_current_a"), " A")}</td>
                  <td>{formatPorts(readSpec(product.specifications, "ports"))}</td>
                  <td>
                    <Link
                      to="/product/$slug"
                      params={{ slug: product.slug }}
                      className="table-arrow"
                      aria-label={`View ${product.name}`}
                    >
                      <ArrowUpRight aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cable-story-section" aria-labelledby="cable-story-title">
        <div className="cable-story-intro">
          <p className="eyebrow">The connection is the point</p>
          <h2 id="cable-story-title">
            CABLES, MADE
            <br />
            FOR THE EVERYDAY.
          </h2>
          <p>
            Length, connector, and how you carry it. Start with the detail that matters to your
            setup.
          </p>
          <ShopLink category="cables">
            Explore every cable <ArrowRight aria-hidden="true" />
          </ShopLink>
        </div>
        <div className="cable-rail-window">
          <div ref={railRef} className="cable-rail">
            {cables.map((product, index) => (
              <Link
                key={product.id}
                to="/product/$slug"
                params={{ slug: product.slug }}
                className="cable-rail-item"
              >
                <div className="cable-rail-image">
                  <ProductImage product={product} />
                </div>
                <div className="cable-rail-info">
                  <span>0{index + 1} / 04</span>
                  <strong>{product.name}</strong>
                  <span>
                    {formatPrice(product.price_inr)} <ArrowUpRight aria-hidden="true" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="campaign-section">
        <div className="campaign-copy">
          <p className="eyebrow eyebrow--light">Everyday, uninterrupted</p>
          <h2>
            {settingText(campaignSetting, "headline", "YOUR DAY DOESN'T WAIT.")}
            <br />
            {settingText(campaignSetting, "subhead", "WHY SHOULD YOUR CHARGER?")}
          </h2>
          <p>Pick the essentials that make sense for your devices and the way you move.</p>
          <Button
            asChild
            className="h-12 px-8 rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white font-medium shadow-lg shadow-[#FF6538]/20 transition-all"
          >
            <ShopLink>
              Shop the collection <ArrowRight aria-hidden="true" />
            </ShopLink>
          </Button>
        </div>
        <div className="campaign-visual">
          {chargers[2] && <ProductImage product={chargers[2]} />}
          <span>POWER / EVERYWHERE</span>
        </div>
      </section>

      <section className="complete-setup-section">
        <div className="setup-copy">
          <p className="eyebrow">Complete your setup</p>
          <h2>
            YOUR POWER
            <br />
            ESSENTIALS,
            <br />
            YOUR WAY.
          </h2>
          <p>
            Choose a charger and cable that match your device’s connector and charging requirements.
            Compatibility is not assumed.
          </p>
          <div className="setup-actions">
            <Button asChild size="lg">
              <Link
                to="/shop/{-$category}"
                params={{ category: "chargers" }}
                search={{ q: "", sort: "featured" }}
              >
                Shop chargers <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link
                to="/shop/{-$category}"
                params={{ category: "cables" }}
                search={{ q: "", sort: "featured" }}
              >
                Shop cables
              </Link>
            </Button>
          </div>
        </div>
        <div className="setup-products">
          {chargers[1] && (
            <div className="setup-item setup-item--charger">
              <ProductImage product={chargers[1]} />
              <span>01 / CHARGER</span>
            </div>
          )}
          {cables[1] && (
            <div className="setup-item setup-item--cable">
              <ProductImage product={cables[1]} />
              <span>02 / CABLE</span>
            </div>
          )}
          <span className="setup-cross" aria-hidden="true">
            +
          </span>
        </div>
      </section>

      <section className="final-cta-section">
        <p className="eyebrow eyebrow--light">AMBLAZE / everyday power</p>
        <h2>
          STAY CHARGED.
          <br />
          <span>STAY IN MOTION.</span>
        </h2>
        <Button
          asChild
          className="h-12 px-8 rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white font-medium shadow-lg shadow-[#FF6538]/20 transition-all"
        >
          <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
            Shop all products <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        <span className="final-cta-mark" aria-hidden="true">
          A.
        </span>
      </section>
    </main>
  );
}

function formatPorts(value: ReturnType<typeof readSpec>): string {
  return Array.isArray(value) ? value.map(String).join(" + ") : "Not listed";
}
