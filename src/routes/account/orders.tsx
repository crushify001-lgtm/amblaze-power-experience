import { useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
  Package,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import type { Database, Json, Tables } from "@/integrations/supabase/types";
import { formatPrice, productImage, productsQueryOptions } from "@/lib/catalog";
import { listUserWarrantiesFn, type WarrantyRecord } from "@/lib/warranty.functions";
import { useAuth, useCart } from "@/components/storefront/app-context";
import { OrderItemWarrantyButton } from "@/components/storefront/warranty-modal";
import { DownloadInvoiceButton } from "@/components/storefront/download-invoice-button";

export const Route = createFileRoute("/account/orders")({
  head: () => ({
    meta: [
      { title: "Your Orders | AMBLAZE" },
      {
        name: "description",
        content:
          "Track your AMBLAZE orders, download tax invoices, activate your +3M free extended warranty, buy again, and submit verified reviews after delivery.",
      },
    ],
  }),
  component: AccountOrdersPage,
});

type OrderStatus = Database["public"]["Enums"]["order_status"];
type OrderFilterTab = "all" | "not-yet-shipped" | "shipped" | "delivered" | "cancelled";

type OrderWithItems = Tables<"orders"> & {
  delivered_at?: string | null;
  order_items: Tables<"order_items">[];
};

const PROGRESS_STEPS: { key: OrderStatus; label: string }[] = [
  { key: "placed", label: "Order Placed" },
  { key: "processing", label: "Packed & Processing" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
];

function readShippingField(address: Json, key: string): string {
  if (typeof address !== "object" || address === null || Array.isArray(address)) return "";
  const val = (address as Record<string, Json>)[key];
  return typeof val === "string" ? val : "";
}

function getStepIndex(status: OrderStatus): number {
  if (status === "placed") return 0;
  if (status === "processing") return 1;
  if (status === "shipped") return 2;
  if (status === "delivered") return 3;
  return -1;
}

function AccountOrdersPage() {
  const { user, loading } = useAuth();
  const { add, setCartOpen } = useCart();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<OrderFilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [reviewTarget, setReviewTarget] = useState<{
    productId: string;
    productName: string;
    reviewerName: string;
  } | null>(null);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const productsQuery = useQuery(productsQueryOptions);

  const ordersQuery = useQuery<OrderWithItems[]>({
    queryKey: ["account-orders", user?.id],
    enabled: Boolean(user?.id),
    staleTime: 0,
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("orders")
        .select("*, order_items(*)")
        .eq("user_id", user.id)
        .order("placed_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as OrderWithItems[];
    },
  });

  const warrantiesQuery = useQuery<WarrantyRecord[]>({
    queryKey: ["account-warranties", user?.id],
    enabled: Boolean(user?.id),
    staleTime: 0,
    queryFn: async () => {
      if (!user) return [];
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) return [];
      const res = await listUserWarrantiesFn({ data: { accessToken: token } });
      return Array.isArray(res) ? res : [];
    },
  });

  const myReviewsQuery = useQuery({
    queryKey: ["account-my-reviews", user?.id],
    enabled: Boolean(user?.id),
    staleTime: 0,
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("reviews")
        .select("id, product_id, is_published")
        .eq("user_id", user.id);
      if (error) throw error;
      return data ?? [];
    },
  });

  const catalogProducts = productsQuery.data ?? [];
  const orders = ordersQuery.data ?? [];
  const myReviews = myReviewsQuery.data ?? [];

  const warrantyByItemId = useMemo(() => {
    const map = new Map<string, WarrantyRecord>();
    for (const w of warrantiesQuery.data ?? []) {
      map.set(w.order_item_id, w);
    }
    return map;
  }, [warrantiesQuery.data]);

  function handleWarrantyRegistered(newWarranty: WarrantyRecord) {
    if (!user?.id) return;
    queryClient.setQueryData<WarrantyRecord[]>(["account-warranties", user.id], (prev) => {
      const current = prev ?? [];
      if (current.some((w) => w.order_item_id === newWarranty.order_item_id)) {
        return current.map((w) =>
          w.order_item_id === newWarranty.order_item_id ? newWarranty : w,
        );
      }
      return [newWarranty, ...current];
    });
  }

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (activeTab === "not-yet-shipped" && order.status !== "placed" && order.status !== "processing") {
        return false;
      }
      if (activeTab === "shipped" && order.status !== "shipped") return false;
      if (activeTab === "delivered" && order.status !== "delivered") return false;
      if (activeTab === "cancelled" && order.status !== "cancelled") return false;

      if (q) {
        const itemsText = order.order_items.map((i) => i.product_name).join(" ").toLowerCase();
        const orderText = `${order.order_number} ${order.recipient_name}`.toLowerCase();
        if (!orderText.includes(q) && !itemsText.includes(q)) return false;
      }
      return true;
    });
  }, [orders, activeTab, searchQuery]);

  async function handleSubmitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !reviewTarget) return;
    if (!title.trim() || !body.trim()) {
      toast.error("Please add both a headline and your review note.");
      return;
    }
    setSubmitting(true);

    const insertPayload = {
      product_id: reviewTarget.productId,
      user_id: user.id,
      rating,
      title: title.trim(),
      body: body.trim(),
      is_published: false,
      reviewer_name: reviewTarget.reviewerName || "Verified Buyer",
    };

    const { error } = await supabase.from("reviews").insert(insertPayload as never);
    setSubmitting(false);

    if (error) {
      if (error.code === "23505") {
        toast.error("You have already submitted a review for this product.");
      } else {
        toast.error(`Couldn't submit review: ${error.message}`);
      }
      return;
    }

    toast.success("Review submitted! It will appear on the product page once approved by AMBLAZE.");
    setReviewTarget(null);
    setTitle("");
    setBody("");
    setRating(5);
    await queryClient.invalidateQueries({ queryKey: ["account-my-reviews", user.id] });
  }

  function handleBuyAgain(productSlug: string) {
    const product = catalogProducts.find((p) => p.slug === productSlug);
    if (!product) {
      void router.navigate({ to: "/product/$slug", params: { slug: productSlug } });
      return;
    }
    if (product.stock_qty === 0) {
      toast.error("This item is currently out of stock.");
      return;
    }
    add(product);
    setCartOpen(true);
    toast.success(`${product.name} added to your bag`);
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-[1060px] px-5 py-16 text-center text-sm text-muted-foreground">
        Loading your orders...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto w-full max-w-[540px] px-5 py-16 text-center">
        <div className="rounded-3xl border border-border bg-white p-10 shadow-sm">
          <Package className="mx-auto mb-3 h-10 w-10 text-[#245FFF]" />
          <h1 className="text-2xl font-bold text-[#080D19]">Sign in to view Your Orders</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Track deliveries, download tax invoices, activate your +3M free extended warranty, buy items again, and write verified product reviews.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button asChild className="rounded-full bg-[#080D19] px-6 text-white">
              <Link to="/account">Sign In / Create Account</Link>
            </Button>
          </div>
        </div>
      </main>
    );
  }

  const tabs: { id: OrderFilterTab; label: string; count: number }[] = [
    { id: "all", label: "Orders", count: orders.length },
    {
      id: "not-yet-shipped",
      label: "Not Yet Shipped",
      count: orders.filter((o) => o.status === "placed" || o.status === "processing").length,
    },
    {
      id: "shipped",
      label: "Shipped",
      count: orders.filter((o) => o.status === "shipped").length,
    },
    {
      id: "delivered",
      label: "Delivered",
      count: orders.filter((o) => o.status === "delivered").length,
    },
    {
      id: "cancelled",
      label: "Cancelled",
      count: orders.filter((o) => o.status === "cancelled").length,
    },
  ];

  return (
    <main className="mx-auto w-full max-w-[1080px] px-4 py-8 sm:px-6 md:py-12">
      <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link to="/account" className="hover:text-[#245FFF] hover:underline">
          Your Account
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="font-semibold text-[#FF6538]">Your Orders</span>
      </nav>

      <div className="flex flex-col gap-4 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-3xl font-bold tracking-tight text-[#080D19]">Your Orders</h1>
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search all orders or products..."
            className="h-10 rounded-full bg-white pl-10 pr-4 text-sm"
          />
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Filter orders by status"
        className="mb-6 flex gap-1 overflow-x-auto border-b border-border"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
                active
                  ? "border-[#FF6538] text-[#080D19]"
                  : "border-transparent text-muted-foreground hover:text-[#080D19]"
              }`}
            >
              {tab.label}
              <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {ordersQuery.isPending ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Loading your orders...</p>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-border bg-white p-12 text-center">
          <Package className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <h2 className="text-lg font-bold text-[#080D19]">
            {orders.length === 0 ? "You haven't placed any orders yet" : "No matching orders"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {orders.length === 0
              ? "Explore AMBLAZE fast chargers and braided cables to get started."
              : "Try switching tabs or clearing your search."}
          </p>
          <Button asChild className="mt-6 rounded-full bg-[#FF6538] px-6 text-white hover:bg-[#FF8A54]">
            <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
              Shop AMBLAZE
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredOrders.map((order) => {
            const isDelivered = order.status === "delivered";
            const isCancelled = order.status === "cancelled";
            const stepIndex = getStepIndex(order.status);
            const city = readShippingField(order.shipping_address, "city");
            const state = readShippingField(order.shipping_address, "state");
            const pin = readShippingField(order.shipping_address, "postal_code");
            const street = readShippingField(order.shipping_address, "street_address");

            return (
              <article
                key={order.id}
                className="overflow-hidden rounded-2xl border border-border bg-white shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-[#F4F6FA] px-5 py-3.5 text-xs">
                  <div className="flex flex-wrap items-center gap-x-7 gap-y-2">
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Order Placed
                      </span>
                      <strong className="text-[#080D19]">
                        {new Date(order.placed_at).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </strong>
                    </div>

                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Total
                      </span>
                      <strong className="text-[#080D19]">
                        {formatPrice(order.total_inr ?? order.subtotal_inr)}
                      </strong>
                    </div>

                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Ship To
                      </span>
                      <strong
                        className="inline-flex items-center gap-1 text-[#245FFF]"
                        title={[street, city, state, pin].filter(Boolean).join(", ")}
                      >
                        <MapPin className="h-3 w-3" />
                        {order.recipient_name}
                        {city ? ` (${city})` : ""}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-right">
                    <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                      ORDER # <strong className="text-[#080D19]">{order.order_number}</strong>
                    </span>
                    <Badge
                      className={
                        order.payment_status === "paid"
                          ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-100"
                          : "bg-amber-100 text-amber-800 hover:bg-amber-100"
                      }
                    >
                      {order.payment_status.toUpperCase()}
                    </Badge>
                    {order.payment_status === "paid" && order.status !== "cancelled" && (
                      <DownloadInvoiceButton
                        orderNumber={order.order_number}
                        email={order.email}
                        label="Download Invoice"
                        size="sm"
                        className="h-8 px-3 text-[11px]"
                      />
                    )}
                  </div>
                </div>

                <div className="border-b border-border/70 px-5 py-4">
                  {isCancelled ? (
                    <div className="flex items-center gap-2 text-sm font-semibold text-red-600">
                      <XCircle className="h-4 w-4" /> Order Cancelled
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-bold text-[#080D19]">
                          {isDelivered ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : order.status === "shipped" ? (
                            <Truck className="h-4 w-4 text-[#245FFF]" />
                          ) : (
                            <Clock className="h-4 w-4 text-amber-600" />
                          )}
                          <span>
                            {isDelivered
                              ? order.delivered_at
                                ? `Delivered on ${new Date(order.delivered_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
                                : "Delivered"
                              : order.status === "shipped"
                                ? "In Transit — Out for Delivery Soon"
                                : order.status === "processing"
                                  ? "Preparing for Dispatch"
                                  : "Order Placed"}
                          </span>
                        </div>
                        {order.coupon_code && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Coupon Applied: {order.coupon_code}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-2">
                        {PROGRESS_STEPS.map((step, idx) => {
                          const completed = idx <= stepIndex;
                          return (
                            <div key={step.key} className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full transition ${
                                  completed ? "bg-[#245FFF]" : "bg-slate-200"
                                }`}
                              />
                              <span
                                className={`block text-[10px] font-semibold sm:text-[11px] ${
                                  completed ? "text-[#080D19]" : "text-muted-foreground"
                                }`}
                              >
                                {step.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="divide-y divide-border px-5">
                  {order.order_items.map((item) => {
                    const catalogMatch = catalogProducts.find((p) => p.slug === item.product_slug);
                    const thumb = catalogMatch ? productImage(catalogMatch) : null;
                    const existingReview = item.product_id
                      ? myReviews.find((r) => r.product_id === item.product_id)
                      : undefined;
                    const existingWarranty = warrantyByItemId.get(item.id) ?? null;

                    return (
                      <div
                        key={item.id}
                        className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-start gap-4">
                          <Link
                            to="/product/$slug"
                            params={{ slug: item.product_slug }}
                            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-border bg-[#F5F7FC] p-2"
                          >
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={item.product_name}
                                className="h-full w-full object-contain"
                                loading="lazy"
                              />
                            ) : (
                              <Sparkles className="h-6 w-6 text-muted-foreground" />
                            )}
                          </Link>

                          <div className="min-w-0 space-y-1">
                            <Link
                              to="/product/$slug"
                              params={{ slug: item.product_slug }}
                              className="line-clamp-2 text-sm font-bold text-[#080D19] hover:text-[#245FFF] sm:text-base"
                            >
                              {item.product_name}
                            </Link>
                            <p className="text-xs text-muted-foreground">
                              Qty: <strong className="text-[#080D19]">{item.quantity}</strong> ·{" "}
                              {formatPrice(item.unit_price_inr)} each
                            </p>
                            <div className="flex flex-wrap items-center gap-2 pt-1.5">
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 rounded-full bg-[#FF6538] px-3.5 text-xs font-semibold text-white hover:bg-[#FF8A54]"
                                onClick={() => handleBuyAgain(item.product_slug)}
                              >
                                <RotateCcw className="h-3.5 w-3.5" /> Buy it again
                              </Button>

                              <OrderItemWarrantyButton
                                orderId={order.id}
                                orderNumber={order.order_number}
                                orderStatus={order.status}
                                paymentStatus={order.payment_status}
                                deliveredAt={order.delivered_at ?? null}
                                placedAt={order.placed_at}
                                orderItemId={item.id}
                                productName={item.product_name}
                                existingWarranty={existingWarranty}
                                onWarrantyRegistered={handleWarrantyRegistered}
                              />

                              <Button
                                asChild
                                size="sm"
                                variant="outline"
                                className="h-8 rounded-full px-3.5 text-xs"
                              >
                                <Link to="/product/$slug" params={{ slug: item.product_slug }}>
                                  View your item
                                </Link>
                              </Button>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                          {isDelivered && item.product_id ? (
                            existingReview ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {existingReview.is_published
                                  ? "Review Published"
                                  : "Review Pending Approval"}
                              </span>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9 w-full rounded-full border-[#080D19]/25 px-4 text-xs font-semibold text-[#080D19] hover:bg-[#080D19] hover:text-white sm:w-auto"
                                onClick={() =>
                                  setReviewTarget({
                                    productId: item.product_id!,
                                    productName: item.product_name,
                                    reviewerName: order.recipient_name,
                                  })
                                }
                              >
                                <Star className="h-3.5 w-3.5 text-amber-500" /> Write a product review
                              </Button>
                            )
                          ) : !isCancelled ? (
                            <span className="text-[11px] text-muted-foreground">
                              Review unlocks after delivery
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(reviewTarget)} onOpenChange={(open) => !open && setReviewTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Review {reviewTarget?.productName}</DialogTitle>
            <DialogDescription>
              Verified delivery review. Submitted reviews are published after AMBLAZE admin approval.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSubmitReview(e)} className="space-y-4">
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
              {[1, 2, 3, 4, 5].map((star) => (
                <Button
                  key={star}
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Rate ${star} stars`}
                  onClick={() => setRating(star)}
                >
                  <Star
                    className={`h-5 w-5 ${
                      star <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground"
                    }`}
                  />
                </Button>
              ))}
            </div>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a headline (e.g., Super fast 80W charging!)"
              aria-label="Review headline"
            />
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="What did you like or dislike? How does it work with your phone?"
              rows={3}
              aria-label="Review body"
            />
            <Button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-[#FF6538] text-white hover:bg-[#FF8A54]"
            >
              {submitting ? "Submitting..." : "Submit Verified Review"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
