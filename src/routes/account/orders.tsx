import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Package } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { formatPrice } from "@/lib/catalog";
import { useAuth } from "@/components/storefront/app-context";

export const Route = createFileRoute("/account/orders")({
  head: () => ({
    meta: [
      { title: "Your Orders | AMBLAZE" },
      { name: "description", content: "View your AMBLAZE order history and live fulfillment status." },
    ],
  }),
  component: AccountOrdersPage,
});

type OrderWithItems = Tables<"orders"> & {
  order_items: Tables<"order_items">[];
};

function AccountOrdersPage() {
  const { user, loading } = useAuth();

  const ordersQuery = useQuery<OrderWithItems[]>({
    queryKey: ["account-orders", user?.id],
    enabled: Boolean(user?.id),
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
            Once you save an order at checkout, it will appear here.
          </p>
          <Button asChild className="mt-5 rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white">
            <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
              Shop Collection
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => (
            <article
              key={order.id}
              className="rounded-2xl border border-border bg-white p-6 space-y-4"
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
                {order.order_items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between py-2.5">
                    <Link
                      to="/product/$slug"
                      params={{ slug: item.product_slug }}
                      className="font-medium text-[#080D19] hover:text-[#245FFF]"
                    >
                      {item.product_name} × {item.quantity}
                    </Link>
                    <span className="font-semibold">
                      {formatPrice(item.unit_price_inr * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3 text-base font-bold text-[#080D19]">
                <span>Total</span>
                <span>{formatPrice(order.total_inr ?? order.subtotal_inr)}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
