import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { downloadWarrantyCertificatePdf } from "@/lib/warranty-pdf";

type StatusFilter = "all" | "active" | "claimed" | "void";
type WarrantyStatus = "active" | "claimed" | "void";

interface NormalizedWarranty {
  id: string;
  warranty_number: string;
  order_id: string;
  order_item_id: string;
  user_id: string | null;
  order_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  product_name: string;
  product_slug: string;
  delivered_at: string;
  registered_at: string;
  base_expires_at: string;
  expires_at: string;
  extended_expires_at: string;
  status: WarrantyStatus;
  claim_notes: string | null;
  claimed_at: string | null;
  created_at: string;
}

interface WarrantiesTableClient {
  from: (table: "warranties") => {
    select: (cols: string) => {
      order: (
        col: string,
        opts: { ascending: boolean },
      ) => Promise<{
        data: Record<string, unknown>[] | null;
        error: { message: string } | null;
      }>;
    };
    update: (patch: Record<string, unknown>) => {
      eq: (
        col: string,
        val: string,
      ) => {
        select: (cols: string) => Promise<{
          data: { id: string }[] | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
}

function readStr(row: Record<string, unknown>, key: string, fallback = ""): string {
  const val = row[key];
  return typeof val === "string" && val.length > 0 ? val : fallback;
}

function readNullableStr(row: Record<string, unknown>, key: string): string | null {
  const val = row[key];
  return typeof val === "string" && val.length > 0 ? val : null;
}

function addMonthsIso(iso: string, months: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}

function normalizeWarrantyRow(row: Record<string, unknown>): NormalizedWarranty {
  const nowIso = new Date().toISOString();
  const createdAt = readStr(row, "created_at", nowIso);
  const deliveredAt = readStr(row, "delivered_at", createdAt);
  const registeredAt = readStr(row, "registered_at", createdAt);
  const expiresAt =
    readNullableStr(row, "extended_expires_at") ??
    readNullableStr(row, "expires_at") ??
    addMonthsIso(deliveredAt, 6);
  const baseExpiresAt = readNullableStr(row, "base_expires_at") ?? addMonthsIso(deliveredAt, 3);
  const rawStatus = readStr(row, "status", "active").toLowerCase();
  const status: WarrantyStatus =
    rawStatus === "claimed" || rawStatus === "void" ? rawStatus : "active";

  return {
    id: readStr(row, "id"),
    warranty_number: readStr(row, "warranty_number", "AMB-WRT"),
    order_id: readStr(row, "order_id"),
    order_item_id: readStr(row, "order_item_id"),
    user_id: readNullableStr(row, "user_id"),
    order_number: readStr(row, "order_number", "—"),
    customer_name: readStr(row, "customer_name", "AMBLAZE Customer"),
    customer_email: readStr(row, "customer_email", "—"),
    customer_phone: readNullableStr(row, "customer_phone"),
    product_name: readStr(row, "product_name", "AMBLAZE Product"),
    product_slug: readStr(row, "product_slug"),
    delivered_at: deliveredAt,
    registered_at: registeredAt,
    base_expires_at: baseExpiresAt,
    expires_at: expiresAt,
    extended_expires_at: expiresAt,
    status,
    claim_notes: readNullableStr(row, "claim_notes"),
    claimed_at: readNullableStr(row, "claimed_at"),
    created_at: createdAt,
  };
}

function getDaysRemaining(expiresIso: string): number {
  const diffMs = new Date(expiresIso).getTime() - Date.now();
  if (Number.isNaN(diffMs)) return 0;
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function AdminWarrantiesTab() {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [claimTarget, setClaimTarget] = useState<NormalizedWarranty | null>(null);
  const [claimNotes, setClaimNotes] = useState("");

  const warrantiesQuery = useQuery({
    queryKey: ["admin-warranties"],
    staleTime: 0,
    queryFn: async () => {
      const client = supabase as unknown as WarrantiesTableClient;
      const [{ data: rawWarranties, error: wErr }, { data: deliveredOrders }] = await Promise.all([
        client.from("warranties").select("*").order("created_at", { ascending: false }),
        supabase
          .from("orders")
          .select("id, order_items(id)")
          .eq("status", "delivered")
          .eq("payment_status", "paid"),
      ]);

      if (wErr) {
        throw new Error(wErr.message);
      }

      const warranties = (rawWarranties ?? []).map(normalizeWarrantyRow);
      const deliveredItemCount = (deliveredOrders ?? []).reduce((sum, o) => {
        const items = Array.isArray(o.order_items) ? o.order_items.length : 0;
        return sum + items;
      }, 0);

      const now = Date.now();
      const activeCount = warranties.filter(
        (w) => w.status === "active" && new Date(w.extended_expires_at).getTime() > now,
      ).length;
      const claimedCount = warranties.filter((w) => w.status === "claimed").length;
      const totalRegistered = warranties.length;
      const conversionRate =
        deliveredItemCount > 0
          ? Math.min(100, Math.round((totalRegistered / deliveredItemCount) * 100))
          : 0;

      return {
        warranties,
        stats: {
          totalRegistered,
          activeCount,
          claimedCount,
          deliveredItemCount,
          conversionRate,
        },
      };
    },
  });

  const warranties = warrantiesQuery.data?.warranties ?? [];
  const stats = warrantiesQuery.data?.stats ?? {
    totalRegistered: 0,
    activeCount: 0,
    claimedCount: 0,
    deliveredItemCount: 0,
    conversionRate: 0,
  };

  const filteredWarranties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return warranties.filter((w) => {
      if (statusFilter !== "all" && w.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        w.warranty_number,
        w.customer_name,
        w.customer_email,
        w.customer_phone ?? "",
        w.order_number,
        w.product_name,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [warranties, searchQuery, statusFilter]);

  async function copyWarrantyNo(warrantyNumber: string) {
    try {
      await navigator.clipboard.writeText(warrantyNumber);
      setCopiedId(warrantyNumber);
      toast.success(`Copied ${warrantyNumber}`);
      setTimeout(() => setCopiedId((prev) => (prev === warrantyNumber ? null : prev)), 1800);
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  }

  async function handleStatusUpdate(
    warranty: NormalizedWarranty,
    nextStatus: WarrantyStatus,
    notes?: string,
  ) {
    setBusyId(warranty.id);
    try {
      const client = supabase as unknown as WarrantiesTableClient;
      const patch: Record<string, unknown> = {
        status: nextStatus,
        ...(nextStatus === "claimed" ? { claimed_at: new Date().toISOString() } : {}),
        ...(notes !== undefined ? { claim_notes: notes || null } : {}),
      };

      const { data, error } = await client
        .from("warranties")
        .update(patch)
        .eq("id", warranty.id)
        .select("id");

      if (error || !data?.length) {
        toast.error(error?.message ?? "Could not update warranty. Check admin RLS policy.");
        return;
      }

      if (nextStatus === "claimed") {
        toast.success(`Replacement claim recorded for ${warranty.warranty_number}.`);
      } else if (nextStatus === "void") {
        toast.success(`Warranty ${warranty.warranty_number} marked as Void.`);
      } else {
        toast.success(`Warranty ${warranty.warranty_number} restored to Active.`);
      }

      setClaimTarget(null);
      setClaimNotes("");
      await queryClient.invalidateQueries({ queryKey: ["admin-warranties"] });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* KPI Widgets */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Total Registered</span>
            <ShieldCheck className="h-4 w-4 text-[#245FFF]" />
          </div>
          <strong className="mt-2.5 block font-display text-3xl text-white">
            {stats.totalRegistered}
          </strong>
          <p className="mt-1 text-xs text-slate-400">
            {stats.conversionRate}% conversion from {stats.deliveredItemCount} delivered item
            {stats.deliveredItemCount === 1 ? "" : "s"}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Active Extended (6M)</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <strong className="mt-2.5 block font-display text-3xl text-emerald-300">
            {stats.activeCount}
          </strong>
          <p className="mt-1 text-xs text-slate-400">
            Currently within 3M Standard + 3M Free Extension
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Claims / Replacements</span>
            <Wrench className="h-4 w-4 text-[#FF6538]" />
          </div>
          <strong className="mt-2.5 block font-display text-3xl text-[#FF8A54]">
            {stats.claimedCount}
          </strong>
          <p className="mt-1 text-xs text-slate-400">
            Defect replacements processed via warranty
          </p>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search warranty #, email, phone, order #, or product..."
            className="h-10 rounded-xl border-white/10 bg-[#0E1626] pl-10 text-sm text-white placeholder:text-slate-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["all", "All"],
              ["active", "Active"],
              ["claimed", "Claimed"],
              ["void", "Void"],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={statusFilter === key ? "default" : "outline"}
              onClick={() => setStatusFilter(key)}
              className={
                statusFilter === key
                  ? "h-9 rounded-xl bg-[#245FFF] text-white hover:bg-[#1b4de0]"
                  : "h-9 rounded-xl border-white/10 bg-[#0E1626] text-slate-300 hover:bg-white/5"
              }
            >
              {label}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void warrantiesQuery.refetch()}
            disabled={warrantiesQuery.isFetching}
            className="h-9 rounded-xl border-white/10 bg-[#0E1626] text-slate-300 hover:bg-white/5"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${warrantiesQuery.isFetching ? "animate-spin" : ""}`}
            />
          </Button>
        </div>
      </div>

      {/* Warranties Table */}
      {warrantiesQuery.isPending ? (
        <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-8 text-center text-sm text-slate-400">
          Loading registered warranties...
        </div>
      ) : warrantiesQuery.isError ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-200">
          <p className="font-semibold">Failed to load warranties</p>
          <p className="mt-1 text-xs opacity-90">{warrantiesQuery.error.message}</p>
        </div>
      ) : filteredWarranties.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#0E1626] p-10 text-center">
          <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-slate-500" />
          <p className="text-sm font-semibold text-white">No warranties found</p>
          <p className="mt-1 text-xs text-slate-400">
            {warranties.length === 0
              ? "Extended warranties will appear here once customers activate them 7 days after delivery."
              : "Try clearing your search or switching status filters."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0E1626]">
          <table className="w-full min-w-[920px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-[#060A13]/60 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3.5">Warranty No.</th>
                <th className="px-4 py-3.5">Customer</th>
                <th className="px-4 py-3.5">Product Covered</th>
                <th className="px-4 py-3.5">Order &amp; Delivery</th>
                <th className="px-4 py-3.5">Days Remaining</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {filteredWarranties.map((w) => {
                const daysLeft = getDaysRemaining(w.extended_expires_at);
                const isExpired = daysLeft <= 0;
                const isBusy = busyId === w.id;

                return (
                  <tr key={w.id} className="align-top transition hover:bg-white/[0.02]">
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-white">{w.warranty_number}</span>
                        <button
                          type="button"
                          onClick={() => void copyWarrantyNo(w.warranty_number)}
                          aria-label={`Copy ${w.warranty_number}`}
                          className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                        >
                          {copiedId === w.warranty_number ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Reg: {formatDate(w.registered_at)}
                      </p>
                    </td>

                    <td className="px-4 py-4">
                      <p className="font-semibold text-white">{w.customer_name}</p>
                      <p className="mt-0.5 text-slate-300">{w.customer_email}</p>
                      {w.customer_phone && (
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                          {w.customer_phone}
                        </p>
                      )}
                    </td>

                    <td className="max-w-[220px] px-4 py-4">
                      <p className="font-medium text-white">{w.product_name}</p>
                      {w.claim_notes && (
                        <p className="mt-1.5 rounded-lg bg-amber-500/10 px-2 py-1 text-[11px] text-amber-200">
                          Note: {w.claim_notes}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <p className="font-mono font-semibold text-slate-200">{w.order_number}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Delivered: {formatDate(w.delivered_at)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Valid til: {formatDate(w.extended_expires_at)}
                      </p>
                    </td>

                    <td className="px-4 py-4">
                      {w.status === "void" ? (
                        <span className="text-slate-500">—</span>
                      ) : w.status === "claimed" ? (
                        <span className="text-amber-300">
                          Claimed {w.claimed_at ? formatDate(w.claimed_at) : ""}
                        </span>
                      ) : isExpired ? (
                        <span className="font-semibold text-slate-400">Expired</span>
                      ) : (
                        <span
                          className={`font-semibold ${
                            daysLeft <= 15 ? "text-amber-300" : "text-emerald-300"
                          }`}
                        >
                          {daysLeft} day{daysLeft === 1 ? "" : "s"} left
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      {w.status === "active" && !isExpired ? (
                        <Badge className="bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/20">
                          Active
                        </Badge>
                      ) : w.status === "active" && isExpired ? (
                        <Badge className="bg-slate-500/20 text-slate-300 hover:bg-slate-500/20">
                          Expired
                        </Badge>
                      ) : w.status === "claimed" ? (
                        <Badge className="bg-amber-500/20 text-amber-300 hover:bg-amber-500/20">
                          Replacement Claimed
                        </Badge>
                      ) : (
                        <Badge className="bg-red-500/20 text-red-300 hover:bg-red-500/20">
                          Void
                        </Badge>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            downloadWarrantyCertificatePdf(
                              w as unknown as Parameters<typeof downloadWarrantyCertificatePdf>[0],
                            )
                          }
                          className="h-8 rounded-lg border-white/15 bg-[#060A13] px-2.5 text-[11px] text-white hover:bg-white/10"
                        >
                          <Download className="h-3.5 w-3.5" /> PDF
                        </Button>

                        {w.status === "active" && !isExpired && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => {
                              setClaimTarget(w);
                              setClaimNotes(w.claim_notes ?? "");
                            }}
                            className="h-8 rounded-lg bg-[#FF6538] px-2.5 text-[11px] font-semibold text-white hover:bg-[#FF8A54]"
                          >
                            <Wrench className="h-3.5 w-3.5" /> Issue Replacement
                          </Button>
                        )}

                        {w.status !== "void" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Mark warranty ${w.warranty_number} as Void? This revokes coverage.`,
                                )
                              ) {
                                void handleStatusUpdate(w, "void");
                              }
                            }}
                            className="h-8 rounded-lg border-red-500/30 bg-red-500/10 px-2.5 text-[11px] text-red-300 hover:bg-red-500/20"
                          >
                            <Ban className="h-3.5 w-3.5" /> Void
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => void handleStatusUpdate(w, "active")}
                            className="h-8 rounded-lg border-emerald-500/30 bg-emerald-500/10 px-2.5 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Restore
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Process Claim / Issue Replacement Modal */}
      <Dialog open={Boolean(claimTarget)} onOpenChange={(open) => !open && setClaimTarget(null)}>
        <DialogContent className="max-w-md border-white/15 bg-[#0E1626] text-white">
          <DialogHeader>
            <DialogTitle>Process Replacement Claim</DialogTitle>
            <DialogDescription className="text-slate-400">
              Mark{" "}
              <span className="font-mono font-semibold text-white">
                {claimTarget?.warranty_number}
              </span>{" "}
              ({claimTarget?.product_name}) as Replacement Claimed.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-xl border border-white/10 bg-[#060A13] p-3 text-xs text-slate-300">
              <p>
                <strong className="text-white">Customer:</strong> {claimTarget?.customer_name} (
                {claimTarget?.customer_email})
              </p>
              <p className="mt-1">
                <strong className="text-white">Order #:</strong> {claimTarget?.order_number}
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Replacement / Dispatch Notes (optional)
              </label>
              <Textarea
                value={claimNotes}
                onChange={(e) => setClaimNotes(e.target.value)}
                rows={3}
                placeholder="e.g. USB-C port defect verified via video. Replacement dispatched via Delhivery AWB #..."
                className="border-white/15 bg-[#060A13] text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setClaimTarget(null)}
                className="rounded-xl border-white/15 bg-transparent text-slate-300 hover:bg-white/10"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!claimTarget || busyId === claimTarget.id}
                onClick={() =>
                  claimTarget && void handleStatusUpdate(claimTarget, "claimed", claimNotes.trim())
                }
                className="rounded-xl bg-[#FF6538] font-semibold text-white hover:bg-[#FF8A54]"
              >
                {claimTarget && busyId === claimTarget.id
                  ? "Saving..."
                  : "Confirm Replacement Issued"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
