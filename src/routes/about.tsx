import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Cable, ShieldCheck, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "Our Story | AMBLAZE" },
      {
        name: "description",
        content:
          "Discover AMBLAZE — POWER YOUR EVERYDAY. Engineering reliable wall chargers and durable fast-charging cables for daily life.",
      },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-[1180px] px-5 py-12 md:py-16">
      <section className="rounded-3xl bg-[#080D19] px-7 py-12 text-white md:px-14 md:py-16">
        <p className="eyebrow eyebrow--light">AMBLAZE / OUR STORY</p>
        <h1 className="text-4xl font-bold leading-tight md:text-5xl">
          POWER YOUR EVERYDAY.
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#c9d4e8]">
          AMBLAZE builds straightforward, dependable mobile charging essentials—from 25W PD and 80W
          adaptive wall chargers to 5-core braided and fast-charging cables—designed for students,
          commuters, creators, and anyone who refuses to slow down for a low battery.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button
            asChild
            className="rounded-full bg-[#FF6538] hover:bg-[#FF8A54] text-white px-7"
          >
            <Link to="/shop/{-$category}" params={{}} search={{ q: "", sort: "featured" }}>
              Explore Collection <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="rounded-full border-white/20 text-white hover:bg-white/10 px-7"
          >
            <Link to="/contact">Get in Touch</Link>
          </Button>
        </div>
      </section>

      <section className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
        <article className="rounded-2xl border border-border bg-white p-6">
          <Zap className="h-6 w-6 text-[#FF6538]" />
          <h2 className="mt-4 text-lg font-bold text-[#080D19]">Honest Specifications</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Every wattage, current rating, and connector detail listed on AMBLAZE is grounded in
            verified product listings—never inflated claims or guesswork.
          </p>
        </article>
        <article className="rounded-2xl border border-border bg-white p-6">
          <Cable className="h-6 w-6 text-[#245FFF]" />
          <h2 className="mt-4 text-lg font-bold text-[#080D19]">Durable Cable Philosophy</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            From 1m 5-core braided 4-in-1 cables to 65W Type-C PD leads, our cables are built to
            handle desks, backpacks, and everyday bends without fraying.
          </p>
        </article>
        <article className="rounded-2xl border border-border bg-white p-6">
          <ShieldCheck className="h-6 w-6 text-[#080D19]" />
          <h2 className="mt-4 text-lg font-bold text-[#080D19]">Everyday Dependability</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Whether you need a compact 25W adapter for your nightstand or an 80W fast charger for
            busy workdays, we keep the lineup focused and practical.
          </p>
        </article>
      </section>
    </main>
  );
}
