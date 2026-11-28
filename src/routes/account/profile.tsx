import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MapPin, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/components/storefront/app-context";

export const Route = createFileRoute("/account/profile")({
  head: () => ({
    meta: [
      { title: "Profile & Addresses | AMBLAZE" },
      { name: "description", content: "Manage your AMBLAZE profile and saved delivery addresses." },
    ],
  }),
  component: AccountProfilePage,
});

function AccountProfilePage() {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();

  const [label, setLabel] = useState("Home");
  const [recipientName, setRecipientName] = useState("");
  const [phone, setPhone] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [saving, setSaving] = useState(false);

  const addressesQuery = useQuery({
    queryKey: ["account-addresses", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("addresses")
        .select("*")
        .eq("user_id", user.id)
        .order("is_default", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  async function addAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    if (!recipientName.trim() || !phone.trim() || !line1.trim() || !city.trim() || !stateName.trim() || !/^\d{6}$/.test(postalCode.trim())) {
      toast.error("Please fill all required address fields with a valid 6-digit PIN code.");
      return;
    }

    setSaving(true);
    const { error } = await supabase.from("addresses").insert({
      user_id: user.id,
      label: label.trim() || "Home",
      recipient_name: recipientName.trim(),
      email: user.email ?? "",
      phone: phone.trim(),
      address_line_1: line1.trim(),
      address_line_2: line2.trim(),
      city: city.trim(),
      state: stateName.trim(),
      postal_code: postalCode.trim(),
      is_default: (addressesQuery.data?.length ?? 0) === 0,
    });
    setSaving(false);

    if (error) {
      toast.error("Couldn't save address. Please try again.");
      return;
    }

    setRecipientName("");
    setPhone("");
    setLine1("");
    setLine2("");
    setCity("");
    setStateName("");
    setPostalCode("");
    toast.success("Address saved.");
    await queryClient.invalidateQueries({ queryKey: ["account-addresses", user.id] });
  }

  async function removeAddress(id: string) {
    if (!user) return;
    const { error } = await supabase.from("addresses").delete().eq("id", id);
    if (error) {
      toast.error("Couldn't remove address.");
      return;
    }
    toast.success("Address removed.");
    await queryClient.invalidateQueries({ queryKey: ["account-addresses", user.id] });
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-[960px] px-5 py-16 text-center text-sm text-muted-foreground">
        Loading profile...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto w-full max-w-[680px] px-5 py-16 text-center">
        <h1 className="text-2xl font-bold text-[#080D19]">Sign in to manage your profile</h1>
        <Button asChild className="mt-6 rounded-full bg-[#080D19] text-white">
          <Link to="/account">Sign In</Link>
        </Button>
      </main>
    );
  }

  const addresses = addressesQuery.data ?? [];

  return (
    <main className="mx-auto w-full max-w-[1040px] px-5 py-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <p className="eyebrow">AMBLAZE / PROFILE</p>
          <h1 className="text-3xl font-bold text-[#080D19]">Profile &amp; Saved Addresses</h1>
          <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
        </div>
        <Link to="/account" className="text-link">
          <ArrowLeft className="h-4 w-4" /> Back to account
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section className="space-y-4 lg:col-span-6">
          <h2 className="text-lg font-bold text-[#080D19]">Saved Delivery Addresses</h2>
          {addresses.length === 0 ? (
            <p className="rounded-2xl border border-border bg-white p-6 text-sm text-muted-foreground">
              No saved addresses yet. Add one on the right to pre-fill checkout automatically.
            </p>
          ) : (
            addresses.map((address) => (
              <article
                key={address.id}
                className="rounded-2xl border border-border bg-white p-5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-[#245FFF]" />
                    <strong className="text-sm text-[#080D19]">{address.label}</strong>
                    {address.is_default && <Badge variant="secondary">Default</Badge>}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${address.label} address`}
                    onClick={() => void removeAddress(address.id)}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                  </Button>
                </div>
                <p className="text-sm font-medium text-[#080D19]">{address.recipient_name}</p>
                <p className="text-sm text-muted-foreground">
                  {address.address_line_1}
                  {address.address_line_2 ? `, ${address.address_line_2}` : ""}
                </p>
                <p className="text-sm text-muted-foreground">
                  {address.city}, {address.state} — {address.postal_code}
                </p>
                <p className="text-xs text-muted-foreground">{address.phone}</p>
              </article>
            ))
          )}
        </section>

        <form
          onSubmit={(e) => void addAddress(e)}
          className="space-y-4 rounded-2xl border border-border bg-white p-6 lg:col-span-6"
        >
          <h2 className="text-lg font-bold text-[#080D19]">Add New Address</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="addr-label">Label</Label>
              <Input id="addr-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Home / Office" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="addr-name">Recipient Name *</Label>
              <Input id="addr-name" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="addr-phone">Phone *</Label>
              <Input id="addr-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="addr-line1">Address Line 1 *</Label>
              <Input id="addr-line1" value={line1} onChange={(e) => setLine1(e.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="addr-line2">Address Line 2 (Optional)</Label>
              <Input id="addr-line2" value={line2} onChange={(e) => setLine2(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="addr-city">City *</Label>
              <Input id="addr-city" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="addr-state">State *</Label>
              <Input id="addr-state" value={stateName} onChange={(e) => setStateName(e.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="addr-pin">6-Digit PIN Code *</Label>
              <Input
                id="addr-pin"
                inputMode="numeric"
                maxLength={6}
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
          </div>
          <Button type="submit" disabled={saving} className="rounded-full bg-[#080D19] text-white">
            <Plus className="h-4 w-4" /> {saving ? "Saving..." : "Save Address"}
          </Button>
        </form>
      </div>
    </main>
  );
}
