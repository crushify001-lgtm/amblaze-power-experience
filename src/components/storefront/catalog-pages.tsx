import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Search,
  Star,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  filterCatalog,
  formatPrice,
  productCategory,
  productsQueryOptions,
  readSpec,
  type CatalogProduct,
} from "@/lib/catalog";
import { useAuth, useCart } from "./app-context";
import { ProductGrid, ProductImage } from "./product";

export interface ShopSearchState {
  q: string;
  sort: string;
}

const SORT_OPTIONS = [
  ["featured", "Featured"],
  ["price-low", "Price ↑"],
  ["price-high", "Price ↓"],
  ["name", "Name A–Z"],
] as const;

const WATTAGE_FILTERS = ["all", "25", "65", "80"] as const;
const CONNECTOR_FILTERS = [
  { id: "all", label: "All connectors" },
  { id: "lightning", label: "Lightning" },
  { id: "type-c to c", label: "Type-C to C" },
  { id: "type-a to c", label: "USB-A to C" },
  { id: "4-in-1", label: "4-in-1 Multi" },
] as const;

export function ShopPage({
  category,
  search,
  onSearchChange,
}: {
  category?: string;
  search: ShopSearchState;
  onSearchChange: (next: Partial<ShopSearchState>) => void;
}) {
  const { data: products } = useSuspenseQuery(productsQueryOptions);
  const pathCategory = category === "chargers" || category === "cables" ? category : "all";
  const [wattageFilter, setWattageFilter] = useState<(typeof WATTAGE_FILTERS)[number]>("all");
  const [connectorFilter, setConnectorFilter] = useState<string>("all");

  const visibleProducts = useMemo(() => {
    const base = filterCatalog(products, search.q, pathCategory, search.sort);
    return base.filter((product) => {
      if (wattageFilter !== "all") {
        const wattage = readSpec(product.specifications, "wattage_w");
        if (String(wattage ?? "") !== wattageFilter) return false;
      }
      if (pathCategory === "cables" && connectorFilter !== "all") {
        const haystack = `${product.name} ${product.slug} ${JSON.stringify(product.specifications)}`.toLocaleLowerCase();
        if (connectorFilter === "type-c to c") {
          return haystack.includes("type-c to c") || product.slug === "cable-type-c-to-c";
        }
        if (connectorFilter === "type-a to c") {
          return haystack.includes("type-a to c") || product.slug === "cable-usb-a-to-c";
        }
        return haystack.includes(connectorFilter);
      }
      return true;
    });
  }, [products, search.q, pathCategory, search.sort, wattageFilter, connectorFilter]);

  const chargers = useMemo(
    () => products.filter((product) => productCategory(product) === "chargers"),
    [products],
  );

  const title =
    pathCategory === "chargers"
      ? "Chargers"
      : pathCategory === "cables"
        ? "Cables"
        : "Power, your way.";
  const description =
    pathCategory === "chargers"
      ? "Find your everyday charging companion across 25 W, 65 W, and 80 W wall chargers."
      : pathCategory === "cables"
        ? "The right connection makes all the difference — Lightning, USB-C PD, USB-A to C, and 4-in-1."
        : "Explore charging essentials designed to keep up with your everyday.";

  return (
    <main className="shop-page">
      <section className="shop-heading-section">
        <div className="shop-heading-copy">
          <p className="eyebrow">AMBLAZE / THE COLLECTION</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <div className="shop-count-block">
          <span>COLLECTION</span>
          <strong>{String(visibleProducts.length).padStart(2, "0")}</strong>
        </div>
      </section>

      <section className="shop-toolbar" aria-label="Product filters">
        <div className="shop-search">
          <Search aria-hidden="true" />
          <Input
            value={search.q}
            aria-label="Search product names and specifications"
            placeholder="Search wattage, connector, or name"
            onChange={(event) => onSearchChange({ q: event.target.value })}
          />
        </div>
        <div className="shop-sort" aria-label="Sort products">
          <span>Sort</span>
          {SORT_OPTIONS.map(([value, label]) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={search.sort === value ? "secondary" : "ghost"}
              aria-pressed={search.sort === value}
              onClick={() => onSearchChange({ sort: value })}
            >
              {label}
            </Button>
          ))}
        </div>
      </section>

      <div className="collection-tabs" aria-label="Product category">
        <Link
          to="/shop/{-$category}"
          params={{}}
          search={search}
          aria-current={pathCategory === "all" ? "page" : undefined}
        >
          All essentials
        </Link>
        <Link
          to="/shop/{-$category}"
          params={{ category: "chargers" }}
          search={search}
          aria-current={pathCategory === "chargers" ? "page" : undefined}
        >
          Chargers
        </Link>
        <Link
          to="/shop/{-$category}"
          params={{ category: "cables" }}
          search={search}
          aria-current={pathCategory === "cables" ? "page" : undefined}
        >
          Cables
        </Link>
      </div>

      {pathCategory !== "cables" && (
        <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Filter by wattage">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            Wattage
          </span>
          {WATTAGE_FILTERS.map((watt) => (
            <Button
              key={watt}
              type="button"
              size="sm"
              variant={wattageFilter === watt ? "default" : "outline"}
              className="rounded-full"
              onClick={() => setWattageFilter(watt)}
            >
              {watt === "all" ? "All" : `${watt}W`}
            </Button>
          ))}
        </div>
      )}

      {pathCategory === "cables" && (
        <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Filter by connector type">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            Connector
          </span>
          {CONNECTOR_FILTERS.map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant={connectorFilter === item.id ? "default" : "outline"}
              className="rounded-full"
              onClick={() => setConnectorFilter(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      )}

      <section className="shop-results" aria-live="polite">
        <p className="results-label">
          {visibleProducts.length} {visibleProducts.length === 1 ? "product" : "products"}
        </p>
        <ProductGrid
          products={visibleProducts}
          emptyMessage="No products match your search. Try another wattage or connector."
        />
      </section>

      {pathCategory === "chargers" && chargers.length > 0 && (
        <section className="mt-14" aria-labelledby="charger-compare-heading">
          <div className="mb-5">
            <p className="eyebrow">Side-by-side</p>
            <h2 id="charger-compare-heading" className="text-2xl font-bold text-[#080D19]">
              Wall Charger Wattage Comparison
            </h2>
          </div>
          <div className="comparison-table-wrap">
            <table className="comparison-table">
              <thead>
                <tr>
                  <th scope="col">Charger</th>
                  <th scope="col">Listed Output</th>
                  <th scope="col">Output Current</th>
                  <th scope="col">Price</th>
                  <th scope="col">
                    <span className="sr-only">View</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {chargers.map((charger) => {
                  const wattage = readSpec(charger.specifications, "wattage_w");
                  const current = readSpec(charger.specifications, "output_current_a");
                  return (
                    <tr key={charger.id}>
                      <th scope="row">
                        <Link to="/product/$slug" params={{ slug: charger.slug }}>
                          {charger.name}
                        </Link>
                      </th>
                      <td>{typeof wattage === "number" ? `${wattage} W` : "Adaptive"}</td>
                      <td>{typeof current === "number" ? `${current} A` : "Listed on page"}</td>
                      <td>{formatPrice(charger.price_inr)}</td>
                      <td>
                        <Link
                          to="/product/$slug"
                          params={{ slug: charger.slug }}
                          className="table-arrow"
                          aria-label={`View ${charger.name}`}
                        >
                          <ArrowUpRight aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="shop-help-band">
        <div>
          <p className="eyebrow">Still deciding?</p>
          <h2>Start with what your device needs.</h2>
        </div>
        <Link to="/faq" className="text-link">
          Read common questions <ArrowRight aria-hidden="true" />
        </Link>
      </section>
    </main>
  );
}

function displaySpec(value: ReturnType<typeof readSpec>): string {
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map(String).join(" / ");
  return "Not listed";
}

function ProductGallery({ product }: { product: CatalogProduct }) {
  const images = product.product_images.filter((image) => image.image_url);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const touchStart = useRef<number | null>(null);
  const selected = images[selectedIndex] ?? images[0];

  function move(direction: number) {
    if (!images.length) return;
    setSelectedIndex((current) => (current + direction + images.length) % images.length);
  }

  return (
    <div className="product-gallery">
      <div
        className="product-gallery-main"
        onTouchStart={(event) => {
          touchStart.current = event.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(event) => {
          const start = touchStart.current;
          const end = event.changedTouches[0]?.clientX;
          if (start !== null && typeof end === "number" && Math.abs(start - end) > 44) {
            move(start > end ? 1 : -1);
          }
          touchStart.current = null;
        }}
      >
        {selected?.image_url ? (
          <img
            key={selected.id}
            src={selected.image_url}
            alt={selected.alt_text}
            onClick={() => setZoomOpen(true)}
          />
        ) : (
          <ProductImage product={product} />
        )}
        {images.length > 1 && (
          <div className="gallery-controls">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Previous product image"
              onClick={() => move(-1)}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span>
              {String(selectedIndex + 1).padStart(2, "0")} / {String(images.length).padStart(2, "0")}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Next product image"
              onClick={() => move(1)}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        )}
        {selected?.image_url && (
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="gallery-zoom-button"
            aria-label="Zoom product image"
            title="Zoom image"
            onClick={() => setZoomOpen(true)}
          >
            <ZoomIn aria-hidden="true" />
          </Button>
        )}
      </div>
      {images.length > 1 && (
        <div className="product-thumbnails" role="group" aria-label="Product gallery thumbnails">
          {images.map((image, index) => (
            <Button
              key={image.id}
              type="button"
              variant="ghost"
              className={`product-thumbnail${selectedIndex === index ? " is-selected" : ""}`}
              aria-label={`Show product image ${index + 1}`}
              aria-pressed={selectedIndex === index}
              onClick={() => setSelectedIndex(index)}
            >
              <img src={image.image_url ?? ""} alt="" loading="lazy" />
            </Button>
          ))}
        </div>
      )}
      <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
        <DialogContent className="gallery-zoom-dialog">
          <DialogHeader>
            <DialogTitle>{product.name}</DialogTitle>
            <DialogDescription>
              Product image {selectedIndex + 1} of {images.length}.
            </DialogDescription>
          </DialogHeader>
          {selected?.image_url && <img src={selected.image_url} alt={selected.alt_text} />}
          <div className="gallery-zoom-actions">
            <Button type="button" variant="outline" onClick={() => move(-1)}>
              <ChevronLeft aria-hidden="true" /> Previous
            </Button>
            <Button type="button" variant="outline" onClick={() => move(1)}>
              Next <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface ReviewItem {
  id: string;
  rating: number;
  title: string;
  body: string;
  created_at: string;
}

export function ProductDetailPage({ slug }: { slug: string }) {
  const { data: products } = useSuspenseQuery(productsQueryOptions);
  const product = products.find((entry) => entry.slug === slug);
  const { add, setQuantity: setCartQuantity, items, setCartOpen } = useCart();
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [qty, setQty] = useState(1);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  const reviewsQuery = useQuery<ReviewItem[]>({
    queryKey: ["product-reviews", product?.id],
    enabled: Boolean(product?.id),
    queryFn: async () => {
      if (!product) return [];
      const { data, error } = await supabase
        .from("reviews")
        .select("id, rating, title, body, created_at")
        .eq("product_id", product.id)
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (!product) {
    return (
      <main className="product-page text-center py-20">
        <p className="eyebrow">AMBLAZE / PRODUCT NOT FOUND</p>
        <h1 className="text-3xl font-bold text-[#080D19] mb-4">We couldn’t find that product.</h1>
        <Button asChild>
          <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
            Browse all products
          </Link>
        </Button>
      </main>
    );
  }

  const activeProduct = product;
  const category = productCategory(activeProduct);
  const keys: [string, string][] = [
    ["Listed output", "wattage_w"],
    ["Output current", "output_current_a"],
    ["Connection", "connector"],
    ["Cable length", "length_m"],
    ["Charging technology", "charging_technology"],
    ["Cable construction", "core_count"],
    ["Data speed", "data_speed_mbps"],
    ["Warranty in listing", "warranty_listed"],
  ];
  const facts = keys
    .map(([label, key]) => {
      const value = readSpec(activeProduct.specifications, key);
      if (value === undefined || value === null) return null;
      if (key === "wattage_w" && typeof value === "number") return { label, value: `${value} W` };
      if (key === "output_current_a" && typeof value === "number") return { label, value: `${value} A` };
      if (key === "length_m" && typeof value === "number") return { label, value: `${value} m` };
      if (key === "data_speed_mbps" && typeof value === "number") return { label, value: `${value} Mbps` };
      if (key === "core_count") {
        const verified = readSpec(activeProduct.specifications, "verified_core_count");
        if (verified === null) return null;
      }
      return { label, value: displaySpec(value) };
    })
    .filter((fact): fact is { label: string; value: string } => fact !== null);

  const related = products
    .filter((entry) => entry.id !== activeProduct.id && productCategory(entry) === category)
    .slice(0, 4);
  const stockLabel =
    activeProduct.stock_qty === null
      ? "Availability to be confirmed"
      : activeProduct.stock_qty === 0
        ? "Currently out of stock"
        : `In stock (${activeProduct.stock_qty} available)`;

  function addSelectedQuantity() {
    if (activeProduct.stock_qty === 0) return;
    const existing = items.find((item) => item.slug === activeProduct.slug);
    if (existing) {
      const next = Math.min(99, existing.quantity + qty);
      if (activeProduct.stock_qty !== null && next > activeProduct.stock_qty) {
        toast.error("The requested quantity is not available.");
        return;
      }
      setCartQuantity(activeProduct.slug, next);
      toast.success(`${activeProduct.name} updated in your bag`);
    } else {
      add(activeProduct);
      if (qty > 1) {
        setCartQuantity(activeProduct.slug, qty);
      }
    }
  }

  function addToBag() {
    addSelectedQuantity();
    if (activeProduct.stock_qty !== 0) setCartOpen(true);
  }

  async function buyNow() {
    if (activeProduct.stock_qty === 0) return;
    addSelectedQuantity();
    await router.navigate({ to: "/checkout" });
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      toast.message("Sign in to submit a product review.");
      await router.navigate({ to: "/account" });
      return;
    }
    if (!reviewTitle.trim() || !reviewBody.trim()) {
      toast.error("Please add a headline and review note.");
      return;
    }
    setSubmittingReview(true);
    const { error } = await supabase.from("reviews").insert({
      product_id: activeProduct.id,
      user_id: user.id,
      rating: reviewRating,
      title: reviewTitle.trim(),
      body: reviewBody.trim(),
    });
    setSubmittingReview(false);
    if (error) {
      toast.error("We couldn’t save your review. Please try again.");
      return;
    }
    setReviewTitle("");
    setReviewBody("");
    setReviewRating(5);
    toast.success("Thank you! Your review has been submitted.");
    await queryClient.invalidateQueries({ queryKey: ["product-reviews", activeProduct.id] });
  }

  return (
    <main className="product-page">
      <div className="breadcrumbs">
        <Link to="/">Home</Link>
        <span>/</span>
        <Link to="/shop/{-$category}" params={{ category }} search={{ q: "", sort: "featured" }}>
          {category}
        </Link>
        <span>/</span>
        <span>{activeProduct.slug}</span>
      </div>

      <section className="product-detail-layout">
        <ProductGallery product={activeProduct} />
        <div className="product-detail-copy">
          <p className="eyebrow">AMBLAZE / {category.toUpperCase()}</p>
          <h1>{activeProduct.name}</h1>
          <p className="product-detail-description">{activeProduct.description}</p>
          <div className="product-detail-price-row">
            <strong>{formatPrice(activeProduct.price_inr)}</strong>
            <span>Current listing price · Inclusive of all taxes</span>
          </div>
          <p className="stock-status">
            <span
              className={
                activeProduct.stock_qty === null
                  ? "status-dot status-dot--pending"
                  : activeProduct.stock_qty > 0
                    ? "status-dot"
                    : "status-dot status-dot--empty"
              }
            />
            {stockLabel}
          </p>
          <p className="text-xs text-muted-foreground mb-3">
            Estimated delivery: 3–5 business days across India (confirmed at checkout).
          </p>
          {activeProduct.stock_qty === null && (
            <p className="inventory-note">
              Your bag can be prepared, but checkout will wait until AMBLAZE confirms stock.
            </p>
          )}

          <div className="mt-4 flex items-center gap-3">
            <span className="text-sm font-semibold text-[#080D19]">Quantity</span>
            <div className="inline-flex items-center rounded-full border border-border bg-white px-1 py-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full"
                aria-label="Decrease quantity"
                onClick={() => setQty((current) => Math.max(1, current - 1))}
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <span className="min-w-8 text-center text-sm font-semibold">{qty}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full"
                aria-label="Increase quantity"
                onClick={() =>
                  setQty((current) => {
                    const max = activeProduct.stock_qty ?? 99;
                    return Math.min(max, Math.min(99, current + 1));
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className="product-detail-actions">
            <Button
              type="button"
              size="lg"
              className="rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white"
              disabled={activeProduct.stock_qty === 0}
              onClick={addToBag}
            >
              Add to bag <Plus aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="lg"
              variant="outline"
              className="rounded-full"
              disabled={activeProduct.stock_qty === 0}
              onClick={() => void buyNow()}
            >
              Buy now <ArrowRight aria-hidden="true" />
            </Button>
          </div>

          <div className="product-info-rule" />

          <div className="product-specifications">
            <h2>Listing details</h2>
            {facts.length ? (
              facts.map((fact) => (
                <div className="spec-row" key={fact.label}>
                  <span>{fact.label}</span>
                  <strong>{fact.value}</strong>
                </div>
              ))
            ) : (
              <p>No additional verified specifications were listed.</p>
            )}
          </div>
          {activeProduct.slug === "cable-usb-a-to-c" && (
            <p className="inventory-note mt-4">
              Cable core count: Unverified (the listing title and gallery disagree on the cable core
              count, so that detail is not presented as verified).
            </p>
          )}
        </div>
      </section>

      <section className="product-description-section">
        <div>
          <p className="eyebrow">A closer look</p>
          <h2>Made for everyday use.</h2>
        </div>
        <p className="mt-3 max-w-3xl text-muted-foreground leading-relaxed">
          {activeProduct.description} Product information is based on the supplied seller listing;
          device compatibility should be checked against your own equipment.
        </p>
      </section>

      <section className="product-reviews-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Customer notes</p>
            <h2>Reviews</h2>
          </div>
        </div>
        {reviewsQuery.isPending ? (
          <p className="empty-inline">Loading reviews…</p>
        ) : reviewsQuery.data?.length ? (
          <div className="review-list">
            {reviewsQuery.data.map((review: ReviewItem) => (
              <article key={review.id} className="review-row">
                <span aria-label={`${review.rating} out of 5 stars`}>
                  {"★".repeat(review.rating)}
                </span>
                <strong>{review.title}</strong>
                <p className="text-sm text-muted-foreground">{review.body}</p>
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-inline">No published reviews yet.</p>
        )}

        <form
          onSubmit={(event) => void submitReview(event)}
          className="mt-8 max-w-xl rounded-2xl border border-border bg-white p-6 space-y-4"
        >
          <h3 className="text-lg font-semibold text-[#080D19]">Write a review</h3>
          <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
            {[1, 2, 3, 4, 5].map((star) => (
              <Button
                key={star}
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Rate ${star} stars`}
                onClick={() => setReviewRating(star)}
              >
                <Star
                  className={`h-5 w-5 ${star <= reviewRating ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`}
                />
              </Button>
            ))}
          </div>
          <Input
            value={reviewTitle}
            onChange={(event) => setReviewTitle(event.target.value)}
            placeholder="Review headline"
            aria-label="Review headline"
          />
          <Textarea
            value={reviewBody}
            onChange={(event) => setReviewBody(event.target.value)}
            placeholder="Share how this charger or cable performs in your daily setup..."
            aria-label="Review details"
            rows={3}
          />
          <Button type="submit" disabled={submittingReview}>
            {submittingReview ? "Submitting..." : user ? "Submit review" : "Sign in to review"}
          </Button>
        </form>
      </section>

      <section className="product-related-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Keep exploring</p>
            <h2>More {category}.</h2>
          </div>
          <Link
            to="/shop/{-$category}"
            params={{ category }}
            search={{ q: "", sort: "featured" }}
            className="text-link"
          >
            Browse collection <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <ProductGrid products={related} />
      </section>
    </main>
  );
}
