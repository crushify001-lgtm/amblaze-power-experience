import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownRight,
  ArrowRight,
  Minus,
  Plus,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice, productImage, productsQueryOptions } from "@/lib/catalog";
import { useAuth, useCart } from "./app-context";
import { TopBannerSlider } from "./top-banner-slider";
import { BlazeAI } from "./blaze-ai";

const SHOP_SEARCH_DEFAULTS = { q: "", sort: "featured" };
const SUPER_ADMIN_EMAIL = "pokemoncollector288@gmail.com";
const QUICK_SEARCH_PILLS = ["80W", "65W", "25W PD", "4-in-1", "Lightning"] as const;

function ShopLink({
  category,
  children,
  className,
  onClick,
}: {
  category?: string;
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <Link
      to="/shop/{-$category}"
      params={category ? { category } : {}}
      search={SHOP_SEARCH_DEFAULTS}
      className={className ?? "nav-link"}
      {...(onClick ? { onClick } : {})}
    >
      {children}
    </Link>
  );
}

function HeaderInlineSearch() {
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const productsQuery = useQuery(productsQueryOptions);

  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const list = productsQuery.data ?? [];
    if (!needle) return list.slice(0, 4);
    return list
      .filter((product) =>
        `${product.name} ${JSON.stringify(product.specifications)}`.toLocaleLowerCase().includes(needle),
      )
      .slice(0, 5);
  }, [productsQuery.data, query]);

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setFocused(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  return (
    <div ref={containerRef} className="relative hidden lg:block lg:w-72 xl:w-80">
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onFocus={() => setFocused(true)}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search 80W, 65W, 4-in-1..."
          aria-label="Search AMBLAZE products"
          className="h-9 w-full rounded-full border border-slate-200 bg-slate-100/80 pl-9 pr-4 text-xs text-[#080D19] placeholder:text-slate-400 outline-none transition focus:border-[#245FFF]/50 focus:bg-white focus:ring-2 focus:ring-[#245FFF]/15"
        />
      </div>

      {focused && (
        <div className="absolute right-0 top-11 z-50 w-96 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
            {QUICK_SEARCH_PILLS.map((pill) => (
              <button
                key={pill}
                type="button"
                onClick={() => setQuery(pill)}
                className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-[#080D19] hover:text-white"
              >
                {pill}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            {matches.map((product) => (
              <Link
                key={product.id}
                to="/product/$slug"
                params={{ slug: product.slug }}
                onClick={() => {
                  setFocused(false);
                  setQuery("");
                }}
                className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-xs transition hover:bg-slate-50"
              >
                <span className="truncate font-semibold text-[#080D19]">{product.name}</span>
                <span className="shrink-0 font-bold text-[#245FFF]">
                  {formatPrice(product.price_inr)}
                </span>
              </Link>
            ))}
            {query && matches.length === 0 && (
              <p className="px-2 py-3 text-center text-xs text-slate-500">
                No products match “{query}”.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SearchOverlay({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const productsQuery = useQuery(productsQueryOptions);
  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return (productsQuery.data ?? []).slice(0, 4);
    return (productsQuery.data ?? [])
      .filter((product) =>
        `${product.name} ${JSON.stringify(product.specifications)}`.toLocaleLowerCase().includes(needle),
      )
      .slice(0, 5);
  }, [productsQuery.data, query]);

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="search-dialog">
        <DialogHeader>
          <DialogTitle>Find your next essential</DialogTitle>
          <DialogDescription>Search product names, wattage, or connectors.</DialogDescription>
        </DialogHeader>
        <div className="search-field-wrap">
          <Search aria-hidden="true" />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try 80W, 65W, or USB-C"
            aria-label="Search products"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_SEARCH_PILLS.map((pill) => (
            <button
              key={pill}
              type="button"
              onClick={() => setQuery(pill)}
              className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-[#080D19] hover:text-white"
            >
              {pill}
            </button>
          ))}
        </div>
        <div className="search-results" aria-live="polite">
          {matches.map((product) => (
            <Link
              key={product.id}
              to="/product/$slug"
              params={{ slug: product.slug }}
              onClick={() => onOpenChange(false)}
              className="search-result"
            >
              <span className="search-result-name">{product.name}</span>
              <span>{formatPrice(product.price_inr)}</span>
              <ArrowRight aria-hidden="true" />
            </Link>
          ))}
          {query && matches.length === 0 && (
            <p className="empty-inline">No products match “{query}”. Try a connector or wattage.</p>
          )}
        </div>
        <ShopLink className="search-all-link" onClick={() => onOpenChange(false)}>
          Browse all products <ArrowRight aria-hidden="true" />
        </ShopLink>
      </DialogContent>
    </Dialog>
  );
}

function CartDrawer() {
  const { items, isCartOpen, setCartOpen, remove, setQuantity } = useCart();
  const productsQuery = useQuery(productsQueryOptions);
  const products = productsQuery.data ?? [];
  const subtotal = items.reduce((sum, item) => {
    const product = products.find((candidate) => candidate.slug === item.slug);
    return sum + (product?.price_inr ?? 0) * item.quantity;
  }, 0);

  return (
    <Sheet open={isCartOpen} onOpenChange={setCartOpen}>
      <SheetContent side="right" className="cart-drawer">
        <SheetHeader>
          <SheetTitle>
            Your bag{" "}
            <span className="drawer-count">{items.reduce((sum, item) => sum + item.quantity, 0)}</span>
          </SheetTitle>
          <SheetDescription>Everyday power, gathered in one place.</SheetDescription>
        </SheetHeader>
        <div className="drawer-items">
          {items.length === 0 && <p className="empty-inline">Your bag is ready for its first essential.</p>}
          {items.map((item) => {
            const product = products.find((candidate) => candidate.slug === item.slug);
            if (!product) return null;
            const image = productImage(product);
            return (
              <div className="drawer-item" key={item.slug}>
                <div className="drawer-item-image">
                  {image ? (
                    <img
                      src={image}
                      alt={product.product_images.find((entry) => entry.image_url)?.alt_text ?? product.name}
                    />
                  ) : (
                    <Sparkles aria-hidden="true" />
                  )}
                </div>
                <div className="drawer-item-copy">
                  <Link to="/product/$slug" params={{ slug: product.slug }} onClick={() => setCartOpen(false)}>
                    {product.name}
                  </Link>
                  <span>{formatPrice(product.price_inr)}</span>
                  <div className="quantity-control">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Decrease ${product.name} quantity`}
                      onClick={() =>
                        item.quantity > 1 ? setQuantity(item.slug, item.quantity - 1) : remove(item.slug)
                      }
                    >
                      <Minus aria-hidden="true" />
                    </Button>
                    <span>{item.quantity}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Increase ${product.name} quantity`}
                      onClick={() => setQuantity(item.slug, item.quantity + 1)}
                    >
                      <Plus aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="link" className="remove-line" onClick={() => remove(item.slug)}>
                      Remove
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {items.length > 0 && (
          <div className="drawer-summary">
            <div className="drawer-subtotal">
              <span>Subtotal</span>
              <strong>{formatPrice(subtotal)}</strong>
            </div>
            <p>Delivery details are shown at checkout once configured.</p>
            <Button asChild className="w-full" size="lg" onClick={() => setCartOpen(false)}>
              <Link to="/cart">
                View bag <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useAuth();
  const { itemCount, setCartOpen } = useCart();

  const isSuperAdmin = user?.email?.toLowerCase() === SUPER_ADMIN_EMAIL;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <TopBannerSlider />
      <header
        className={`sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/95 backdrop-blur-md transition-shadow ${
          scrolled ? "shadow-sm" : ""
        }`}
      >
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <span className="menu-mark" aria-hidden="true">
                <i />
                <i />
              </span>
            </Button>
            <Link to="/" className="brand-wordmark inline-flex items-center" aria-label="Amblaze home">
              <img
                src="/amblaze-logo.png"
                alt="AMBLAZE"
                className="h-7 w-auto object-contain sm:h-8"
              />
            </Link>
          </div>

          <nav className="hidden items-center gap-6 md:flex" aria-label="Main navigation">
            <Link to="/" className="nav-link">
              Home
            </Link>
            <ShopLink>Shop</ShopLink>
            <ShopLink category="chargers">Chargers</ShopLink>
            <ShopLink category="cables">Cables</ShopLink>
            <Link to="/about" className="nav-link">
              About
            </Link>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <HeaderInlineSearch />

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Search products"
              title="Search products"
              onClick={() => setSearchOpen(true)}
            >
              <Search aria-hidden="true" />
            </Button>

            {isSuperAdmin && (
              <Link
                to="/admin"
                className="hidden items-center gap-1 rounded-full bg-[#FF6538] px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-[#FF8A54] sm:inline-flex"
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" /> Admin
              </Link>
            )}

            <Button
              asChild
              type="button"
              variant="ghost"
              size="icon"
              aria-label={user ? "Account" : "Sign in"}
              title={user ? "Account" : "Sign in"}
            >
              <Link to="/account">
                <UserRound aria-hidden="true" />
              </Link>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="bag-button"
              aria-label={`Open bag, ${itemCount} items`}
              title="Open bag"
              onClick={() => setCartOpen(true)}
            >
              <ShoppingBag aria-hidden="true" />
              {itemCount > 0 && (
                <span className="bag-count" aria-hidden="true">
                  {itemCount > 9 ? "9+" : itemCount}
                </span>
              )}
            </Button>
          </div>
        </div>
      </header>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="mobile-nav-sheet">
          <SheetHeader>
            <SheetTitle className="brand-wordmark">
              <img
                src="/amblaze-logo.png"
                alt="AMBLAZE"
                className="h-7 w-auto object-contain"
              />
            </SheetTitle>
            <SheetDescription>Power your everyday.</SheetDescription>
          </SheetHeader>
          <nav className="mobile-nav-links" aria-label="Mobile navigation">
            <Link to="/" onClick={() => setMobileOpen(false)}>
              Home <ArrowRight aria-hidden="true" />
            </Link>
            <ShopLink onClick={() => setMobileOpen(false)}>Shop all</ShopLink>
            <ShopLink category="chargers" onClick={() => setMobileOpen(false)}>
              Chargers
            </ShopLink>
            <ShopLink category="cables" onClick={() => setMobileOpen(false)}>
              Cables
            </ShopLink>
            <Link to="/about" onClick={() => setMobileOpen(false)}>
              About <ArrowRight aria-hidden="true" />
            </Link>
            <Link to="/contact" onClick={() => setMobileOpen(false)}>
              Contact <ArrowRight aria-hidden="true" />
            </Link>
            <Link to="/faq" onClick={() => setMobileOpen(false)}>
              FAQ <ArrowRight aria-hidden="true" />
            </Link>
            {isSuperAdmin && (
              <Link to="/admin" onClick={() => setMobileOpen(false)}>
                Admin Command Center <Shield className="h-4 w-4 text-[#FF6538]" aria-hidden="true" />
              </Link>
            )}
          </nav>
          <div className="mobile-nav-bottom">
            <Button asChild variant="outline" className="w-full" onClick={() => setMobileOpen(false)}>
              <Link to="/account">
                Account <UserRound aria-hidden="true" />
              </Link>
            </Button>
            <Button
              type="button"
              className="w-full"
              onClick={() => {
                setMobileOpen(false);
                setCartOpen(true);
              }}
            >
              Open bag <ShoppingBag aria-hidden="true" />
            </Button>
          </div>
        </SheetContent>
      </Sheet>
      <SearchOverlay open={searchOpen} onOpenChange={setSearchOpen} />
      <CartDrawer />
    </>
  );
}

function SiteFooter() {
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);

  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedEmail = email.trim().toLocaleLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      toast.error("Enter a valid email address.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("newsletter_subscribers").insert({ email: normalizedEmail });
    setSaving(false);
    if (error?.code === "23505") {
      toast.message("You’re already on the list.");
      return;
    }
    if (error) {
      toast.error("We couldn’t save that email. Please try again.");
      return;
    }
    setEmail("");
    toast.success("You’re on the list.");
  }

  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand">
          <Link to="/" className="brand-wordmark inline-flex items-center" aria-label="Amblaze home">
            <img
              src="/amblaze-logo.png"
              alt="AMBLAZE"
              className="h-8 w-auto object-contain"
            />
          </Link>
          <p>
            Stay charged.
            <br />
            Stay in motion.
          </p>
          <div className="footer-note">
            <Sparkles aria-hidden="true" /> Everyday power, thoughtfully chosen.
          </div>
        </div>
        <div className="footer-column">
          <p className="footer-label">Explore</p>
          <ShopLink>Shop all</ShopLink>
          <ShopLink category="chargers">Chargers</ShopLink>
          <ShopLink category="cables">Cables</ShopLink>
          <Link to="/about">Our story</Link>
        </div>
        <div className="footer-column">
          <p className="footer-label">Support</p>
          <Link to="/contact">Contact</Link>
          <Link to="/faq">FAQ</Link>
          <Link to="/track-order">Track an order</Link>
          <Link to="/account/orders">Your orders</Link>
        </div>
        <div className="footer-column footer-policies">
          <p className="footer-label">Information</p>
          <Link to="/shipping-policy">Shipping</Link>
          <Link to="/return-policy">Returns</Link>
          <Link to="/privacy-policy">Privacy</Link>
          <Link to="/terms">Terms</Link>
        </div>
        <form className="footer-signup" onSubmit={subscribe}>
          <label htmlFor="footer-email" className="footer-label">
            A little more power in your inbox.
          </label>
          <div className="footer-input-row">
            <Input
              id="footer-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Email address"
            />
            <Button type="submit" size="icon" aria-label="Subscribe to updates" disabled={saving}>
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
          <p>Product news and practical charging notes. No made-up offers.</p>
        </form>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} AMBLAZE</span>
        <span>Designed for your everyday.</span>
        <Button asChild variant="link" className="admin-link">
          <Link to="/admin">
            Store access <ArrowDownRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </footer>
  );
}

export function StorefrontChrome({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell">
      <SiteHeader />
      {children}
      <SiteFooter />
      <BlazeAI />
    </div>
  );
}

export { ShopLink };
