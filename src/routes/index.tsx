import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/components/storefront/home";
import { productsQueryOptions, publicSettingsQueryOptions } from "@/lib/catalog";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(productsQueryOptions),
      context.queryClient.ensureQueryData(publicSettingsQueryOptions),
    ]);
  },
  head: () => ({
    meta: [
      { title: "AMBLAZE | Power Your Everyday — Premium Mobile Charging" },
      {
        name: "description",
        content:
          "Shop AMBLAZE 80W, 65W, 25W PD fast chargers and durable 5-core fast-charging cables.",
      },
      {
        property: "og:title",
        content: "AMBLAZE | Power Your Everyday — Premium Mobile Charging",
      },
      {
        property: "og:description",
        content:
          "Shop AMBLAZE 80W, 65W, 25W PD fast chargers and durable 5-core fast-charging cables.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: IndexPage,
});

function IndexPage() {
  return <HomePage />;
}
