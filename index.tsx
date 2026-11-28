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
          "Shop AMBLAZE wall chargers (25W, 65W, 80W) and durable fast-charging cables (Lightning, USB-C PD, 4-in-1) designed for everyday power.",
      },
      {
        property: "og:title",
        content: "AMBLAZE | Power Your Everyday — Premium Mobile Charging",
      },
      {
        property: "og:description",
        content:
          "Shop AMBLAZE wall chargers and fast-charging cables engineered for everyday life.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:title",
        content: "AMBLAZE | Power Your Everyday — Premium Mobile Charging",
      },
      {
        name: "twitter:description",
        content:
          "Shop AMBLAZE wall chargers and fast-charging cables engineered for everyday life.",
      },
    ],
  }),
  component: IndexPage,
});

function IndexPage() {
  return <HomePage />;
}
