import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/privacy-policy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy | AMBLAZE" },
      { name: "description", content: "How AMBLAZE collects, uses, and protects your data." },
    ],
  }),
  component: PrivacyPolicyPage,
});

function PrivacyPolicyPage() {
  return (
    <main className="mx-auto w-full max-w-[820px] px-5 py-12 md:py-16">
      <p className="eyebrow">AMBLAZE / POLICIES</p>
      <h1 className="text-3xl font-bold text-[#080D19] md:text-4xl">Privacy Policy</h1>
      <p className="mt-2 text-xs text-muted-foreground">Last updated: Editable placeholder</p>

      <div className="mt-8 space-y-6 rounded-2xl border border-border bg-white p-6 md:p-8 text-sm leading-relaxed text-muted-foreground">
        <section>
          <h2 className="text-base font-bold text-[#080D19]">1. Information We Collect</h2>
          <p className="mt-2">
            When you create an account, subscribe to updates, or save an order, we collect only the
            contact and delivery details you provide (such as name, email, phone, and shipping
            address).
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">2. How We Use Your Data</h2>
          <p className="mt-2">
            We use your information strictly to manage your account, process and track orders,
            respond to support requests, and send updates you opt into.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">3. Payment Information</h2>
          <p className="mt-2">
            AMBLAZE does not collect or store credit card, debit card, or UPI credentials on our
            servers.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">4. Data Rights &amp; Contact</h2>
          <p className="mt-2">
            You may request access to, correction of, or deletion of your account data at any time
            by contacting our support team.
          </p>
        </section>
      </div>
    </main>
  );
}
