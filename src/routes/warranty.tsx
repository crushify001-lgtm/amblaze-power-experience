import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  MessageCircle,
  Package,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { verifyWarrantyPublicFn } from "@/lib/warranty.functions";

const WARRANTY_CODE_REGEX = /^AMB-WRT-\d{4}-[A-Z0-9]{6}$/;

function sanitizeWarrantyCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
}

function formatIndianDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function computeEndDateIso(deliveredAt: string | null | undefined, fallbackExpires?: string | null): string {
  if (fallbackExpires) return fallbackExpires;
  if (!deliveredAt) return new Date().toISOString();
  const d = new Date(deliveredAt);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  d.setDate(d.getDate() + 180);
  return d.toISOString();
}

interface PublicVerifiedWarranty {
  warranty_number: string;
  product_name: string;
  delivered_at: string;
  valid_until: string;
  status: "active" | "claimed" | "void";
}

function extractPublicWarranty(raw: unknown): PublicVerifiedWarranty | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const record =
    obj["warranty"] && typeof obj["warranty"] === "object"
      ? (obj["warranty"] as Record<string, unknown>)
      : obj["found"] === false
        ? null
        : obj;

  if (!record) return null;
  const warrantyNumber = record["warranty_number"];
  if (typeof warrantyNumber !== "string" || !warrantyNumber) return null;

  const productName =
    typeof record["product_name"] === "string" && record["product_name"]
      ? record["product_name"]
      : "AMBLAZE Product";
  const deliveredAt =
    typeof record["delivered_at"] === "string" && record["delivered_at"]
      ? record["delivered_at"]
      : new Date().toISOString();
  const rawExpiry =
    typeof record["extended_expires_at"] === "string" && record["extended_expires_at"]
      ? record["extended_expires_at"]
      : typeof record["expires_at"] === "string" && record["expires_at"]
        ? record["expires_at"]
        : null;
  const rawStatus =
    typeof record["status"] === "string" ? record["status"].toLowerCase() : "active";
  const status: "active" | "claimed" | "void" =
    rawStatus === "claimed" || rawStatus === "void" ? rawStatus : "active";

  // Strictly non-PII fields only — never read or expose buyer name, email, phone, address, or totals
  return {
    warranty_number: warrantyNumber,
    product_name: productName,
    delivered_at: deliveredAt,
    valid_until: computeEndDateIso(deliveredAt, rawExpiry),
    status,
  };
}

export const Route = createFileRoute("/warranty")({
  validateSearch: (search: Record<string, unknown>): { code?: string } => {
    const raw = typeof search["code"] === "string" ? sanitizeWarrantyCode(search["code"]) : "";
    return raw ? { code: raw } : {};
  },
  head: () => ({
    meta: [
      { title: "Warranty Verification & Extended Coverage | AMBLAZE" },
      {
        name: "description",
        content:
          "Verify your AMBLAZE Extended Warranty Certificate (3 Months Standard + 3 Months Free Website Exclusive = 6 Months Total Coverage).",
      },
    ],
  }),
  component: WarrantyVerificationPage,
});

function WarrantyVerificationPage() {
  const search = Route.useSearch();
  const initialCode = search.code ?? "";

  const [codeInput, setCodeInput] = useState(initialCode);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState<PublicVerifiedWarranty | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const runVerification = useCallback(async (rawCode: string) => {
    const cleaned = sanitizeWarrantyCode(rawCode);
    setCodeInput(cleaned);
    setFormatError(null);
    setNotFoundCode(null);
    setVerified(null);

    if (!WARRANTY_CODE_REGEX.test(cleaned)) {
      setFormatError(
        "Enter a valid AMBLAZE Warranty ID in the format AMB-WRT-YYYY-XXXXXX (e.g. AMB-WRT-2026-9F4K2B).",
      );
      return;
    }

    setVerifying(true);
    try {
      const res = await verifyWarrantyPublicFn({
        data: { warrantyNumber: cleaned },
      });
      const parsed = extractPublicWarranty(res);
      if (!parsed) {
        setNotFoundCode(cleaned);
      } else {
        setVerified(parsed);
      }
    } catch {
      setNotFoundCode(cleaned);
    } finally {
      setVerifying(false);
    }
  }, []);

  // Auto-verify immediately when arriving via QR code (?code=AMB-WRT-...)
  useEffect(() => {
    if (initialCode) {
      setCodeInput(initialCode);
      void runVerification(initialCode);
    }
  }, [initialCode, runVerification]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runVerification(codeInput);
  }

  async function handleCopyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      toast.success("Warranty ID copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy Warranty ID.");
    }
  }

  const isExpired = verified
    ? new Date(verified.valid_until).getTime() < Date.now()
    : false;

  const rawWaNumber =
    (import.meta.env["VITE_WHATSAPP_NUMBER"] as string | undefined)?.replace(/\D/g, "") ||
    "919999999999";

  const whatsappClaimHref = verified
    ? `https://wa.me/${rawWaNumber}?text=${encodeURIComponent(
        `Hi AMBLAZE Team, I would like to claim warranty service for my ${verified.product_name}. My Warranty ID is ${verified.warranty_number}.`,
      )}`
    : "#";

  const statusMeta = !verified
    ? null
    : verified.status === "void"
      ? {
          label: "Void / Cancelled",
          badgeClass: "bg-red-500/15 text-red-700 border-red-200",
          icon: <Ban className="h-4 w-4 text-red-600" aria-hidden="true" />,
        }
      : verified.status === "claimed"
        ? {
            label: "Replacement Claimed",
            badgeClass: "bg-amber-500/15 text-amber-800 border-amber-200",
            icon: <Wrench className="h-4 w-4 text-amber-600" aria-hidden="true" />,
          }
        : isExpired
          ? {
              label: "Expired",
              badgeClass: "bg-slate-200 text-slate-700 border-slate-300",
              icon: <Clock className="h-4 w-4 text-slate-600" aria-hidden="true" />,
            }
          : {
              label: "Verified Active (3M Base + 3M Extended)",
              badgeClass: "bg-emerald-500/15 text-emerald-800 border-emerald-200",
              icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />,
            };

  return (
    <main className="mx-auto w-full max-w-[780px] px-4 py-10 sm:px-6 md:py-16">
      {/* Header */}
      <div className="mb-8 border-b border-border pb-6">
        <p className="eyebrow">AMBLAZE / PRODUCT PROTECTION</p>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#080D19] sm:text-3xl md:text-4xl">
          Warranty Certificate Verification
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Verify any AMBLAZE Extended Warranty Certificate (3 Months Standard + 3 Months Free
          Website Exclusive Extension = 6 Months Total Coverage).
        </p>
      </div>

      {/* Verification Search Bar */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-border bg-white p-4 shadow-xs sm:p-6"
      >
        <label
          htmlFor="warranty-code-input"
          className="mb-2 block text-xs font-bold uppercase tracking-wider text-[#080D19]"
        >
          Warranty Certificate ID
        </label>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="warranty-code-input"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={codeInput}
              onChange={(e) => setCodeInput(sanitizeWarrantyCode(e.target.value))}
              placeholder="AMB-WRT-2026-9F4K2B"
              className="h-11 pl-10 font-mono text-sm uppercase tracking-wider"
            />
          </div>
          <Button
            type="submit"
            disabled={verifying}
            className="h-11 shrink-0 rounded-xl bg-[#080D19] px-6 text-sm font-semibold text-white hover:bg-[#101A2D]"
          >
            {verifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Verifying...
              </>
            ) : (
              "Verify Certificate"
            )}
          </Button>
        </div>

        {formatError && (
          <p className="mt-3 flex items-start gap-2 text-xs font-medium text-amber-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formatError}</span>
          </p>
        )}
      </form>

      {/* Non-Intrusive Auto-Verification Loading State */}
      {verifying && (
        <div className="mt-6 flex items-center justify-center gap-3 rounded-2xl border border-[#245FFF]/20 bg-[#F7F8FA] p-6 text-sm font-semibold text-[#080D19]">
          <Loader2 className="h-5 w-5 animate-spin text-[#245FFF]" aria-hidden="true" />
          <span>Verifying certificate authenticity...</span>
        </div>
      )}

      {/* Not Found / Invalid State */}
      {!verifying && notFoundCode && (
        <section
          role="alert"
          className="mt-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50/80 p-5 text-sm text-red-900"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
          <div>
            <p className="font-bold">Certificate Not Found</p>
            <p className="mt-1 text-xs leading-relaxed text-red-800">
              No genuine AMBLAZE warranty certificate matched{" "}
              <strong className="font-mono">{notFoundCode}</strong>. If you recently registered,
              please allow a moment or verify the code on your invoice.
            </p>
          </div>
        </section>
      )}

      {/* Verified High-Contrast AMBLAZE Status Card (Zero PII) */}
      {!verifying && verified && statusMeta && (
        <section className="mt-6 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-md">
          {/* Dark Obsidian Top Header */}
          <div className="bg-[#080D19] px-6 py-5 text-white">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#245FFF]/20 text-[#245FFF]">
                  <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    AMBLAZE Official Verification
                  </p>
                  <p className="font-mono text-base font-bold tracking-wider text-white sm:text-lg">
                    {verified.warranty_number}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyId(verified.warranty_number)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copied ? "Copied" : "Copy ID"}</span>
              </button>
            </div>
          </div>

          <div className="space-y-6 p-6">
            {/* Status Badge */}
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold ${statusMeta.badgeClass}`}
            >
              {statusMeta.icon}
              <span>{statusMeta.label}</span>
            </div>

            {/* Verified Device & Coverage Details */}
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200/80 bg-[#F7F8FA] p-4 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Covered Product
                </span>
                <p className="mt-1 font-display text-base font-bold text-[#080D19]">
                  {verified.product_name}
                </p>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Delivery Date
                </span>
                <p className="mt-1 text-sm font-bold text-[#080D19]">
                  {formatIndianDate(verified.delivered_at)}
                </p>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Valid Until (180 Days)
                </span>
                <p className="mt-1 text-sm font-bold text-emerald-700">
                  {formatIndianDate(verified.valid_until)}
                </p>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Coverage Plan
                </span>
                <p className="mt-1 text-sm font-bold text-[#245FFF]">3M Base + 3M Free</p>
              </div>
            </div>

            {/* 180-Day Coverage Visual Bar */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#080D19]">
                Coverage Breakdown (180 Days Total)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-slate-200 bg-[#080D19] p-3 text-white">
                  <div className="h-1.5 w-full rounded-full bg-[#245FFF]" />
                  <p className="mt-2 text-xs font-bold">Days 1–90</p>
                  <p className="text-[11px] text-slate-300">Standard Replacement Coverage</p>
                </div>
                <div className="rounded-xl border border-[#245FFF]/30 bg-[#101A2D] p-3 text-white">
                  <div className="h-1.5 w-full rounded-full bg-[#FF6538]" />
                  <p className="mt-2 text-xs font-bold">Days 91–180</p>
                  <p className="text-[11px] text-slate-300">
                    AMBLAZE Website Exclusive Extended Shield
                  </p>
                </div>
              </div>
            </div>

            {/* 1-Tap WhatsApp Claim & Account Actions */}
            <div className="flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row">
              <Button
                asChild
                className="min-h-[46px] flex-1 rounded-full bg-[#25D366] px-6 text-sm font-bold text-white hover:bg-[#1ebe5d]"
              >
                <a href={whatsappClaimHref} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> Claim Warranty on
                  WhatsApp
                </a>
              </Button>
              <Button
                asChild
                variant="outline"
                className="min-h-[46px] rounded-full border-[#080D19]/25 px-6 text-sm font-semibold text-[#080D19]"
              >
                <Link to="/account/orders">
                  <Package className="h-4 w-4" aria-hidden="true" /> Go to Your Orders
                </Link>
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* How to Activate Extended Warranty Info Card */}
      <section className="mt-8 rounded-2xl border border-border bg-[#F7F8FA] p-5 text-xs leading-relaxed text-slate-600 sm:p-6">
        <p className="font-display text-sm font-bold text-[#080D19]">
          Need to activate your +3 Months Free Extended Warranty?
        </p>
        <p className="mt-1.5">
          Extended Warranty unlocks automatically 7 days after delivery (once the 7-day return
          window closes). Sign in to{" "}
          <Link to="/account/orders" className="font-semibold text-[#245FFF] underline">
            Your Orders
          </Link>{" "}
          and tap <strong>Register Extended Warranty (+3M Free)</strong> on your delivered item to
          generate your unique certificate and PDF instantly.
        </p>
      </section>
    </main>
  );
}
