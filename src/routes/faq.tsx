import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/faq")({
  head: () => ({
    meta: [
      { title: "Frequently Asked Questions | AMBLAZE" },
      {
        name: "description",
        content: "Answers to common questions about AMBLAZE chargers, cables, and warranty.",
      },
    ],
  }),
  component: FaqPage,
});

const FAQ_ITEMS = [
  {
    id: "wattage",
    question: "How do I choose between 25W, 65W, and 80W wall chargers?",
    answer:
      "Check your device's maximum supported charging input. A 25W PD charger is ideal for most smartphones and earbuds, while 65W and 80W adaptive fast chargers are suited for high-wattage phones and multi-device daily setups.",
  },
  {
    id: "compatibility",
    question: "Will an AMBLAZE charger work safely with my phone or tablet?",
    answer:
      "Modern smartphones negotiate power with the charger automatically. Always match your device's supported charging protocol (USB PD or Adaptive Fast Charging) and pair it with a properly rated cable.",
  },
  {
    id: "cables",
    question: "Which AMBLAZE cable should I pick?",
    answer:
      "Choose the 27W Type-C to Lightning cable for Lightning iPhones/iPads, the 65W Type-C to C PD cable for USB-C devices, the 65W USB-A to C cable for traditional USB-A ports, or the 4-in-1 braided cable if you carry multiple devices.",
  },
  {
    id: "payments",
    question: "Why does checkout say payments are coming soon?",
    answer:
      "We are finalizing our online payment gateway integration. You can currently browse the catalog, build your bag, and save a draft order without entering any card or UPI details.",
  },
  {
    id: "warranty",
    question: "How do warranty claims and returns work?",
    answer:
      "Warranty terms vary by listing and are shown on each product page where specified. Visit our Return Policy page or contact support with your order number for assistance.",
  },
] as const;

function FaqPage() {
  return (
    <main className="mx-auto w-full max-w-[900px] px-5 py-12 md:py-16">
      <div className="mb-10 border-b border-border pb-6">
        <p className="eyebrow">AMBLAZE / HELP CENTER</p>
        <h1 className="text-3xl font-bold text-[#080D19] md:text-4xl">
          Frequently Asked Questions
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Clear answers on wattage, fast-charging protocols, cable connectors, and orders.
        </p>
      </div>

      <Accordion
        type="single"
        collapsible
        className="rounded-2xl border border-border bg-white px-6"
      >
        {FAQ_ITEMS.map((item) => (
          <AccordionItem key={item.id} value={item.id}>
            <AccordionTrigger className="text-left font-semibold text-[#080D19]">
              {item.question}
            </AccordionTrigger>
            <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
              {item.answer}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-white p-6">
        <div>
          <h2 className="font-bold text-[#080D19]">Still have a question?</h2>
          <p className="text-sm text-muted-foreground">Our support team is happy to help.</p>
        </div>
        <Button asChild variant="outline" className="rounded-full">
          <Link to="/contact">Contact Support</Link>
        </Button>
      </div>
    </main>
  );
}
