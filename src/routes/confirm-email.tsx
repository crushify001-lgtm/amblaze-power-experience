import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Mail, ShieldAlert, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { recordGuestEmailDecisionFn } from "@/lib/razorpay.functions";

const VERIFIED_GUEST_EMAIL_KEY = "amblaze_verified_guest_email";
const VERIFICATION_CHANNEL = "amblaze_email_verification";

export const Route = createFileRoute("/confirm-email")({
  head: () => ({
    meta: [
      { title: "Confirm Your Email | AMBLAZE" },
      {
        name: "description",
        content: "Confirm your email address to complete your AMBLAZE order.",
      },
      { property: "og:title", content: "Confirm Your Email | AMBLAZE" },
      {
        property: "og:description",
        content: "Confirm your email address to complete your AMBLAZE order.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ConfirmEmailPage,
});

type DecisionState = "awaiting" | "confirmed" | "denied";

function broadcastVerificationEvent(payload: { type: "confirmed" | "denied"; email: string }) {
  if (typeof window === "undefined") return;
  try {
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel(VERIFICATION_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    }
  } catch {
    // Fallback handled by server DB verification + localStorage
  }
}

function ConfirmEmailPage() {
  const [targetEmail, setTargetEmail] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [decision, setDecision] = useState<DecisionState>("awaiting");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const queryEmail = params.get("email")?.trim().toLowerCase() ?? "";
    const queryToken = params.get("verificationToken") ?? "";
    if (queryEmail) {
      setTargetEmail(queryEmail);
    }
    setVerificationToken(queryToken);

    void supabase.auth.getSession().then(({ data }) => {
      const sessionEmail = data.session?.user?.email?.trim().toLowerCase() ?? "";
      if (sessionEmail) {
        setTargetEmail((prev) => prev || sessionEmail);
      }
    });
  }, []);

  async function handleConfirm() {
    setBusy(true);
    setErrorMessage(null);
    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token ?? null;
      const verifiedEmail = data.session?.user?.email?.trim().toLowerCase() ?? "";

      if (!verifiedEmail || !accessToken || !verificationToken) {
        setErrorMessage("We could not detect the email address from this confirmation link.");
        return;
      }

      // Persist verification in PostgreSQL so isolated mobile WebViews (Gmail / Apple Mail)
      // sync reliably back to Chrome or Safari checkout tabs.
      await recordGuestEmailDecisionFn({
        data: {
          email: verifiedEmail,
          decision: "confirmed",
          accessToken,
          verificationToken,
        },
      });

      if (typeof window !== "undefined") {
        window.localStorage.setItem(VERIFIED_GUEST_EMAIL_KEY, verifiedEmail);
        broadcastVerificationEvent({ type: "confirmed", email: verifiedEmail });
      }

      setTargetEmail(verifiedEmail);
      setDecision("confirmed");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not complete email confirmation. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDeny() {
    setBusy(true);
    setErrorMessage(null);
    try {
      const cleanedEmail = targetEmail.trim().toLowerCase();
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token ?? "";
      const sessionEmail = data.session?.user?.email?.trim().toLowerCase() ?? "";
      if (!cleanedEmail || !accessToken || !verificationToken || sessionEmail !== cleanedEmail) {
        throw new Error("Open the confirmation link from the email address being verified.");
      }

      await recordGuestEmailDecisionFn({
        data: {
          email: cleanedEmail,
          decision: "denied",
          accessToken,
          verificationToken,
        },
      });

      await supabase.auth.signOut();
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(VERIFIED_GUEST_EMAIL_KEY);
        broadcastVerificationEvent({ type: "denied", email: cleanedEmail });
      }
      setDecision("denied");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not cancel this confirmation request.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-[78vh] w-full items-center justify-center bg-[#080D19] px-4 py-12 font-['Manrope',sans-serif] text-[#F7F8FA]">
      <section className="w-full max-w-[480px] rounded-3xl border border-[#245FFF]/25 bg-[#101A2D] p-7 shadow-2xl sm:p-9">
        <div className="mb-6 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#4789FF]">
            AMBLAZE / EMAIL VERIFICATION
          </p>
          <h1 className="mt-2 font-['Space_Grotesk',sans-serif] text-2xl font-bold tracking-tight text-[#F7F8FA] sm:text-3xl">
            Do you want to confirm your email?
          </h1>

          {targetEmail && (
            <div className="mt-4 inline-flex max-w-full items-center gap-2 rounded-full border border-[#245FFF]/35 bg-[#080D19]/80 px-4 py-1.5 text-xs font-semibold text-[#F7F8FA]">
              <Mail className="h-3.5 w-3.5 shrink-0 text-[#4789FF]" />
              <span className="truncate">{targetEmail}</span>
            </div>
          )}
        </div>

        {errorMessage && (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-center text-xs text-rose-200">
            {errorMessage}
          </div>
        )}

        {decision === "awaiting" && (
          <div className="space-y-5">
            <p className="text-center text-sm leading-relaxed text-slate-300">
              Confirm this address to unlock your shipping details and complete your AMBLAZE order.
              If you did not request this verification, choose Deny.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirm()}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-medium text-[#F7F8FA] transition hover:bg-emerald-500 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {busy ? "Confirming..." : "Confirm"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeny()}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-rose-500/30 bg-rose-600/20 px-6 py-2.5 text-sm font-medium text-rose-300 transition hover:bg-rose-600 hover:text-[#F7F8FA] disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" />
                Deny
              </button>
            </div>
          </div>
        )}

        {decision === "confirmed" && (
          <div className="space-y-5 text-center">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
              <CheckCircle2 className="mx-auto mb-2 h-7 w-7 text-emerald-400" />
              <p className="font-semibold text-emerald-200">
                Email verified! Switch back to your browser tab with your cart to complete checkout.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Your checkout page will unlock automatically. If you opened this link inside an
                email app (like Gmail or Mail), switch back to Chrome or Safari so your saved bag
                stays intact.
              </p>
            </div>
            <Link
              to="/checkout"
              className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#245FFF] px-6 py-2.5 text-sm font-semibold text-[#F7F8FA] transition hover:bg-[#4789FF]"
            >
              Return to Checkout
            </Link>
          </div>
        )}

        {decision === "denied" && (
          <div className="space-y-5 text-center">
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
              <ShieldAlert className="mx-auto mb-2 h-7 w-7 text-rose-400" />
              <p className="font-semibold">
                Verification Denied. This confirmation request has been cancelled.
              </p>
              <p className="mt-1.5 text-xs text-rose-200/80">
                You can request a new verification link from the checkout page once the cooldown
                finishes.
              </p>
            </div>
            <Link
              to="/checkout"
              className="inline-flex h-11 w-full items-center justify-center rounded-lg border border-[#245FFF]/40 bg-[#080D19] px-6 py-2.5 text-sm font-semibold text-[#F7F8FA] transition hover:bg-[#080D19]/70"
            >
              Return to Checkout
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
