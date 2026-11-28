import { useEffect, useRef, type RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowRight, ArrowUpRight, Zap } from "lucide-react";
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

function useStoryMotion(heroRef: RefObject<HTMLElement | null>, storyRef: RefObject<HTMLElement | null>, railRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    let active = true;
    let cleanup = () => {};

    void Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(([gsapModule, scrollModule]) => {
      if (!active) return;
      const { gsap } = gsapModule;
      const { ScrollTrigger } = scrollModule;
      gsap.registerPlugin(ScrollTrigger);
      const match = gsap.matchMedia();

      match.add("(prefers-reduced-motion: no-preference)", () => {
        const scope = gsap.context(() => {
          if (heroRef.current) {
            gsap.to(heroRef.current.querySelector(".hero-copy"), {
              y: -56,
              opacity: 0.18,
              ease: "none",
              scrollTrigger: { trigger: heroRef.current, start: "top top", end: "bottom top", scrub: true },
            });
            gsap.to(heroRef.current.querySelector(".hero-visual"), {
              scale: 0.94,
              y: 30,
              ease: "none",
              scrollTrigger: { trigger: heroRef.current, start: "top top", end: "bottom top", scrub: true },
            });
          }

          if (storyRef.current && window.matchMedia("(min-width: 900px)").matches) {
            const panels = Array.from(storyRef.current.querySelectorAll<HTMLElement>("[data-story-panel]"));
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
    }).catch(() => {
      // Motion is progressive enhancement; content remains fully available without it.
    });

    return () => {
      active = false;
      cleanup();
    };
  }, [heroRef, railRef, storyRef]);
}

function specLabel(value: ReturnType<typeof readSpec>, suffix = ""): string {
  if (typeof value === "number") return `${value}${suffix}`;
  if (typeof value === "string") return value;
  return "Not listed";
}

export function HomePage() {
  const { data: products } = useSuspenseQuery(productsQueryOptions);
  const { data: settings } = useSuspenseQuery(publicSettingsQueryOptions);
  const heroRef = useRef<HTMLElement | null>(null);
  const storyRef = useRef<HTMLElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  useStoryMotion(heroRef, storyRef, railRef);

  const chargers = products.filter((product) => productCategory(product) === "chargers");
  const cables = products.filter((product) => productCategory(product) === "cables");
  const featured = products.filter((product) => product.is_featured).slice(0, 4);
  const storyProducts = chargers.slice(0, 3);
  const heroProduct = chargers.find((product) => productImageUrl(product)) ?? products[0];
  const heroSetting = settings["hero"];
  const campaignSetting = settings["campaign"];
  const heroWords = settingText(heroSetting, "headline", "POWER YOUR EVERYDAY.").split(" ");
  const heroFirstLine = heroWords.slice(0, 2).join(" ");
  const heroSecondLine = heroWords.slice(2).join(" ");

  return (
    <main>
      <section ref={heroRef} className="hero-section" aria-labelledby="hero-title">
        <div className="hero-inner">
          <div className="hero-copy">
            <p className="eyebrow"><span className="eyebrow-line" /> Everyday charging, considered.</p>
            <h1 id="hero-title"><span>{heroFirstLine}</span><span>{heroSecondLine}</span></h1>
            <p className="hero-support">{settingText(heroSetting, "body", "Charging essentials designed to keep up with your everyday.")}</p>
            <div className="hero-actions">
              <Button asChild size="lg" className="hero-primary-action">
                <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>Explore the collection <ArrowUpRight aria-hidden="true" /></Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="hero-secondary-action">
                <Link to="/about">Discover AMBLAZE</Link>
              </Button>
            </div>
          </div>
          <div className="hero-visual" aria-label={heroProduct?.name ?? "AMBLAZE product photography"}>
            {heroProduct ? <ProductImage product={heroProduct} priority /> : <div className="hero-image-empty">Product photography loading</div>}
            <div className="hero-visual-meta">
              <span>01 — EVERYDAY POWER</span>
              <span>{heroProduct ? formatPrice(heroProduct.price_inr) : "AMBLAZE"}</span>
            </div>
            <span className="hero-stamp"><Zap aria-hidden="true" /> POWER, IN YOUR PACE</span>
          </div>
          <a className="hero-scroll-cue" href="#brand-intro">
            <span>Scroll to explore</span><ArrowDown aria-hidden="true" />
          </a>
          <div className="hero-index" aria-hidden="true">A / 01</div>
        </div>
      </section>

      <section id="brand-intro" className="brand-intro-section">
        <div className="brand-intro-mark">A<span>/</span></div>
        <div className="brand-intro-copy">
          <p className="eyebrow eyebrow--light">AMBLAZE / Everyday essentials</p>
          <h2>POWER THAT<br />MOVES WITH YOU.</h2>
          <p>One less thing to think about. Charging essentials made for the rhythm of real life — at your desk, in your bag, and everywhere in between.</p>
          <Link to="/about" className="text-link text-link--light">The AMBLAZE point of view <ArrowRight aria-hidden="true" /></Link>
        </div>
        <div className="brand-intro-aside">
          <span className="brand-intro-rule" />
          <p>GOOD POWER<br />SHOULD FEEL<br />EFFORTLESS.</p>
          <span>DESIGNED FOR THE DAILY</span>
        </div>
      </section>

      <section className="category-section" aria-labelledby="category-title">
        <div className="section-heading category-heading">
          <div>
            <p className="eyebrow">Find your everyday power</p>
            <h2 id="category-title">Choose your<br />connection.</h2>
          </div>
          <span className="section-index">01 / 02</span>
        </div>
        <div className="category-panels">
          <Link to="/shop/{-$category}" params={{ category: "chargers" }} search={{ q: "", sort: "featured" }} className="category-panel category-panel--charger">
            <span className="category-number">01</span>
            <div className="category-panel-copy">
              <p>CHARGERS</p>
              <h3>Find your<br />charging match.</h3>
              <span className="category-discover">Explore chargers <ArrowUpRight aria-hidden="true" /></span>
            </div>
            <div className="category-panel-product">{chargers[1] && <ProductImage product={chargers[1]} />}</div>
          </Link>
          <Link to="/shop/{-$category}" params={{ category: "cables" }} search={{ q: "", sort: "featured" }} className="category-panel category-panel--cable">
            <span className="category-number">02</span>
            <div className="category-panel-copy">
              <p>CABLES</p>
              <h3>Every connection<br />matters.</h3>
              <span className="category-discover">Explore cables <ArrowUpRight aria-hidden="true" /></span>
            </div>
            <div className="category-panel-product">{cables[0] && <ProductImage product={cables[0]} />}</div>
          </Link>
        </div>
      </section>

      <section className="featured-section" aria-labelledby="featured-title">
        <div className="section-heading featured-heading">
          <div>
            <p className="eyebrow">The essentials, in focus</p>
            <h2 id="featured-title">Everyday upgrades.</h2>
          </div>
          <ShopLink>View all products <ArrowRight aria-hidden="true" /></ShopLink>
        </div>
        <ProductGrid products={featured} emptyMessage="The featured range is being prepared." />
      </section>

      <section ref={storyRef} className="charger-story-section" aria-labelledby="story-title">
        <div className="story-section-heading">
          <p className="eyebrow eyebrow--light">A closer look / Chargers</p>
          <h2 id="story-title">POWER THAT<br />KEEPS UP.</h2>
          <p>Move through the range by the details that matter: listed output, connection, and the charger that fits your day.</p>
        </div>
        <div className="story-stage">
          {storyProducts.map((product, index) => {
            const wattage = readSpec(product.specifications, "wattage_w");
            const current = readSpec(product.specifications, "output_current_a");
            return (
              <article className="story-panel" data-story-panel key={product.id}>
                <div className="story-product-image"><ProductImage product={product} /></div>
                <div className="story-product-copy">
                  <span className="story-step">0{index + 1} / 03</span>
                  <p className="eyebrow eyebrow--light">{product.name}</p>
                  <h3>{typeof wattage === "number" ? `${wattage} W` : "Adaptive"}<br />{typeof current === "number" ? `${current} A` : "fast charging"}</h3>
                  <p className="story-product-desc">{product.description}</p>
                  <Button
                    asChild
                    variant="outline"
                    className="h-12 px-8 rounded-full border-white/20 text-white hover:bg-white/10 transition-all"
                  >
                    <Link to="/product/$slug" params={{ slug: product.slug }}>Explore this charger <ArrowRight aria-hidden="true" /></Link>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
        {storyProducts.length === 0 && <p className="story-empty">Charger stories will appear when products are available.</p>}
      </section>

      <section className="comparison-section" aria-labelledby="comparison-title">
        <div className="section-heading comparison-heading">
          <div>
            <p className="eyebrow">Know what you’re choosing</p>
            <h2 id="comparison-title">Compare the<br />charger details.</h2>
          </div>
          <p>Specifications shown here come from the supplied listings. Check your device’s charging requirements before choosing.</p>
        </div>
        <div className="comparison-table-wrap">
          <table className="comparison-table">
            <thead><tr><th scope="col">Charger</th><th scope="col">Listed output</th><th scope="col">Output current</th><th scope="col">Connection</th><th scope="col"><span className="sr-only">Product link</span></th></tr></thead>
            <tbody>
              {chargers.map((product) => (
                <tr key={product.id}>
                  <th scope="row"><Link to="/product/$slug" params={{ slug: product.slug }}>{product.name}</Link></th>
                  <td>{specLabel(readSpec(product.specifications, "wattage_w"), " W")}</td>
                  <td>{specLabel(readSpec(product.specifications, "output_current_a"), " A")}</td>
                  <td>{formatPorts(readSpec(product.specifications, "ports"))}</td>
                  <td><Link to="/product/$slug" params={{ slug: product.slug }} className="table-arrow" aria-label={`View ${product.name}`}><ArrowUpRight aria-hidden="true" /></Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cable-story-section" aria-labelledby="cable-story-title">
        <div className="cable-story-intro">
          <p className="eyebrow">The connection is the point</p>
          <h2 id="cable-story-title">CABLES, MADE<br />FOR THE EVERYDAY.</h2>
          <p>Length, connector, and how you carry it. Start with the detail that matters to your setup.</p>
          <ShopLink category="cables">Explore every cable <ArrowRight aria-hidden="true" /></ShopLink>
        </div>
        <div className="cable-rail-window">
          <div ref={railRef} className="cable-rail">
            {cables.map((product, index) => (
              <Link key={product.id} to="/product/$slug" params={{ slug: product.slug }} className="cable-rail-item">
                <div className="cable-rail-image"><ProductImage product={product} /></div>
                <div className="cable-rail-info">
                  <span>0{index + 1} / 04</span>
                  <strong>{product.name}</strong>
                  <span>{formatPrice(product.price_inr)} <ArrowUpRight aria-hidden="true" /></span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="campaign-section">
        <div className="campaign-copy">
          <p className="eyebrow eyebrow--light">Everyday, uninterrupted</p>
          <h2>{settingText(campaignSetting, "headline", "YOUR DAY DOESN'T WAIT.")}<br />{settingText(campaignSetting, "subhead", "WHY SHOULD YOUR CHARGER?")}</h2>
          <p>Pick the essentials that make sense for your devices and the way you move.</p>
          <Button
            asChild
            className="h-12 px-8 rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white font-medium shadow-lg shadow-[#FF6538]/20 transition-all"
          >
            <ShopLink>Shop the collection <ArrowRight aria-hidden="true" /></ShopLink>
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
          <h2>YOUR POWER<br />ESSENTIALS,<br />YOUR WAY.</h2>
          <p>Choose a charger and cable that match your device’s connector and charging requirements. Compatibility is not assumed.</p>
          <div className="setup-actions">
            <Button asChild size="lg"><Link to="/shop/{-$category}" params={{ category: "chargers" }} search={{ q: "", sort: "featured" }}>Shop chargers <ArrowRight aria-hidden="true" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link to="/shop/{-$category}" params={{ category: "cables" }} search={{ q: "", sort: "featured" }}>Shop cables</Link></Button>
          </div>
        </div>
        <div className="setup-products">
          {chargers[1] && <div className="setup-item setup-item--charger"><ProductImage product={chargers[1]} /><span>01 / CHARGER</span></div>}
          {cables[1] && <div className="setup-item setup-item--cable"><ProductImage product={cables[1]} /><span>02 / CABLE</span></div>}
          <span className="setup-cross" aria-hidden="true">+</span>
        </div>
      </section>

      <section className="final-cta-section">
        <p className="eyebrow eyebrow--light">AMBLAZE / everyday power</p>
        <h2>STAY CHARGED.<br /><span>STAY IN MOTION.</span></h2>
        <Button
          asChild
          className="h-12 px-8 rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white font-medium shadow-lg shadow-[#FF6538]/20 transition-all"
        >
          <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>Shop all products <ArrowRight aria-hidden="true" /></Link>
        </Button>
        <span className="final-cta-mark" aria-hidden="true">A.</span>
      </section>
    </main>
  );
}

function formatPorts(value: ReturnType<typeof readSpec>): string {
  return Array.isArray(value) ? value.map(String).join(" + ") : "Not listed";
}

function productImageUrl(product: CatalogProduct): boolean {
  return product.product_images.some((image) => Boolean(image.image_url));
}
