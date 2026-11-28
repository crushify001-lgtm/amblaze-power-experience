import { createFileRoute } from "@tanstack/react-router";
import { ProductDetailPage } from "@/components/storefront/catalog-pages";
import { productsQueryOptions } from "@/lib/catalog";

export const Route = createFileRoute("/product/$slug")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(productsQueryOptions);
  },
  head: ({ params }) => ({
    meta: [
      { title: `${params.slug.replace(/-/g, " ").toUpperCase()} | AMBLAZE` },
      {
        name: "description",
        content: "View verified specifications, product gallery, and customer reviews on AMBLAZE.",
      },
    ],
  }),
  component: ProductRouteComponent,
});

function ProductRouteComponent() {
  const { slug } = Route.useParams();
  return <ProductDetailPage slug={slug} />;
}
