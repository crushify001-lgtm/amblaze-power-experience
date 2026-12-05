import { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
  Lock,
  MessageCircle,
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
import { registerItemWarrantyFn, type WarrantyRecord } from "@/lib/warranty.functions";
import { downloadWarrantyCertificatePdf } from "@/lib/warranty-pdf";
import { useAuth } from "./app-context";

const DEFAULT_WHATSAPP_NUMBER = "917388493786";
const RETURN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export interface OrderItemWarrantyButtonProps {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string;
  deliveredAt: string | null | undefined;
  placedAt: string;
  orderItemId: string;
  productName: string;
  existingWarranty: WarrantyRecord | null | undefined;
  onWarrantyRegistered: (warranty: WarrantyRecord) => void;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function readWarrantyField(warranty: WarrantyRecord, key: string): string | null {
  const rec = warranty as unknown as Record<string, unknown>;
  const val = rec[key];
  return typeof val === "string" && val.length > 0 ? val : null;
}

function getExpiryIso(warranty: WarrantyRecord): string {
  const direct =
    readWarrantyField(warranty, "extended_expires_at") ??
    readWarrantyField(warranty, "expires_at");
  if (direct) return direct;
  const delivered = readWarrantyField(warranty, "delivered_at") ?? new Date().toISOString();
  const d = new Date(delivered);
  if (!Number.isNaN(d.getTime())) {
    d.setMonth(d.getMonth() + 6);
    return d.toISOString();
  }
  return new Date().toISOString();
}

function extractRegisteredWarranty(res: unknown): {
  warranty: WarrantyRecord | null;
  error: string | null;
} {
  if (!res || typeof res !== "object") {
    return { warranty: null, error: "Could not activate warranty. Please try again." };
  }
  const obj = res as Record<string, unknown>;
  if (obj["ok"] === false) {
    return {
      warranty: null,
      error: typeof obj["error"] === "string" ? obj["error"] : "Warranty activation failed.",
    };
  }
  if (obj["warranty"] && typeof obj["warranty"] === "object") {
    return { warranty: obj["warranty"] as WarrantyRecord, error: null };
  }
  if (typeof obj["warranty_number"] === "string") {
    return { warranty: res as WarrantyRecord, error: null };
  }
  return { warranty: null, error: "Unexpected response from warranty server." };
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
}: OrderItemWarrantyButtonProps) {
  const { user } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [returnNoticeOpen, setReturnNoticeOpen] = useState(false);
  const [activating, setActivating] = useState(false);
  const [justActivated, setJustActivated] = useState(false);
  const [localWarranty, setLocalWarranty] = useState<WarrantyRecord | null>(null);
  const [copied, setCopied] = useState(false);

  const activeWarranty = existingWarranty ?? localWarranty;

  const deliveryAnchorIso = deliveredAt ?? null;
  const unlockInfo = useMemo(() => {
    if (orderStatus !== "delivered") {
      return { stage: 1 as const, unlockDateLabel: "" };
    }
    const anchorMs = deliveryAnchorIso
      ? new Date(deliveryAnchorIso).getTime()
      : new Date(placedAt).getTime();
    const unlockMs = anchorMs + RETURN_WINDOW_MS;
    const unlockDateLabel = formatDate(new Date(unlockMs).toISOString());
    if (Date.now() < unlockMs) {
      return { stage: 2 as const, unlockDateLabel };
    }
    return { stage: 3 as const, unlockDateLabel };
  }, [orderStatus, deliveryAnchorIso, placedAt]);

  // Hide warranty controls for cancelled or unpaid orders
  if (orderStatus === "cancelled" || paymentStatus !== "paid") {
    return null;
  }

  async function handleActivateWarranty() {
    setActivating(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        toast.error("Please sign in again to activate your extended warranty.");
        return;
      }

      const res = await registerItemWarrantyFn({
        data: {
          accessToken: token,
          orderId,
          orderItemId,
        },
      });

      const { warranty, error } = extractRegisteredWarranty(res);
      if (error || !warranty) {
        toast.error(error ?? "Could not activate extended warranty.");
        return;
      }

      setLocalWarranty(warranty);
      setJustActivated(true);
      onWarrantyRegistered(warranty);
      toast.success(`Extended Warranty ${warranty.warranty_number} activated!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not activate extended warranty.";
      toast.error(msg);
    } finally {
      setActivating(false);
    }
  }

  async function handleCopy(warrantyNumber: string) {
    try {
      await navigator.clipboard.writeText(warrantyNumber);
      setCopied(true);
      toast.success("Warranty ID copied!");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy Warranty ID.");
    }
  }

  const waNumber =
    (import.meta.env["VITE_WHATSAPP_NUMBER"] as string | undefined)?.replace(/\D/g, "") ||
    DEFAULT_WHATSAPP_NUMBER;

  const customerEmail =
    user?.email ??
    (activeWarranty ? readWarrantyField(activeWarranty, "customer_email") : null);
  const emailNote = customerEmail ? ` My account email is ${customerEmail}.` : "";

  const whatsappHref = activeWarranty
    ? `https://wa.me/${waNumber}?text=${encodeURIComponent(
        `Hi AMBLAZE Team, I would like to claim warranty service for my ${productName}. My Warranty ID is ${activeWarranty.warranty_number}.${emailNote}`,
      )}`
    : "#";

  // Stage 4: Registered & Active (Permanent State)
  if (activeWarranty) {
    return (
      <>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            setJustActivated(false);
            setModalOpen(true);
          }}
          className="h-8 rounded-full border border-emerald-600/30 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
          <span>Active: {activeWarranty.warranty_number} (View Certificate)</span>
        </Button>

        <Dialog open={modalOpen} onOpenChange={setModalOpen}>
          <DialogContent className="max-w-md overflow-hidden p-0">
            <div className="bg-[#080D19] px-6 py-5 text-white">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>ACTIVE WARRANTY</span>
              </div>
              <DialogHeader className="mt-3 text-left">
                <DialogTitle className="font-display text-xl text-white">
                  {justActivated ? "Extended Warranty Activated!" : "AMBLAZE Warranty Certificate"}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-300">
                  {justActivated
                    ? "Your +3 Months Free Website Exclusive Extension is now locked in."
                    : "Official 6-Month Replacement Coverage (3M Base + 3M Extended)."}
                </DialogDescription>
              </DialogHeader>
            </div>

            <div className="space-y-4 p-6">
              {justActivated && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                  <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Certificate issued &amp; synced to your AMBLAZE account.</span>
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-[#F7F8FA] p-4 text-xs">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Warranty ID
                    </span>
                    <strong className="font-mono text-sm font-bold text-[#080D19]">
                      {activeWarranty.warranty_number}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(activeWarranty.warranty_number)}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-300 bg-white px-3 text-[11px] font-semibold text-[#080D19] hover:bg-slate-50"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>

                <div className="mt-3 space-y-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Product
                    </span>
                    <p className="font-semibold text-[#080D19]">{productName}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Order ID
                      </span>
                      <p className="font-mono font-semibold text-[#080D19]">{orderNumber}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Valid Until
                      </span>
                      <p className="font-bold text-emerald-700">
                        {formatDate(getExpiryIso(activeWarranty))}
                      </p>
                    </div>
                  </div>
                  <div className="pt-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Coverage Status
                    </span>
                    <p className="font-semibold text-[#245FFF]">
                      3M Base + 3M Extended (Full Replacement Guarantee)
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <Button
                  type="button"
                  onClick={() => downloadWarrantyCertificatePdf(activeWarranty)}
                  className="h-11 w-full rounded-full bg-[#080D19] text-xs font-bold text-white hover:bg-[#101A2D]"
                >
                  <Download className="h-4 w-4" /> Download PDF Certificate
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="h-11 w-full rounded-full border-[#25D366] text-xs font-bold text-emerald-800 hover:bg-emerald-50"
                >
                  <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="h-4 w-4 text-[#25D366]" /> Claim Warranty on WhatsApp
                  </a>
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  // Stage 1: Before Delivery
  if (unlockInfo.stage === 1) {
    return (
      <Button
        type="button"
        size="sm"
        disabled
        title="Your order is in transit. Warranty registration unlocks 7 days after delivery."
        className="h-8 cursor-not-allowed rounded-full border border-slate-200 bg-slate-100 px-3.5 text-xs font-semibold text-slate-500"
      >
        <Lock className="h-3.5 w-3.5" />
        <span>Warranty (Delivered items only)</span>
      </Button>
    );
  }

  // Stage 2: Delivered, 7-Day Return Window Active
  if (unlockInfo.stage === 2) {
    return (
      <>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setReturnNoticeOpen(true)}
          className="h-8 rounded-full border-slate-300 bg-slate-100 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-200"
        >
          <Clock className="h-3.5 w-3.5" />
          <span>7-Day Return Period Active</span>
        </Button>

        <Dialog open={returnNoticeOpen} onOpenChange={setReturnNoticeOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <Clock className="h-4 w-4 text-[#245FFF]" /> 7-Day Return Period Active
              </DialogTitle>
              <DialogDescription className="pt-2 text-xs leading-relaxed text-slate-600">
                The 7-day return &amp; exchange window is active until{" "}
                <strong className="text-[#080D19]">{unlockInfo.unlockDateLabel}</strong>. Your +3
                Months Free Extended Warranty will unlock right here once the return window closes.
              </DialogDescription>
            </DialogHeader>
            <Button
              type="button"
              onClick={() => setReturnNoticeOpen(false)}
              className="mt-2 h-10 w-full rounded-full bg-[#080D19] text-xs font-semibold text-white"
            >
              Got it
            </Button>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  // Stage 3: Day 8+ — Unlocked & Ready (Mode A Activation Modal)
  return (
    <>
      <Button
        type="button"
        size="sm"
        onClick={() => setModalOpen(true)}
        className="h-8 rounded-full bg-[#245FFF] px-3.5 text-xs font-bold text-white shadow-sm hover:bg-[#1b4de0]"
      >
        <ShieldCheck className="h-3.5 w-3.5" />
        <span>Register Extended Warranty (+3M Free)</span>
      </Button>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md overflow-hidden p-0">
          <div className="bg-[#080D19] px-6 py-5 text-white">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#FF6538]">
              AMBLAZE Website Exclusive Bonus
            </p>
            <DialogHeader className="mt-1.5 text-left">
              <DialogTitle className="font-display text-xl text-white">
                Activate +3 Months Free Warranty
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-300">
                {productName} · Order {orderNumber}
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="space-y-4 p-6 text-xs">
            <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-900">
              <p className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                Order Number &amp; Delivery confirmed.
              </p>
              <p className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                7-Day Return window completed without returns.
              </p>
              <p className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                100% Genuine AMBLAZE purchase verified on amblaze.store.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-[#F7F8FA] p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-600">Base Standard Warranty</span>
                <strong className="text-[#080D19]">3 Months</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Website Exclusive Bonus</span>
                <strong className="text-emerald-700">+3 Months Free</strong>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="font-bold text-[#080D19]">Total Active Coverage</span>
                <strong className="font-display text-[#245FFF]">6 Months</strong>
              </div>
            </div>

            <Button
              type="button"
              disabled={activating}
              onClick={() => void handleActivateWarranty()}
              className="h-11 w-full rounded-full bg-[#FF6538] text-sm font-bold text-white shadow-md hover:bg-[#FF8A54]"
            >
              {activating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Generating Certificate...
                </>
              ) : (
                "Activate Warranty & Get Certificate"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
