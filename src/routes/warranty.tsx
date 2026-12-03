import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, CheckCircle2, Copy, Download, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verifyWarrantyPublicFn, type WarrantyRecord } from "@/lib/warranty.functions";
import { downloadWarrantyCertificatePdf } from "@/lib/warranty-pdf";

export const Route = createFileRoute("/warranty")({
  head: () => ({
    meta: [
      { title: "Extended Warranty Verification | AMBLAZE" },
      {
        name: "description",
        content:
          "Verify your AMBLAZE +3 Months Free Extended Warranty (6 Months Total Coverage) certificate.",
      },
    ],
  }),
  component: WarrantyVerificationPage,
});

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function WarrantyVerificationPage() {
  const [warrantyCode, setWarrantyCode] = useState("");
  const [searching, setSearching] = useState(false);
  const [verifiedRecord, setVerifiedRecord] = useState<WarrantyRecord | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);

  async function runVerify(rawCode: string) {
    const cleaned = rawCode.trim().toUpperCase();
    if (!/^AMB-WRT-\d{4}-[A-Z0-9]{6}$/.test(cleaned)) {
      toast.error("Enter a valid Warranty Number (e.g. AMB-WRT-2026-9F4K2B).");
      return;
    }
    setSearching(true);
    setNotFound(false);
    try {
      const record = await verifyWarrantyPublicFn({ data: { warrantyNumber: cleaned } });
      setSearching(false);
      if (!record) {
        setVerifiedRecord(null);
        setNotFound(true);
        return;
      }
      setVerifiedRecord(record);
    } catch {
      setSearching(false);
      toast.error("Unable to verify that warranty certificate right now.");
    }
  }

  // Auto-verify when scanned from the PDF certificate QR code (?code=AMB-WRT-...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const code = new URLSearchParams(window.location.search).get("code")?.trim() ?? "";
    if (code) {
      setWarrantyCode(code.toUpperCase());
      void runVerify(code);
    }
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runVerify(warrantyCode);
  }

  return (
    <main className="mx-auto w-full max-w-[780px] px-4 py-10 sm:px-6 md:py-16">
      <div className="mb-8 border-b border-border pb-6">
        <p className="eyebrow">AMBLAZE / PRODUCT PROTECTION</p>
        <h1 className="text-2xl font-bold text-[#080D19] sm:text-3xl md:text-4xl">
          Extended Warranty (+3 Months Free)
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Every genuine AMBLAZE order includes <strong>3 Months Standard Warranty</strong> plus a{" "}
          <strong>+3 Months Free Website Exclusive Extension (6 Months Total)</strong> unlocked in{" "}
          <Link to="/account/orders" className="font-semibold text-[#245FFF] underline">
            Your Orders
          </Link>{" "}
          7 days after delivery.
        </p>
      </div>

      {/* Verify an Existing Certificate */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-border bg-white p-5 sm:p-6"
      >
        <div className="flex items-start gap-2.5 rounded-xl bg-[#f5f7fc] p-4 text-xs text-slate-700">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#245FFF]" />
          <span>
            Have a warranty certificate? Enter your unique Warranty Number below (or scan the QR
            code on your PDF certificate) to verify authenticity and remaining coverage.
          </span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="verify-warranty-code">Warranty Number</Label>
            <Input
              id="verify-warranty-code"
              className="h-11 font-mono uppercase"
              value={warrantyCode}
              onChange={(e) => setWarrantyCode(e.target.value)}
              placeholder="e.g. AMB-WRT-2026-9F4K2B"
            />
          </div>
          <Button
            type="submit"
            disabled={searching}
            className="h-11 rounded-full bg-[#080D19] px-7 text-[#F7F8FA] hover:bg-[#101A2D]"
          >
            {searching ? "Verifying..." : "Verify Certificate"}
          </Button>
        </div>
      </form>

      {notFound && (
        <div className="mt-6 rounded-2xl border border-border bg-white p-7 text-center text-sm text-muted-foreground">
          No AMBLAZE warranty certificate matched <strong>{warrantyCode.toUpperCase()}</strong>.
        </div>
      )}

      {verifiedRecord && (
        <section className="mt-6 rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  {verifiedRecord.status === "active"
                    ? "Verified Active (3M Base + 3M Extended)"
                    : verifiedRecord.status === "claimed"
                      ? "Replacement Claimed"
                      : "Warranty Void"}
                </p>
                <h2 className="font-mono text-xl font-bold text-[#080D19]">
                  {verifiedRecord.warranty_number}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(verifiedRecord.warranty_number);
                setCopied(true);
                toast.success("Warranty ID copied!");
                window.setTimeout(() => setCopied(false), 2500);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-semibold text-[#080D19] hover:bg-slate-50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy ID"}
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground">Covered Product</p>
              <p className="font-semibold text-[#080D19]">{verifiedRecord.product_name}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Order Reference</p>
              <p className="font-mono font-semibold text-[#080D19]">{verifiedRecord.order_number}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Delivery Date</p>
              <p className="font-semibold text-[#080D19]">
                {formatDate(verifiedRecord.delivered_at)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Valid Until (6 Months Total)</p>
              <p className="font-semibold text-emerald-700">
                {formatDate(verifiedRecord.expires_at)}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              type="button"
              onClick={() => downloadWarrantyCertificatePdf(verifiedRecord)}
              className="h-11 rounded-full bg-[#080D19] px-6 text-[#F7F8FA]"
            >
              <Download className="h-4 w-4" /> Download PDF Certificate
            </Button>
            <Button asChild variant="outline" className="h-11 rounded-full px-6">
              <Link to="/account/orders">Go to Your Orders</Link>
            </Button>
          </div>
        </section>
      )}
    </main>
  );
}
