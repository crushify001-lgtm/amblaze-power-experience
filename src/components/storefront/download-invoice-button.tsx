import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { generateOrderInvoiceFn } from "@/lib/invoice.functions";

export interface DownloadInvoiceButtonProps {
  orderNumber: string;
  email?: string | null;
  label?: string;
  variant?: "primary" | "outline";
  size?: "sm" | "default";
  className?: string;
}

function triggerBase64PdfDownload(base64: string, filename: string) {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: "application/pdf" });
  const blobUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 5000);
}

export function DownloadInvoiceButton({
  orderNumber,
  email,
  label = "Download Tax Invoice",
  variant = "outline",
  size = "default",
  className,
}: DownloadInvoiceButtonProps) {
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    if (downloading) return;
    setDownloading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? null;

      const res = await generateOrderInvoiceFn({
        data: {
          orderNumber,
          ...(email ? { email } : {}),
          ...(token ? { accessToken: token } : {}),
        },
      });

      if (!res.ok) {
        toast.error(res.error || "Could not generate invoice right now.");
        return;
      }

      if (res.mode === "url") {
        window.open(res.url, "_blank", "noopener,noreferrer");
        toast.success("Invoice opened!");
      } else {
        triggerBase64PdfDownload(res.pdfBase64, res.filename);
        toast.success(`Downloaded ${res.filename}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not download invoice.";
      toast.error(msg);
    } finally {
      setDownloading(false);
    }
  }

  const baseClass =
    variant === "primary"
      ? "rounded-full bg-[#245FFF] font-semibold text-white hover:bg-[#1b4de0]"
      : "rounded-full border-[#080D19]/25 font-semibold text-[#080D19] hover:bg-[#080D19] hover:text-white";

  return (
    <Button
      type="button"
      size={size}
      variant={variant === "primary" ? "default" : "outline"}
      disabled={downloading}
      onClick={() => void handleDownload()}
      className={`${baseClass}${className ? ` ${className}` : ""}`}
    >
      {downloading ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>Generating PDF...</span>
        </>
      ) : (
        <>
          <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{label}</span>
        </>
      )}
    </Button>
  );
}
