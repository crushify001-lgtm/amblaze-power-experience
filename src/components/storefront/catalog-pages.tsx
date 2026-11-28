import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Minus, Plus, Search, ZoomIn } from "lucide-react";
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
  canAddToCart,
  filterCatalog,
  formatPrice,
  productCategory,
  productsQueryOptions,
  readSpec,
  type CatalogProduct,
} from "@/lib/catalog";
import { useCart } from "./app-context";
import { ProductGrid, ProductImage } from "./product";

export interface ShopSearchState {
  q: string;
  sort: string;
}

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
  const visibleProducts = useMemo(
    () => filterCatalog(products, search.q, pathCategory, search.sort),
    [products, search.q, pathCategory, search.sort],
  );
  const title = pathCategory === "chargers" ? "Chargers" : pathCategory === "cables" ? "Cables" : "Power, your way.";
  const description = pathCategory === "chargers"
    ? "Find your everyday charging companion."
    : pathCategory === "cables"
      ? "The right connection makes all the difference."
      : "Explore charging essentials designed to keep up with your everyday.";

  return (
    <main className="shop-page">
      <section className="shop-heading-section">
        <div className="shop-heading-copy">
          <p className="eyebrow">AMBLAZE / THE COLLECTION</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <div className="shop-count-block"><span>COLLECTION</span><strong>{String(visibleProducts.length).padStart(2, "0")}</strong></div>
      </section>
      <section className="shop-toolbar" aria-label="Product filters">
        <div className="shop-search">
          <Search aria-hidden="true" />
          <Input value={search.q} aria-label="Search product names and specifications" placeholder="Search wattage, connector, or name" onChange={(event) => onSearchChange({ q: event.target.value })} />
        </div>
        <div className="shop-sort" aria-label="Sort products">
          <span>Sort</span>
          {[
            ["featured", "Featured"],
            ["price-low", "Price ↑"],
            ["price-high", "Price ↓"],
          ].map(([value, label]) => (
            <Button key={value} type="button" size="sm" variant={search.sort === value ? "secondary" : "ghost"} aria-pressed={search.sort === value} onClick={() => onSearchChange({ sort: value })}>{label}</Button>
          ))}
        </div>
      </section>
      <div className="collection-tabs" aria-label="Product category">
        <Link to="/shop/{-$category}" params={{ category: undefined }} search={search} aria-current={pathCategory === "all" ? "page" : undefined}>All essentials</Link>
        <Link to="/shop/{-$category}" params={{ category: "chargers" }} search={search} aria-current={pathCategory === "chargers" ? "page" : undefined}>Chargers</Link>
        <Link to="/shop/{-$category}" params={{ category: "cables" }} search={search} aria-current={pathCategory === "cables" ? "page" : undefined}>Cables</Link>
      </div>
      <section className="shop-results" aria-live="polite">
        <p className="results-label">{visibleProducts.length} {visibleProducts.length === 1 ? "product" : "products"}</p>
        <ProductGrid products={visibleProducts} emptyMessage="No products match your search. Try another wattage or connector." />
      </section>
      <section className="shop-help-band">
        <div><p className="eyebrow">Still deciding?</p><h2>Start with what your device needs.</h2></div>
        <Link to="/faq" className="text-link">Read common questions <ArrowRight aria-hidden="true" /></Link>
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
      <div className="product-gallery-main" onTouchStart={(event) => { touchStart.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => {
        const start = touchStart.current;
        const end = event.changedTouches[0]?.clientX;
        if (start !== null && typeof end === "number" && Math.abs(start - end) > 44) move(start > end ? 1 : -1);
        touchStart.current = null;
      }}>
        {selected?.image_url ? (
          <img key={selected.id} src={selected.image_url} alt={selected.alt_text} onClick={() => setZoomOpen(true)} />
        ) : (
          <ProductImage product={product} />
        )}
        {images.length > 1 && (
          <div className="gallery-controls">
            <Button type="button" variant="secondary" size="icon" aria-label="Previous product image" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></Button>
            <span>{String(selectedIndex + 1).padStart(2, "0")} / {String(images.length).padStart(2, "0")}</span>
            <Button type="button" variant="secondary" size="icon" aria-label="Next product image" onClick={() => move(1)}><ChevronRight aria-hidden="true" /></Button>
          </div>
        )}
        {selected?.image_url && <Button type="button" variant="secondary" size="icon" className="gallery-zoom-button" aria-label="Zoom product image" title="Zoom image" onClick={() => setZoomOpen(true)}><ZoomIn aria-hidden="true" /></Button>}
      </div>
      {images.length > 1 && (
        <div className="product-thumbnails" role="group" aria-label="Product gallery thumbnails">
          {images.map((image, index) => (
            <Button key={image.id} type="button" variant="ghost" className={`product-thumbnail${selectedIndex === index ? " is-selected" : ""}`} aria-label={`Show product image ${index + 1}`} aria-pressed={selectedIndex === index} onClick={() => setSelectedIndex(index)}>
              <img src={image.image_url ?? ""} alt="" loading="lazy" />
            </Button>
          ))}
        </div>
      )}
      <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
        <DialogContent className="gallery-zoom-dialog">
          <DialogHeader>
            <DialogTitle>{product.name}</DialogTitle>
            <DialogDescription>Product image {selectedIndex + 1} of {images.length}.</DialogDescription>
          </DialogHeader>
          {selected?.image_url && <img src={selected.image_url} alt={selected.alt_text} />}
          <div className="gallery-zoom-actions">
            <Button type="button" variant="outline" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /> Previous</Button>
            <Button type="button" variant="outline" onClick={() => move(1)}>Next <ChevronRight aria-hidden="true" /></Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ProductDetailPage({ slug }: { slug: string }) {
  const { data: products } = useSuspenseQuery(productsQueryOptions);
  const product = products.find((entry) => entry.slug === slug);
  const { add, setCartOpen } = useCart();
  const router = useRouter();
  const reviewsQuery = useQuery({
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

  if (!product) return null;

  const category = productCategory(product);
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
      const value = readSpec(product.specifications, key);
      if (value === undefined || value === null) return null;
      if (key === "wattage_w" && typeof value === "number") return { label, value: `${value} W` };
      if (key === "output_current_a" && typeof value === "number") return { label, value: `${value} A` };
      if (key === "length_m" && typeof value === "number") return { label, value: `${value} m` };
      if (key === "data_speed_mbps" && typeof value === "number") return { label, value: `${value} Mbps` };
      if (key === "core_count") {
        const verified = readSpec(product.specifications, "verified_core_count");
        if (verified === null) return null;
      }
      return { label, value: displaySpec(value) };
    })
    .filter((fact): fact is { label: string; value: string } => fact !== null);
  const related = products.filter((entry) => entry.id !== product.id && productCategory(entry) === category).slice(0, 4);
  const stockLabel = product.stock_qty === null ? "Availability to be confirmed" : product.stock_qty === 0 ? "Currently out of stock" : "In stock";

  function addToBag() {
    add(product);
    if (product.stock_qty !== 0) setCartOpen(true);
  }

  async function buyNow() {
    if (product.stock_qty === 0) return;
    add(product);
    await router.navigate({ to: "/checkout" });
  }

  return (
    <main className="product-page">
      <div className="breadcrumbs"><Link to="/">Home</Link><span>/</span><Link to="/shop/{-$category}" params={{ category }} search={{ q: "", sort: "featured" }}>{category}</Link><span>/</span><span>{product.slug}</span></div>
      <section className="product-detail-layout">
        <ProductGallery product={product} />
        <div className="product-detail-copy">
          <p className="eyebrow">AMBLAZE / {category.toUpperCase()}</p>
          <h1>{product.name}</h1>
          <p className="product-detail-description">{product.description}</p>
          <div className="product-detail-price-row"><strong>{formatPrice(product.price_inr)}</strong><span>Current listing price</span></div>
          <p className="stock-status"><span className={product.stock_qty === null ? "status-dot status-dot--pending" : product.stock_qty > 0 ? "status-dot" : "status-dot status-dot--empty"} />{stockLabel}</p>
          {product.stock_qty === null && <p className="inventory-note">Your bag can be prepared, but checkout will wait until AMBLAZE confirms stock.</p>}
          <div className="product-detail-actions">
            <Button type="button" size="lg" disabled={product.stock_qty === 0} onClick={addToBag}>Add to bag <Plus aria-hidden="true" /></Button>
            <Button type="button" size="lg" variant="outline" disabled={product.stock_qty === 0} onClick={() => void buyNow()}>Buy now <ArrowRight aria-hidden="true" /></Button>
          </div>
          <div className="product-info-rule" />
          <div className="product-specifications">
            <h2>Listing details</h2>
            {facts.length ? facts.map((fact) => <div className="spec-row" key={fact.label}><span>{fact.label}</span><strong>{fact.value}</strong></div>) : <p>No additional verified specifications were listed.</p>}
          </div>
          {product.slug === "cable-usb-a-to-c" && <p className="inventory-note">The listing title and gallery disagree on the cable core count; that detail is not presented as verified.</p>}
        </div>
      </section>
      <section className="product-description-section">
        <div><p className="eyebrow">A closer look</p><h2>Made for everyday use.</h2></div>
        <p>{product.description} Product information is based on the supplied seller listing; device compatibility should be checked against your own equipment.</p>
      </section>
      <section className="product-reviews-section">
        <div className="section-heading"><div><p className="eyebrow">Customer notes</p><h2>Reviews</h2></div></div>
        {reviewsQuery.isPending ? <p className="empty-inline">Loading reviews…</p> : reviewsQuery.data?.length ? (
          <div className="review-list">{reviewsQuery.data.map((review) => <article key={review.id} className="review-row"><span>{"★".repeat(review.rating)}</span><strong>{review.title}</strong><p>{review.body}</p></article>)}</div>
        ) : <p className="empty-inline">No published reviews yet.</p>}
      </section>
      <section className="related-products-section">
        <div className="section-heading"><div><p className="eyebrow">Keep exploring</p><h2>More {category}.</h2></div><Link to="/shop/{-$category}" params={{ category }} search={{ q: "", sort: "featured" }} className="text-link">Browse collection <ArrowRight aria-hidden="true" /></Link></div>
        <ProductGrid products={related} />
      </section>
    </main>
  );
}