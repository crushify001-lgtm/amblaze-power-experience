import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service | AMBLAZE" },
      { name: "description", content: "Terms and conditions governing use of the AMBLAZE store." },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-[820px] px-5 py-12 md:py-16">
      <p className="eyebrow">AMBLAZE / POLICIES</p>
      <h1 className="text-3xl font-bold text-[#080D19] md:text-4xl">Terms of Service</h1>
      <p className="mt-2 text-xs text-muted-foreground">Last updated: Editable placeholder</p>

      <div className="mt-8 space-y-6 rounded-2xl border border-border bg-white p-6 md:p-8 text-sm leading-relaxed text-muted-foreground">
        <section>
          <h2 className="text-base font-bold text-[#080D19]">1. Use of the Storefront</h2>
          <p className="mt-2">
            By accessing or using the AMBLAZE website, you agree to comply with these terms and all
            applicable laws.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">2. Product Information &amp; Pricing</h2>
          <p className="mt-2">
            We strive to display accurate specifications, imagery, and INR pricing. Prices and
            availability are subject to change without prior notice.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">3. Orders &amp; Pre-Payment Stage</h2>
          <p className="mt-2">
            Draft orders submitted prior to live payment gateway activation do not constitute a
            completed financial transaction and are not marked as paid.
          </p>
        </section>
        <section>
          <h2 className="text-base font-bold text-[#080D19]">4. Intellectual Property</h2>
          <p className="mt-2">
            All AMBLAZE trademarks, branding, and site content remain the property of AMBLAZE and
            may not be reproduced without written permission.
          </p>
        </section>
      </div>
    </main>
  );
}
