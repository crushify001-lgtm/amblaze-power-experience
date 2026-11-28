import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Heart, LogOut, Mail, MapPin, Package, Shield, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { formatPrice, productsQueryOptions } from "@/lib/catalog";
import { useAuth } from "@/components/storefront/app-context";

const SUPER_ADMIN_EMAIL = "pokemoncollector288@gmail.com";

export const Route = createFileRoute("/account/")({
  head: () => ({
    meta: [
      { title: "Account | AMBLAZE" },
      { name: "description", content: "Sign in to manage your AMBLAZE orders, wishlist, and addresses." },
    ],
  }),
  component: AccountIndexPage,
});

function AccountIndexPage() {
  const { user, loading, signOut } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const isSuperAdminEmail = user?.email?.toLowerCase() === SUPER_ADMIN_EMAIL;

  const adminRoleQuery = useQuery({
    queryKey: ["account-admin-check", user?.id],
    enabled: Boolean(user?.id) && !isSuperAdminEmail,
    queryFn: async () => {
      if (!user) return false;
      const { data, error } = await supabase.rpc("has_role", {
        _role: "admin",
        _user_id: user.id,
      });
      if (error) return false;
      return Boolean(data);
    },
  });

  const isAdmin = isSuperAdminEmail || Boolean(adminRoleQuery.data);

  const wishlistQuery = useQuery({
    queryKey: ["account-wishlist", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("wishlists")
        .select("id, product_id")
        .eq("user_id", user.id);
      if (error) throw error;
      return data ?? [];
    },
  });

  const productsQuery = useQuery(productsQueryOptions);

  async function handlePasswordSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) {
      toast.error("Enter both email and password.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Welcome back to AMBLAZE!");
  }

  async function handlePasswordSignUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || password.length < 6) {
      toast.error("Enter a valid email and a password of at least 6 characters.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Account created! Check your inbox if email verification is enabled.");
  }

  async function handleMagicLink() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error("Enter a valid email address for a magic link.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Magic sign-in link sent! Check your email.");
  }

  async function handleGoogleSignIn() {
    setBusy(true);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: typeof window !== "undefined" ? `${window.location.origin}/account` : "/account",
    });
    setBusy(false);
    if ("error" in result && result.error) {
      toast.error("Google sign-in could not be completed. Please try again.");
    }
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-[960px] px-5 py-20 text-center text-sm text-muted-foreground">
        Loading your AMBLAZE account...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-[80vh] bg-[#080D19] px-4 py-14 text-white">
        <div className="mx-auto w-full max-w-[460px] rounded-3xl border border-[#245FFF]/30 bg-[#101A2D] p-7 shadow-2xl shadow-[#245FFF]/10">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#4789FF]/30 bg-[#245FFF]/20 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#9FC5FF]">
            <Zap className="h-3 w-3 text-[#FF6538]" /> AMBLAZE ACCESS
          </div>
          <h1 className="mt-4 font-display text-3xl font-bold tracking-tight uppercase text-white">
            Power Your Account
          </h1>
          <p className="mt-1.5 text-sm text-[#9FB0CC]">
            Sync your bag across devices, save delivery addresses, and track every order live.
          </p>

          <Button
            type="button"
            variant="outline"
            disabled={busy}
            className="mt-6 h-11 w-full rounded-full border-white/20 bg-white/5 text-white hover:bg-white/10"
            onClick={() => void handleGoogleSignIn()}
          >
            <Sparkles className="h-4 w-4 text-[#4789FF]" /> Continue with Google
          </Button>

          <div className="my-5 flex items-center gap-3 text-xs text-white/40">
            <span className="h-px flex-1 bg-white/15" />
            <span>OR EMAIL</span>
            <span className="h-px flex-1 bg-white/15" />
          </div>

          <Tabs defaultValue="signin">
            <TabsList className="grid w-full grid-cols-2 bg-[#080D19] text-white/70">
              <TabsTrigger value="signin">Sign In</TabsTrigger>
              <TabsTrigger value="signup">Sign Up</TabsTrigger>
            </TabsList>

            <TabsContent value="signin" className="mt-4">
              <form onSubmit={(e) => void handlePasswordSignIn(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="signin-email" className="text-white/80">
                    Email
                  </Label>
                  <Input
                    id="signin-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="border-white/15 bg-[#080D19] text-white placeholder:text-white/35"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signin-password" className="text-white/80">
                    Password
                  </Label>
                  <Input
                    id="signin-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="border-white/15 bg-[#080D19] text-white placeholder:text-white/35"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={busy}
                  className="h-11 w-full rounded-full bg-[#FF6538] font-semibold text-white hover:bg-[#FF8A54]"
                >
                  {busy ? "Signing in..." : "Sign In"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  className="w-full text-xs text-[#80B9FF] hover:bg-white/5 hover:text-white"
                  onClick={() => void handleMagicLink()}
                >
                  <Mail className="h-3.5 w-3.5" /> Email me a Magic Sign-In Link
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="signup" className="mt-4">
              <form onSubmit={(e) => void handlePasswordSignUp(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="signup-email" className="text-white/80">
                    Email
                  </Label>
                  <Input
                    id="signup-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="border-white/15 bg-[#080D19] text-white placeholder:text-white/35"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-password" className="text-white/80">
                    Password (min 6 characters)
                  </Label>
                  <Input
                    id="signup-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a password"
                    className="border-white/15 bg-[#080D19] text-white placeholder:text-white/35"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={busy}
                  className="h-11 w-full rounded-full bg-[#245FFF] font-semibold text-white hover:bg-[#4789FF]"
                >
                  {busy ? "Creating account..." : "Create Account"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </div>
      </main>
    );
  }

  const savedProducts = (productsQuery.data ?? []).filter((product) =>
    (wishlistQuery.data ?? []).some((wish) => wish.product_id === product.id),
  );

  return (
    <main className="mx-auto w-full max-w-[1140px] px-5 py-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <p className="eyebrow">AMBLAZE / YOUR ACCOUNT</p>
          <h1 className="font-display text-3xl font-bold tracking-tight uppercase text-[#080D19]">
            Welcome Back
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">{user.email}</span>
            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FF6538] px-3 py-1 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#FF8A54]"
              >
                <Shield className="h-3.5 w-3.5" /> Admin Command Center
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
        </div>
        <Button type="button" variant="outline" className="rounded-full" onClick={() => void signOut()}>
          <LogOut className="h-4 w-4" /> Sign Out
        </Button>
      </div>

      {isAdmin && (
        <Link
          to="/admin"
          className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#245FFF]/40 bg-gradient-to-r from-[#080D19] via-[#101A2D] to-[#245FFF]/30 p-6 text-white shadow-lg transition hover:border-[#FF6538]/60"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF6538]/20 text-[#FF6538]">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <Badge className="mb-1 bg-[#245FFF] text-white">SUPER ADMIN</Badge>
              <h2 className="font-display text-xl font-bold uppercase tracking-tight">
                Admin Command Center
              </h2>
              <p className="text-xs text-white/75">
                Manage inventory, prices, orders, coupons, and live promotional banners.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF6538] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white">
            Open Dashboard <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Link
          to="/account/orders"
          className="rounded-2xl border border-border bg-white p-6 transition hover:border-[#245FFF]/40 hover:shadow-sm"
        >
          <Package className="h-6 w-6 text-[#FF6538]" />
          <h2 className="mt-4 font-display text-lg font-bold text-[#080D19]">Your Orders</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Track live fulfillment status and review past AMBLAZE orders.
          </p>
        </Link>

        <Link
          to="/account/profile"
          className="rounded-2xl border border-border bg-white p-6 transition hover:border-[#245FFF]/40 hover:shadow-sm"
        >
          <MapPin className="h-6 w-6 text-[#245FFF]" />
          <h2 className="mt-4 font-display text-lg font-bold text-[#080D19]">
            Profile &amp; Addresses
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage saved delivery addresses for instant checkout pre-fill.
          </p>
        </Link>
      </div>

      <section className="mt-10">
        <div className="mb-4 flex items-center gap-2">
          <Heart className="h-5 w-5 text-[#FF6538]" />
          <h2 className="font-display text-xl font-bold text-[#080D19]">Saved Wishlist</h2>
        </div>
        {savedProducts.length === 0 ? (
          <p className="rounded-2xl border border-border bg-white p-6 text-sm text-muted-foreground">
            You haven&apos;t saved any products yet. Tap the heart icon on any charger or cable to
            save it here.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {savedProducts.map((product) => (
              <Link
                key={product.id}
                to="/product/$slug"
                params={{ slug: product.slug }}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-white p-4 transition hover:border-[#245FFF]/40"
              >
                <span className="text-sm font-semibold text-[#080D19]">{product.name}</span>
                <span className="shrink-0 text-sm font-bold text-[#245FFF]">
                  {formatPrice(product.price_inr)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
