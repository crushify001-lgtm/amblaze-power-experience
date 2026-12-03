import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, CheckCircle2, Copy, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { lookupOrderByTrackingFn, type LookupTrackingResult } from "@/lib/razorpay.functions";

export const Route = createFileRoute("/src/routes/warranty")({
  head: () => ({
    meta: [
      { title: "Digital Warranty Registration | AMBLAZE" },
      {
        name: "description",
        content: "Activate your 1-Year AMBLAZE Replacement Warranty with your Order Number and Email.",
      },
    ],
  }),
  component: WarrantyRegistrationPage,
});

interface ActivatedWarranty {
  certificateId: string;
  orderNumber: string;
  email: string;
  purchaseDate: string;
  expiresDate: string;
  items: LookupTrackingResult["order_items"];
}

function WarrantyRegistrationPage() {
  const [orderNumber, setOrderNumber] = useState("");
  const [email, setEmail] = useState("");
  const [trackingCode, setTrackingCode] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [certificate, setCertificate] = useState<ActivatedWarranty | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleActivate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedOrder = orderNumber.trim().toUpperCase();
    const cleanedEmail = email.trim().toLowerCase();
    const cleanedTrackingCode = trackingCode.trim();

    if (!cleanedOrder || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail) || !cleanedTrackingCode || !purchaseDate) {
      toast.error("Please enter your Order Number, checkout Email, private tracking code, and Purchase Date.");
      return;
    }

    setSubmitting(true);
    try {
      const order = await lookupOrderByTrackingFn({
        data: { orderNumber: cleanedOrder, email: cleanedEmail, trackingCode: cleanedTrackingCode },
      });
      setSubmitting(false);

      if (!order) {
        toast.error("No verified order matched that Order Number and Email.");
        return;
      }
      if (order.payment_status !== "paid" || order.status === "cancelled") {
        toast.error("Only paid, active AMBLAZE orders are eligible for warranty activation.");
        return;
      }

      const start = new Date(purchaseDate);
      const expiry = new Date(start);
      expiry.setFullYear(expiry.getFullYear() + 1);

      const certId = `AMB-WRT-${order.order_number.replace(/[^A-Z0-9]/gi, "").slice(-6).toUpperCase()}`;

      setCertificate({
        certificateId: certId,
        orderNumber: order.order_number,
        email: cleanedEmail,
        purchaseDate: start.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
        expiresDate: expiry.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
        items: order.order_items,
      });
      toast.success("1-Year AMBLAZE Replacement Warranty activated!");
    } catch {
      setSubmitting(false);
      toast.error("Could not verify your order right now. Please try again.");
    }
  }

  return (
    <main className="mx-auto w-full max-w-[760px] px-4 py-10 sm:px-6 md:py-16">
      <div className="mb-8 border-b border-border pb-6">
        <p className="eyebrow">AMBLAZE / PRODUCT PROTECTION</p>
        <h1 className="text-2xl font-bold text-[#080D19] sm:text-3xl md:text-4xl">
          Digital Warranty Registration
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Activate your 1-Year AMBLAZE Replacement Warranty for manufacturing defects using your
          verified order details.
        </p>
      </div>

      {certificate ? (
        <section className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Warranty Active
                </p>
                <h2 className="text-xl font-bold text-[#080D19]">{certificate.certificateId}</h2>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(certificate.certificateId);
                setCopied(true);
                toast.success("Warranty ID copied!");
                window.setTimeout(() => setCopied(false), 2500);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-semibold text-[#080D19] hover:bg-slate-50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy Warranty ID"}
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground">Order Number</p>
              <p className="font-semibold text-[#080D19]">{certificate.orderNumber}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Registered Email</p>
              <p className="font-semibold text-[#080D19]">{certificate.email}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Purchase Date</p>
              <p className="font-semibold text-[#080D19]">{certificate.purchaseDate}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Valid Until</p>
              <p className="font-semibold text-emerald-700">{certificate.expiresDate}</p>
            </div>
          </div>

          <div className="mt-5 rounded-2xl bg-[#f5f7fc] p-4 text-xs">
            <p className="mb-2 font-semibold text-[#080D19]">Covered Hardware</p>
            <ul className="space-y-1 text-slate-700">
              {certificate.items.map((item) => (
                <li key={item.id}>
                  • {item.product_name} × {item.quantity}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild className="h-11 rounded-full bg-[#080D19] px-6 text-white">
              <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
                Continue Shopping
              </Link>
            </Button>
            <Button asChild variant="outline" className="h-11 rounded-full px-6">
              <Link to="/contact">Contact Support</Link>
            </Button>
          </div>
        </section>
      ) : (
        <form
          onSubmit={(e) => void handleActivate(e)}
          className="space-y-5 rounded-2xl border border-border bg-white p-5 sm:p-7"
        >
          <div className="flex items-start gap-2.5 rounded-xl bg-[#f5f7fc] p-4 text-xs text-slate-700">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#245FFF]" />
            <span>
              We verify your purchase directly against your AMBLAZE order record — no paper receipt
              uploads required.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="warranty-order">Order Number *</Label>
              <Input
                id="warranty-order"
                className="h-11"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="e.g. AMB-1001"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="warranty-email">Checkout Email *</Label>
              <Input
                id="warranty-email"
                type="email"
                className="h-11"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="warranty-tracking-code">Private Tracking Code *</Label>
              <Input
                id="warranty-tracking-code"
                type="password"
                autoComplete="off"
                className="h-11 font-mono"
                value={trackingCode}
                onChange={(e) => setTrackingCode(e.target.value)}
                placeholder="Enter the code shown after checkout"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="warranty-date">Purchase Date *</Label>
              <Input
                id="warranty-date"
                type="date"
                className="h-11"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="h-11 w-full rounded-full bg-[#FF6538] px-7 text-white hover:bg-[#FF8A54] sm:w-auto"
          >
            {submitting ? "Verifying Order..." : "Activate 1-Year Warranty"}
          </Button>
        </form>
      )}
    </main>
  );
}
