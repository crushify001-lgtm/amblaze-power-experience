import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Lock,
  Mail,
  MessageCircle,
  Shield,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  registerItemWarrantyFn,
  type WarrantyRecord,
} from "@/lib/warranty.functions";
import { downloadWarrantyCertificatePdf } from "@/lib/warranty-pdf";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function addSixMonthsFormatted(iso: string): string {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + 6);
  return formatDate(d.toISOString());
}

export interface OrderItemWarrantyProps {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string;
  deliveredAt: string | null;
  placedAt: string;
  orderItemId: string;
  productName: string;
  existingWarranty: WarrantyRecord | null;
  onWarrantyRegistered: (warranty: WarrantyRecord) => void;
}

export function OrderItemWarrantyButton({
  orderId,
  orderNumber,
  orderStatus,
  paymentStatus,
  deliveredAt,
  placedAt,
  orderItemId,
  productName,
  existingWarranty,
  onWarrantyRegistered,
}: OrderItemWarrantyProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [returnNoticeOpen, setReturnNoticeOpen] = useState(false);
  const [activating, setActivating] = useState(false);
  const [justActivated, setJustActivated] = useState(false);
  const [activeWarranty, setActiveWarranty] = useState<WarrantyRecord | null>(existingWarranty);
  const [copied, setCopied] = useState(false);

  const warranty = existingWarranty ?? activeWarranty;

  // Hide completely for cancelled or unpaid orders
  if (orderStatus === "cancelled" || paymentStatus !== "paid") {
    return null;
  }

  const isDelivered = orderStatus === "delivered";
  const deliveryAnchor = deliveredAt ?? placedAt;
  const unlockTimestamp = new Date(deliveryAnchor).getTime() + SEVEN_DAYS_MS;
  const isReturnWindowActive = isDelivered && Date.now() < unlockTimestamp;
  const unlockDateLabel = formatDate(new Date(unlockTimestamp).toISOString());

  async function handleActivateWarranty() {
    setActivating(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        toast.error("Please sign in again to activate your extended warranty.");
        return;
      }

      const created = await registerItemWarrantyFn({
        data: { accessToken, orderId, orderItemId },
      });

      setActiveWarranty(created);
      setJustActivated(true);
      onWarrantyRegistered(created);
      toast.success(`Extended Warranty ${created.warranty_number} activated!`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not activate extended warranty right now.",
      );
    } finally {
      setActivating(false);
    }
  }

  function handleCopyCode(code: string) {
    void navigator.clipboard?.writeText(code);
    setCopied(true);
    toast.success("Warranty number copied!");
    window.setTimeout(() => setCopied(false), 2500);
  }

  const rawWhatsapp =
    (import.meta.env["VITE_WHATSAPP_NUMBER"] as string | undefined)?.replace(/\D/g, "") ?? "";

  const claimMessage = warranty
    ? encodeURIComponent(
        `Hi AMBLAZE Support, I need warranty assistance for ${warranty.product_name} (Warranty No: ${warranty.warranty_number}, Order: ${warranty.order_number}).`,
      )
    : "";

  const whatsappClaimUrl = rawWhatsapp
    ? `https://wa.me/${rawWhatsapp}?text=${claimMessage}`
    : `https://wa.me/?text=${claimMessage}`;

  const emailClaimUrl = warranty
    ? `mailto:support@amblaze.store?subject=${encodeURIComponent(
        `Warranty Claim — ${warranty.warranty_number}`,
      )}&body=${claimMessage}`
    : "mailto:support@amblaze.store";

  // STAGE 4: Registered & Active (Permanent State)
  if (warranty) {
    const shortTag = warranty.warranty_number.replace(/^AMB-WRT-\d{4}-/, "AMB-WRT-");
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setJustActivated(false);
            setModalOpen(true);
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-emerald-500/30 bg-[#080D19] px-3.5 text-xs font-semibold text-emerald-300 transition hover:bg-[#101A2D]"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>Active: {shortTag} (View Certificate)</span>
        </button>

        <Dialog open={modalOpen} onOpenChange={setModalOpen}>
          <DialogContent className="max-w-lg rounded-2xl p-6">
            <DialogHeader>
              <div className="mb-1 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> ACTIVE WARRANTY
                </span>
                {justActivated && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#245FFF]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#245FFF]">
                    <Sparkles className="h-3 w-3" /> +3M Free Activated!
                  </span>
                )}
              </div>
              <DialogTitle className="text-xl font-bold text-[#080D19]">
                Extended Warranty Certificate
              </DialogTitle>
              <DialogDescription>
                3 Months Base Standard + 3 Months Free Website Exclusive Extension (6 Months Total).
              </DialogDescription>
            </DialogHeader>

            <div className="mt-2 space-y-4">
              <div className="rounded-2xl border border-[#245FFF]/25 bg-[#080D19] p-4 text-[#F7F8FA]">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-300">
                  Unique Warranty Number
                </p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-lg font-bold tracking-wider text-[#F7F8FA]">
                    {warranty.warranty_number}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(warranty.warranty_number)}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-[#101A2D] px-3 text-xs font-semibold text-[#F7F8FA] ring-1 ring-slate-600/50 hover:bg-[#245FFF]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-[#f5f7fc] p-4 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-muted-foreground">Product Covered</p>
                  <p className="mt-0.5 font-semibold text-[#080D19]">{warranty.product_name}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Order ID</p>
                  <p className="mt-0.5 font-mono font-semibold text-[#080D19]">
                    {warranty.order_number}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Valid Until</p>
                  <p className="mt-0.5 font-bold text-emerald-700">
                    {formatDate(warranty.expires_at)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Coverage Plan</p>
                  <p className="mt-0.5 font-semibold text-[#080D19]">
                    3M Base + 3M Extended (Full Replacement)
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  type="button"
                  onClick={() => downloadWarrantyCertificatePdf(warranty)}
                  className="h-11 flex-1 rounded-full bg-[#080D19] text-xs font-semibold text-[#F7F8FA] hover:bg-[#101A2D]"
                >
                  <Download className="h-4 w-4" /> Download PDF Certificate
                </Button>
                <a
                  href={whatsappClaimUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-4 w-4" /> Claim via WhatsApp
                </a>
                <a
                  href={emailClaimUrl}
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-border px-4 text-xs font-semibold text-[#080D19] hover:bg-slate-50"
                >
                  <Mail className="h-4 w-4" /> Email Support
                </a>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  // STAGE 1: Before Delivery
  if (!isDelivered) {
    return (
      <button
        type="button"
        disabled
        title="Your order is in transit. Warranty registration unlocks 7 days after delivery."
        className="inline-flex h-9 cursor-not-allowed items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3.5 text-xs font-medium text-slate-400"
      >
        <Lock className="h-3.5 w-3.5" />
        <span>Warranty (Delivered items only)</span>
      </button>
    );
  }

  // STAGE 2: Delivered, 7-Day Return Window Active (Days 1–7)
  if (isReturnWindowActive) {
    return (
      <>
        <button
          type="button"
          onClick={() => setReturnNoticeOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200/80"
        >
          <Clock className="h-3.5 w-3.5 text-amber-600" />
          <span>7-Day Return Period Active</span>
        </button>

        <Dialog open={returnNoticeOpen} onOpenChange={setReturnNoticeOpen}>
          <DialogContent className="max-w-md rounded-2xl p-6">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold text-[#080D19]">
                7-Day Return &amp; Exchange Window Active
              </DialogTitle>
              <DialogDescription className="pt-2 text-sm leading-relaxed text-slate-600">
                The 7-day return &amp; exchange window is active until{" "}
                <strong className="text-[#080D19]">{unlockDateLabel}</strong>. Your{" "}
                <strong className="text-[#245FFF]">+3 Months Free Extended Warranty</strong> will
                unlock right here once the return window closes.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-3 flex justify-end">
              <Button
                type="button"
                onClick={() => setReturnNoticeOpen(false)}
                className="rounded-full bg-[#080D19] px-5 text-xs text-[#F7F8FA]"
              >
                Got it
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  // STAGE 3: Day 8+ — Unlocked & Ready (Mode A: First-Time Activation)
  return (
    <>
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#245FFF] px-4 text-xs font-semibold text-[#F7F8FA] shadow-xs transition hover:bg-[#FF6538]"
      >
        <Shield className="h-3.5 w-3.5" />
        <span>Register Extended Warranty (+3M Free)</span>
      </button>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg rounded-2xl p-6">
          <DialogHeader>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#245FFF]">
              AMBLAZE / WEBSITE EXCLUSIVE BENEFIT
            </p>
            <DialogTitle className="text-xl font-bold text-[#080D19]">
              Activate +3 Months Free Extended Warranty
            </DialogTitle>
            <DialogDescription>
              Protect your {productName} with 6 Months Total Replacement Coverage at ₹0 cost.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-2 space-y-4">
            {/* Verification Checklist */}
            <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Order {orderNumber} &amp; Delivery confirmed.</span>
              </div>
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>7-Day Return window completed without returns.</span>
              </div>
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>100% Genuine AMBLAZE purchase verified on amblaze.store.</span>
              </div>
            </div>

            {/* Coverage Calculation Preview */}
            <div className="space-y-2 rounded-2xl border border-border bg-[#f5f7fc] p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Base Standard Warranty</span>
                <strong className="text-[#080D19]">3 Months</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Website Exclusive Bonus</span>
                <strong className="text-[#245FFF]">+3 Months Free</strong>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-sm">
                <span className="font-bold text-[#080D19]">Total Active Coverage</span>
                <strong className="text-emerald-700">
                  6 Months (until {addSixMonthsFormatted(deliveryAnchor)})
                </strong>
              </div>
            </div>

            <Button
              type="button"
              disabled={activating}
              onClick={() => void handleActivateWarranty()}
              className="h-12 w-full rounded-full bg-[#FF6538] text-sm font-semibold text-[#F7F8FA] hover:bg-[#FF8A54]"
            >
              <ShieldCheck className="h-4 w-4" />
              {activating ? "Generating Certificate..." : "Activate Warranty & Get Certificate"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
