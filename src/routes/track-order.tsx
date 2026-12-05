import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PackageSearch, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPrice } from "@/lib/catalog";
import { lookupOrderByTrackingFn, type LookupTrackingResult } from "@/lib/razorpay.functions";
import { DownloadInvoiceButton } from "@/components/storefront/download-invoice-button";

export const Route = createFileRoute("/track-order")({
  head: () => ({
    meta: [
      { title: "Track Your Order | AMBLAZE" },
      { name: "description", content: "Look up your AMBLAZE order status by order ID and email." },
    ],
  }),
  component: TrackOrderPage,
});

function TrackOrderPage() {
  const [orderNumber, setOrderNumber] = useState("");
  const [email, setEmail] = useState("");
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<LookupTrackingResult | null>(null);
  const [notFound, setNotFound] = useState(false);

  const runLookup = useCallback(async (rawOrder: string, rawEmail: string) => {
    const cleanedOrder = rawOrder.trim().toUpperCase();
    const cleanedEmail = rawEmail.trim().toLowerCase();
    if (!cleanedOrder || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      toast.error("Enter your Order Number and checkout email.");
      return;
    }

    setSearching(true);
    setNotFound(false);

    try {
      const data = await lookupOrderByTrackingFn({
        data: { orderNumber: cleanedOrder, email: cleanedEmail } as Parameters<
          typeof lookupOrderByTrackingFn
        >[0]["data"],
      });
      setSearching(false);
      if (!data) {
        setResult(null);
        setNotFound(true);
        return;
      }
      setResult(data);
    } catch {
      setSearching(false);
      toast.error("We couldn't look up that order right now. Please try again.");
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const prefillOrder = params.get("order")?.trim() ?? "";
    const prefillEmail = params.get("email")?.trim() ?? "";
    if (prefillOrder) setOrderNumber(prefillOrder);
    if (prefillEmail) setEmail(prefillEmail);
    if (prefillOrder && prefillEmail) {
      void runLookup(prefillOrder, prefillEmail);
    }
  }, [runLookup]);

  function handleLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runLookup(orderNumber, email);
  }

  return (
    <main className="mx-auto w-full max-w-[820px] px-4 py-10 sm:px-6 md:py-16">
      <div className="mb-8 border-b border-border pb-6">
        <p className="eyebrow">AMBLAZE / ORDER LOOKUP</p>
        <h1 className="text-2xl font-bold text-[#080D19] sm:text-3xl md:text-4xl">Track Your Order</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Enter your order number and checkout email to view order status and download your tax invoice.
        </p>
      </div>

      <form
        onSubmit={handleLookup}
        className="grid grid-cols-1 gap-4 rounded-2xl border border-border bg-white p-5 sm:grid-cols-2 sm:p-6"
      >
        <div className="space-y-1.5">
          <Label htmlFor="track-order-id">Order Number</Label>
          <Input
            id="track-order-id"
            className="h-11 font-mono uppercase"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="e.g. AMB-9F2B31A8C4"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="track-email">Customer Email</Label>
          <Input
            id="track-email"
            type="email"
            className="h-11"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>
        <div className="sm:col-span-2">
          <Button
            type="submit"
            disabled={searching}
            className="h-11 w-full rounded-full bg-[#080D19] px-7 text-white hover:bg-[#101A2D] sm:w-auto"
          >
            <Search className="h-4 w-4" /> {searching ? "Searching..." : "Track Order"}
          </Button>
        </div>
      </form>

      {notFound && (
        <div className="mt-6 rounded-2xl border border-border bg-white p-8 text-center">
          <PackageSearch className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h2 className="font-semibold text-[#080D19]">No matching order found</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Double-check your order number and email address, or sign in to view your account orders.
          </p>
        </div>
      )}

      {result && (
        <section className="mt-6 space-y-4 rounded-2xl border border-border bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Order Reference
              </p>
              <h2 className="text-xl font-bold text-[#080D19]">{result.order_number}</h2>
              <p className="text-xs text-muted-foreground">
                Placed{" "}
                {new Date(result.placed_at).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="capitalize">
                {result.status}
              </Badge>
              <Badge variant="outline" className="capitalize">
                Payment: {result.payment_status}
              </Badge>
            </div>
          </div>

          <div className="divide-y divide-border text-sm">
            {result.order_items.map((item) => (
              <div key={item.id} className="flex justify-between gap-3 py-2.5">
                <span>
                  {item.product_name} × {item.quantity}
                </span>
                <strong className="shrink-0">{formatPrice(item.unit_price_inr * item.quantity)}</strong>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div className="flex items-baseline gap-3 text-base font-bold text-[#080D19]">
              <span>Total</span>
              <span>{formatPrice(result.total_inr ?? result.subtotal_inr)}</span>
            </div>

            {result.payment_status === "paid" && result.status !== "cancelled" && (
              <DownloadInvoiceButton
                orderNumber={result.order_number}
                email={email.trim().toLowerCase()}
                label="Download Tax Invoice"
                size="sm"
                className="h-9 px-4 text-xs"
              />
            )}
          </div>
        </section>
      )}
    </main>
  );
}
