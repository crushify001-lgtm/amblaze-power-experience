import { createFileRoute } from "@tanstack/react-router";
import { ShopPage, type ShopSearchState } from "@/components/storefront/catalog-pages";
import { productsQueryOptions } from "@/lib/catalog";

const VALID_SORTS = new Set(["featured", "price-low", "price-high", "name"]);

export const Route = createFileRoute("/shop/{-$category}")({
  validateSearch: (search: Record<string, unknown>): ShopSearchState => ({
    q: typeof search["q"] === "string" ? search["q"] : "",
    sort:
      typeof search["sort"] === "string" && VALID_SORTS.has(search["sort"])
        ? search["sort"]
        : "featured",
  }),
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(productsQueryOptions);
  },
  head: ({ params }) => {
    const label =
      params.category === "chargers"
        ? "Wall Chargers"
        : params.category === "cables"
          ? "Charging Cables"
          : "Shop All";
    return {
      meta: [
        { title: `${label} | AMBLAZE` },
        {
          name: "description",
          content: `Browse AMBLAZE ${label.toLowerCase()} — verified fast-charging essentials built for everyday life.`,
        },
      ],
    };
  },
  component: ShopRouteComponent,
});

function ShopRouteComponent() {
  const { category } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  function handleSearchChange(next: Partial<ShopSearchState>) {
    void navigate({
      params: category ? { category } : {},
      search: (prev) => ({
        q: next.q !== undefined ? next.q : prev.q,
        sort: next.sort !== undefined ? next.sort : prev.sort,
      }),
      replace: true,
    });
  }

  return (
    <ShopPage
      {...(category ? { category } : {})}
      search={search}
      onSearchChange={handleSearchChange}
    />
  );
}
