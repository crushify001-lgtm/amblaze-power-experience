import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Package, Star } from "lucide-react";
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
import type { Tables } from "@/integrations/supabase/types";
import { formatPrice } from "@/lib/catalog";
import { useAuth } from "@/components/storefront/app-context";

export const Route = createFileRoute("/account/orders")({
  head: () => ({
    meta: [
      { title: "Your Orders | AMBLAZE" },
      { name: "description", content: "View your AMBLAZE order history and submit verified reviews after delivery." },
    ],
  }),
  component: AccountOrdersPage,
});

type OrderWithItems = Tables<"orders"> & {
  order_items: Tables<"order_items">[];
};

function AccountOrdersPage() {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();

  const [reviewTarget, setReviewTarget] = useState<{
    productId: string;
    productName: string;
  } | null>(null);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);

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

  async function handleSubmitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !reviewTarget) return;
    if (!title.trim() || !body.trim()) {
      toast.error("Please add both a headline and your review note.");
      return;
    }
    setSubmitting(true);
    const { error } = await supabase.from("reviews").insert({
      product_id: reviewTarget.productId,
      user_id: user.id,
      rating,
      title: title.trim(),
      body: body.trim(),
      is_published: false,
    });
    setSubmitting(false);

    if (error) {
      toast.error(`Couldn't submit review: ${error.message}`);
      return;
    }

    toast.success("Review submitted! It will appear on the product page once approved by AMBLAZE.");
    setReviewTarget(null);
    setTitle("");
    setBody("");
    setRating(5);
    await queryClient.invalidateQueries({ queryKey: ["account-my-reviews", user.id] });
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-[960px] px-5 py-16 text-center text-sm text-muted-foreground">
        Loading orders...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto w-full max-w-[680px] px-5 py-16 text-center">
        <h1 className="text-2xl font-bold text-[#080D19]">Sign in to view your orders</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          You can also look up a guest order on the Track Order page.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button asChild className="rounded-full bg-[#080D19] text-white">
            <Link to="/account">Sign In</Link>
          </Button>
          <Button asChild variant="outline" className="rounded-full">
            <Link to="/track-order">Track Order</Link>
          </Button>
        </div>
      </main>
    );
  }

  const orders = ordersQuery.data ?? [];
  const myReviews = myReviewsQuery.data ?? [];

  return (
    <main className="mx-auto w-full max-w-[980px] px-5 py-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <p className="eyebrow">AMBLAZE / ACCOUNT</p>
          <h1 className="text-3xl font-bold text-[#080D19]">Your Orders</h1>
        </div>
        <Link to="/account" className="text-link">
          <ArrowLeft className="h-4 w-4" /> Back to account
        </Link>
      </div>

      {ordersQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Fetching your orders...</p>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-border bg-white p-10 text-center">
          <Package className="mx-auto mb-3 h-9 w-9 text-muted-foreground" />
          <h2 className="text-lg font-semibold text-[#080D19]">No orders yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Once you place an order at checkout, it will appear here.
          </p>
          <Button asChild className="mt-5 rounded-full bg-[#FF6538] text-white hover:bg-[#FF8A54]">
            <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
              Shop Collection
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const isDelivered = order.status === "delivered";
            return (
              <article
                key={order.id}
                className="space-y-4 rounded-2xl border border-border bg-white p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {new Date(order.placed_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                    <h2 className="text-lg font-bold text-[#080D19]">{order.order_number}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="capitalize">
                      {order.status}
                    </Badge>
                    <Badge variant="outline" className="capitalize">
                      {order.payment_status}
                    </Badge>
                  </div>
                </div>

                <div className="divide-y divide-border text-sm">
                  {order.order_items.map((item) => {
                    const existingReview = item.product_id
                      ? myReviews.find((r) => r.product_id === item.product_id)
                      : undefined;

                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div>
                          <Link
                            to="/product/$slug"
                            params={{ slug: item.product_slug }}
                            className="font-medium text-[#080D19] hover:text-[#245FFF]"
                          >
                            {item.product_name} × {item.quantity}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {formatPrice(item.unit_price_inr * item.quantity)}
                          </p>
                        </div>

                        {isDelivered && item.product_id && (
                          <div>
                            {existingReview ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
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
                                className="rounded-full border-[#245FFF]/30 text-[#245FFF] hover:bg-[#245FFF] hover:text-white"
                                onClick={() =>
                                  setReviewTarget({
                                    productId: item.product_id!,
                                    productName: item.product_name,
                                  })
                                }
                              >
                                <Star className="h-3.5 w-3.5" /> Write a Review
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between border-t border-border pt-3 text-base font-bold text-[#080D19]">
                  <span>Total</span>
                  <span>{formatPrice(order.total_inr ?? order.subtotal_inr)}</span>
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
              Verified delivery review. Submitted reviews are published after admin approval.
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
                    className={`h-5 w-5 ${star <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`}
                  />
                </Button>
              ))}
            </div>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Headline (e.g., Super fast 80W charging!)"
              aria-label="Review headline"
            />
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Share your experience with this product..."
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
