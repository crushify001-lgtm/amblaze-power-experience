import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { CatalogProduct } from "@/lib/catalog";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

interface CartLine {
  slug: string;
  quantity: number;
}

interface CartContextValue {
  items: CartLine[];
  itemCount: number;
  isCartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  add: (product: CatalogProduct) => void;
  remove: (slug: string) => void;
  setQuantity: (slug: string, quantity: number) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const CartContext = createContext<CartContextValue | null>(null);
const CART_STORAGE_KEY = "amblaze.cart.v1";
const CART_OWNER_KEY = "amblaze.cart.owner.v1";

function safeCartValue(): CartLine[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    const deduped = new Map<string, number>();
    for (const entry of parsed) {
      if (typeof entry !== "object" || entry === null) continue;
      const item = entry as Record<string, unknown>;
      if (typeof item["slug"] !== "string" || typeof item["quantity"] !== "number") continue;
      if (!Number.isInteger(item["quantity"]) || item["quantity"] < 1) continue;
      deduped.set(item["slug"], Math.min(99, item["quantity"]));
    }
    return [...deduped.entries()].map(([slug, quantity]) => ({ slug, quantity }));
  } catch {
    return [];
  }
}

async function accountCartId(userId: string): Promise<string> {
  const { data, error } = await supabase
    .from("carts")
    .upsert({ user_id: userId }, { onConflict: "user_id" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function loadOrMergeAccountCart(
  userId: string,
  guestItems: CartLine[],
  shouldMergeGuestItems: boolean,
): Promise<CartLine[]> {
  const cartId = await accountCartId(userId);
  const { data: existingItems, error: existingError } = await supabase
    .from("cart_items")
    .select("product_id, quantity")
    .eq("cart_id", cartId);
  if (existingError) throw existingError;

  const existingIds = (existingItems ?? []).map((item) => item.product_id);
  const existingProducts = existingIds.length
    ? await supabase
        .from("products")
        .select("id, slug, stock_qty")
        .in("id", existingIds)
        .eq("is_active", true)
    : { data: [], error: null };
  if (existingProducts.error) throw existingProducts.error;

  const quantities = new Map<string, number>();
  for (const item of existingItems ?? []) {
    const product = existingProducts.data?.find((candidate) => candidate.id === item.product_id);
    if (!product) continue;
    const maxAllowed = product.stock_qty !== null ? Math.max(0, product.stock_qty) : 99;
    const clamped = Math.min(99, maxAllowed, Math.max(1, item.quantity));
    if (clamped > 0) {
      quantities.set(product.slug, clamped);
    }
  }

  // Only merge guest localStorage items ONCE when a guest signs in.
  // Never re-add an already-synced account cart on page refreshes.
  if (shouldMergeGuestItems && guestItems.length > 0) {
    for (const item of guestItems) {
      quantities.set(item.slug, Math.min(99, (quantities.get(item.slug) ?? 0) + item.quantity));
    }
  }

  const slugs = [...quantities.keys()];
  if (slugs.length === 0) return [];

  const products = await supabase
    .from("products")
    .select("id, slug, stock_qty")
    .in("slug", slugs)
    .eq("is_active", true);
  if (products.error) throw products.error;

  const rows = (products.data ?? []).flatMap((product) => {
    const rawQty = quantities.get(product.slug);
    if (!rawQty) return [];
    const maxAllowed = product.stock_qty !== null ? Math.max(0, product.stock_qty) : 99;
    const clampedQty = Math.min(99, maxAllowed, rawQty);
    return clampedQty > 0 ? [{ cart_id: cartId, product_id: product.id, quantity: clampedQty }] : [];
  });

  if (shouldMergeGuestItems && rows.length > 0) {
    const { error } = await supabase
      .from("cart_items")
      .upsert(rows, { onConflict: "cart_id,product_id" });
    if (error) throw error;
  }

  return rows.flatMap((row) => {
    const product = products.data?.find((candidate) => candidate.id === row.product_id);
    return product ? [{ slug: product.slug, quantity: row.quantity }] : [];
  });
}

async function persistAccountCart(userId: string, items: CartLine[]): Promise<void> {
  const cartId = await accountCartId(userId);
  const slugs = items.map((item) => item.slug);
  const products = slugs.length
    ? await supabase.from("products").select("id, slug").in("slug", slugs).eq("is_active", true)
    : { data: [], error: null };
  if (products.error) throw products.error;

  const rows = (products.data ?? []).flatMap((product) => {
    const line = items.find((item) => item.slug === product.slug);
    return line ? [{ cart_id: cartId, product_id: product.id, quantity: line.quantity }] : [];
  });

  const { data: existing, error: existingError } = await supabase
    .from("cart_items")
    .select("id, product_id")
    .eq("cart_id", cartId);
  if (existingError) throw existingError;

  const keepIds = new Set(rows.map((row) => row.product_id));
  const removeIds = (existing ?? [])
    .filter((row) => !keepIds.has(row.product_id))
    .map((row) => row.id);
  if (removeIds.length) {
    const { error } = await supabase.from("cart_items").delete().in("id", removeIds);
    if (error) throw error;
  }
  if (rows.length) {
    const { error } = await supabase
      .from("cart_items")
      .upsert(rows, { onConflict: "cart_id,product_id" });
    if (error) throw error;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      setUser(error ? null : data.user);
      setLoading(false);
    });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      setUser(session?.user ?? null);
      if (event === "SIGNED_OUT") {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(CART_STORAGE_KEY);
          window.localStorage.removeItem(CART_OWNER_KEY);
        }
        void queryClient.cancelQueries().then(() => queryClient.clear());
      } else {
        void queryClient.invalidateQueries();
      }
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [queryClient]);

  const signOut = useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(CART_STORAGE_KEY);
      window.localStorage.removeItem(CART_OWNER_KEY);
    }
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("We couldn’t sign you out. Please try again.");
      return;
    }
    setUser(null);
  }, [queryClient]);

  return <AuthContext.Provider value={{ user, loading, signOut }}>{children}</AuthContext.Provider>;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const [isCartOpen, setCartOpen] = useState(false);
  const syncedUserId = useRef<string | null>(null);
  const latestItems = useRef<CartLine[]>([]);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  useEffect(() => {
    setItems(safeCartValue());
    setReady(true);
  }, []);

  useEffect(() => {
    latestItems.current = items;
  }, [items]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      syncedUserId.current = null;
      return;
    }
    // Skip re-syncing if already hydrated for this exact user
    if (syncedUserId.current === user.id) return;

    let cancelled = false;
    const storedOwner =
      typeof window !== "undefined" ? window.localStorage.getItem(CART_OWNER_KEY) : null;
    const shouldMergeGuestItems = storedOwner === "guest" && latestItems.current.length > 0;

    void loadOrMergeAccountCart(user.id, latestItems.current, shouldMergeGuestItems)
      .then((synced) => {
        if (cancelled) return;
        syncedUserId.current = user.id;
        if (typeof window !== "undefined") {
          window.localStorage.setItem(CART_OWNER_KEY, user.id);
          window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(synced));
        }
        setItems(synced);
      })
      .catch(() => {
        toast.error("Your saved bag couldn’t be loaded. Your current bag is still here.");
      });

    return () => {
      cancelled = true;
    };
  }, [ready, user?.id]);

  useEffect(() => {
    if (!ready || typeof window === "undefined") return;
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    if (!user) {
      window.localStorage.setItem(CART_OWNER_KEY, "guest");
      return;
    }
    if (syncedUserId.current !== user.id) return;
    window.localStorage.setItem(CART_OWNER_KEY, user.id);
    void persistAccountCart(user.id, items).catch(() => {
      toast.error("Your bag is saved on this device, but cloud sync needs another try.");
    });
  }, [items, ready, user]);

  const add = useCallback((product: CatalogProduct) => {
    if (product.stock_qty === 0) {
      toast.error("This item is currently out of stock.");
      return;
    }
    const existing = latestItems.current.find((item) => item.slug === product.slug);
    const nextQuantity = Math.min(99, (existing?.quantity ?? 0) + 1);
    if (product.stock_qty !== null && nextQuantity > product.stock_qty) {
      toast.error("The requested quantity is not available.");
      return;
    }
    setItems((current) => {
      const match = current.find((item) => item.slug === product.slug);
      return match
        ? current.map((item) =>
            item.slug === product.slug ? { ...item, quantity: Math.min(99, match.quantity + 1) } : item,
          )
        : [...current, { slug: product.slug, quantity: 1 }];
    });
    toast.success("Added to your bag");
  }, []);

  const remove = useCallback((slug: string) => {
    setItems((current) => current.filter((item) => item.slug !== slug));
  }, []);

  const setQuantity = useCallback((slug: string, quantity: number) => {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return;
    setItems((current) => current.map((item) => (item.slug === slug ? { ...item, quantity } : item)));
  }, []);

  return (
    <CartContext.Provider value={{ items, itemCount, isCartOpen, setCartOpen, add, remove, setQuantity }}>
      {children}
    </CartContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}

export function useCart(): CartContextValue {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used within CartProvider");
  return value;
}
