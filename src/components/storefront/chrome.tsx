import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownRight,
  ArrowRight,
  Minus,
  Plus,
  Search,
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

const SHOP_SEARCH_DEFAULTS = { q: "", sort: "featured" };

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

function SearchOverlay({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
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
            placeholder="Try 65 W or USB-C"
            aria-label="Search products"
          />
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
            Your bag <span className="drawer-count">{items.reduce((sum, item) => sum + item.quantity, 0)}</span>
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

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <TopBannerSlider />
      <header className={`site-header${scrolled ? " site-header--scrolled" : ""}`}>
        <div className="site-nav">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="mobile-menu-trigger"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
          >
            <span className="menu-mark" aria-hidden="true">
              <i />
              <i />
            </span>
          </Button>
          <Link to="/" className="brand-wordmark" aria-label="Amblaze home">
            AMBLAZE<span>®</span>
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            <ShopLink>Shop</ShopLink>
            <ShopLink category="chargers">Chargers</ShopLink>
            <ShopLink category="cables">Cables</ShopLink>
            <Link to="/about" className="nav-link">
              Our story
            </Link>
          </nav>
          <div className="nav-actions">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Search products"
              title="Search products"
              onClick={() => setSearchOpen(true)}
            >
              <Search aria-hidden="true" />
            </Button>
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
              AMBLAZE<span>®</span>
            </SheetTitle>
            <SheetDescription>Power your everyday.</SheetDescription>
          </SheetHeader>
          <nav className="mobile-nav-links" aria-label="Mobile navigation">
            <ShopLink onClick={() => setMobileOpen(false)}>Shop all</ShopLink>
            <ShopLink category="chargers" onClick={() => setMobileOpen(false)}>
              Chargers
            </ShopLink>
            <ShopLink category="cables" onClick={() => setMobileOpen(false)}>
              Cables
            </ShopLink>
            <Link to="/about" onClick={() => setMobileOpen(false)}>
              Our story <ArrowRight aria-hidden="true" />
            </Link>
            <Link to="/contact" onClick={() => setMobileOpen(false)}>
              Contact <ArrowRight aria-hidden="true" />
            </Link>
            <Link to="/faq" onClick={() => setMobileOpen(false)}>
              FAQ <ArrowRight aria-hidden="true" />
            </Link>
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
          <Link to="/" className="brand-wordmark">
            AMBLAZE<span>®</span>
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
    </div>
  );
}

export { ShopLink };
