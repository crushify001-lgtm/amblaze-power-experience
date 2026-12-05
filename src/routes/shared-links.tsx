import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Files,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import JSZip from "jszip";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { getMimeType, storedFileUrl } from "@/lib/user-file-storage";
import onespaceLogo from "@/assets/onespace-logo.png";

export const Route = createFileRoute("/shared-links")({
  head: () => ({
    meta: [
      { title: "Shared Links — OneSpace" },
      { name: "description", content: "Manage, update, extend, or revoke your OneSpace shared links." },
    ],
  }),
  component: SharedLinksPage,
});

type ShareLinkRow = {
  id: string;
  creator_id: string;
  share_token: string;
  file_ids: string[];
  validity_days: number | null;
  expires_at: string | null;
  is_password_protected: boolean;
  created_at: string;
};

type SharedOwnedFile = {
  id: string;
  owner_id: string;
  name: string;
  storage_path: string;
  storage_provider?: string | null;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  deleted_at?: string | null;
  encryption_version?: number | null;
  wrapped_dek?: string | null;
  dek_iv?: string | null;
};

type FileRecordMap = Record<string, SharedOwnedFile>;
type LinkFilterTab = "all" | "active" | "password" | "expired";

function readableSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)} KB`;
  const mib = kib / 1024;
  if (mib < 1024) return `${mib.toFixed(1)} MB`;
  const gib = mib / 1024;
  return `${gib.toFixed(2)} GB`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function isLinkExpired(link: ShareLinkRow): boolean {
  if (!link.expires_at || link.validity_days === 0) return false;
  return new Date(link.expires_at).getTime() <= Date.now();
}

function formatRemainingText(link: ShareLinkRow): string {
  if (!link.expires_at || link.validity_days === 0) {
    return "Unlimited (Never expires)";
  }
  const diffMs = new Date(link.expires_at).getTime() - Date.now();
  if (diffMs <= 0) {
    return `Expired (${formatDate(link.expires_at)})`;
  }
  const diffHours = Math.ceil(diffMs / (1000 * 60 * 60));
  if (diffHours < 24) {
    return `Expires in ${diffHours}h (${formatDate(link.expires_at)})`;
  }
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return `Expires in ${diffDays} ${diffDays === 1 ? "day" : "days"} (${formatDate(link.expires_at)})`;
}

function triggerDownload(url: string, fileName: string) {
  const a = document.createElement("a");
  a.href = url;
  a.setAttribute("download", fileName);
  a.style.display = "none";
  document.body.append(a);
  a.click();
  a.remove();
}

function SharedLinksPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [plan, setPlan] = useState("free");
  const [loading, setLoading] = useState(true);
  const [links, setLinks] = useState<ShareLinkRow[]>([]);
  const [filesById, setFilesById] = useState<FileRecordMap>({});

  const [filterTab, setFilterTab] = useState<LinkFilterTab>("all");
  const [search, setSearch] = useState("");
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);

  // View Shared Files Modal
  const [viewingLink, setViewingLink] = useState<ShareLinkRow | null>(null);
  const [downloadBusyId, setDownloadBusyId] = useState<string | null>(null);
  const [bulkDownloadBusy, setBulkDownloadBusy] = useState(false);

  // In-app Preview Modal
  const [previewFile, setPreviewFile] = useState<SharedOwnedFile | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const previewUrlRef = useRef("");

  // Password Change / Toggle Modal
  const [passwordLink, setPasswordLink] = useState<ShareLinkRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  // Revoke / Delete Confirmation Modal
  const [revokeLink, setRevokeLink] = useState<ShareLinkRow | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  // Extend Expiry busy state
  const [extendBusyId, setExtendBusyId] = useState<string | null>(null);

  const loadLinks = useCallback(async () => {
    setLoading(true);
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData?.user ?? null;
      if (!user) {
        setUserId(null);
        setLinks([]);
        setFilesById({});
        return;
      }
      setUserId(user.id);

      const { data: profileData } = await (supabase.from("profiles") as any)
        .select("plan")
        .eq("user_id", user.id)
        .maybeSingle();
      if (profileData?.plan) {
        setPlan(String(profileData.plan));
      }

      const { data: linkRows, error: linkErr } = await (supabase.from("file_share_links") as any)
        .select("id, creator_id, share_token, file_ids, validity_days, expires_at, is_password_protected, created_at")
        .eq("creator_id", user.id)
        .order("created_at", { ascending: false });

      if (linkErr) {
        setNotice(linkErr.message || "Could not load shared links.");
        setNoticeError(true);
        return;
      }

      const typedLinks = (Array.isArray(linkRows) ? linkRows : []) as ShareLinkRow[];
      setLinks(typedLinks);

      const allFileIds = Array.from(
        new Set(
          typedLinks.flatMap((l) => (Array.isArray(l.file_ids) ? l.file_ids : []))
        )
      );

      if (allFileIds.length > 0) {
        const { data: fileRows } = await (supabase.from("user_files") as any)
          .select(
            "id, owner_id, name, storage_path, storage_provider, mime_type, size_bytes, created_at, deleted_at, encryption_version, wrapped_dek, dek_iv"
          )
          .eq("owner_id", user.id)
          .in("id", allFileIds)
          .is("deleted_at", null);

        const nextMap: FileRecordMap = {};
        if (Array.isArray(fileRows)) {
          for (const row of fileRows as SharedOwnedFile[]) {
            nextMap[row.id] = row;
          }
        }
        setFilesById(nextMap);
      } else {
        setFilesById({});
      }
    } catch (err: any) {
      setNotice(err?.message || "Failed to load shared links.");
      setNoticeError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLinks();
  }, [loadLinks]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current && previewUrlRef.current.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(previewUrlRef.current);
        } catch {}
      }
    };
  }, []);

  const getFilesForLink = useCallback(
    (link: ShareLinkRow): SharedOwnedFile[] => {
      if (!Array.isArray(link.file_ids)) return [];
      const result: SharedOwnedFile[] = [];
      for (const fid of link.file_ids) {
        const f = filesById[fid];
        if (f && !f.deleted_at) {
          result.push(f);
        }
      }
      return result;
    },
    [filesById]
  );

  const stats = useMemo(() => {
    let activeCount = 0;
    let passwordCount = 0;
    let expiredCount = 0;
    for (const l of links) {
      if (isLinkExpired(l)) {
        expiredCount += 1;
      } else {
        activeCount += 1;
      }
      if (l.is_password_protected) {
        passwordCount += 1;
      }
    }
    return { activeCount, passwordCount, expiredCount };
  }, [links]);

  const filteredLinks = useMemo(() => {
    const term = search.trim().toLowerCase();
    return links.filter((link) => {
      const expired = isLinkExpired(link);
      if (filterTab === "active" && expired) return false;
      if (filterTab === "expired" && !expired) return false;
      if (filterTab === "password" && !link.is_password_protected) return false;

      if (!term) return true;
      const linkedFiles = getFilesForLink(link);
      const matchesFile = linkedFiles.some((f) => f.name.toLowerCase().includes(term));
      const matchesDate = formatDate(link.created_at).toLowerCase().includes(term);
      const matchesToken = link.share_token.toLowerCase().includes(term);
      return matchesFile || matchesDate || matchesToken;
    });
  }, [links, filterTab, search, getFilesForLink]);

  const getShareUrl = (token: string) => {
    if (typeof window === "undefined") return `/share/${token}`;
    return `${window.location.origin}/share/${token}`;
  };

  const handleCopyUrl = async (link: ShareLinkRow) => {
    const url = getShareUrl(link.share_token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLinkId(link.id);
      setNotice("Copied to clipboard!");
      setNoticeError(false);
      setTimeout(() => {
        setCopiedLinkId((curr) => (curr === link.id ? null : curr));
      }, 2000);
    } catch {
      setNotice("Could not copy automatically. Please copy the link manually.");
      setNoticeError(true);
    }
  };

  const handlePreviewOwnedFile = async (file: SharedOwnedFile) => {
    if (previewUrlRef.current && previewUrlRef.current.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = "";
    }
    setPreviewFile(file);
    setPreviewUrl("");
    setPreviewText("");
    setPreviewProgress(0);
    setPreviewBusy(true);

    try {
      const url = await storedFileUrl(file, {
        expiresIn: 600,
        onProgress: (pct) => {
          const clamped = Math.max(0, Math.min(100, Math.round(pct)));
          setPreviewProgress((prev) => (clamped > prev ? clamped : prev));
        },
      });

      if (!url) {
        setNotice(`Could not preview "${file.name}".`);
        setNoticeError(true);
        setPreviewFile(null);
        return;
      }

      previewUrlRef.current = url;
      setPreviewUrl(url);
      setPreviewProgress(100);

      const mime = getMimeType(file.name, file.mime_type);
      if (
        (mime.startsWith("text/") ||
          mime === "application/json" ||
          mime === "application/xml" ||
          /\.(ts|tsx|js|jsx|py|md|css|html|sql|json|txt|csv)$/i.test(file.name)) &&
        file.size_bytes <= 2 * 1024 * 1024
      ) {
        try {
          const resp = await fetch(url);
          if (resp.ok) {
            setPreviewText(await resp.text());
          }
        } catch {}
      }
    } catch {
      setNotice(`Could not preview "${file.name}".`);
      setNoticeError(true);
      setPreviewFile(null);
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleDownloadSingle = async (file: SharedOwnedFile) => {
    setDownloadBusyId(file.id);
    try {
      const url = await storedFileUrl(file, { downloadName: file.name, expiresIn: 120 });
      if (!url) {
        setNotice(`Could not download "${file.name}".`);
        setNoticeError(true);
        return;
      }
      triggerDownload(url, file.name);
      if (url.startsWith("blob:")) {
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
    } finally {
      setDownloadBusyId(null);
    }
  };

  const handleDownloadAllForLink = async (link: ShareLinkRow) => {
    const linkedFiles = getFilesForLink(link);
    if (linkedFiles.length === 0) return;
    if (linkedFiles.length === 1 && linkedFiles[0]) {
      await handleDownloadSingle(linkedFiles[0]);
      return;
    }

    setBulkDownloadBusy(true);
    try {
      const zip = new JSZip();
      const usedNames = new Map<string, number>();
      let added = 0;

      for (const file of linkedFiles) {
        let url: string | null = null;
        try {
          url = await storedFileUrl(file, { downloadName: file.name, expiresIn: 120 });
          if (url) {
            const resp = await fetch(url);
            if (resp.ok) {
              const buf = await resp.arrayBuffer();
              const count = usedNames.get(file.name.toLowerCase()) ?? 0;
              usedNames.set(file.name.toLowerCase(), count + 1);
              let entryName = file.name;
              if (count > 0) {
                const dotIdx = file.name.lastIndexOf(".");
                entryName =
                  dotIdx > 0
                    ? `${file.name.slice(0, dotIdx)} (${count})${file.name.slice(dotIdx)}`
                    : `${file.name} (${count})`;
              }
              zip.file(entryName, buf);
              added += 1;
            }
          }
        } catch {
          // Skip failed file
        } finally {
          if (url && url.startsWith("blob:")) {
            URL.revokeObjectURL(url);
          }
        }
      }

      if (added === 0) {
        setNotice("Could not download files from this link.");
        setNoticeError(true);
        return;
      }

      const zipBlob = await zip.generateAsync({ type: "blob", compression: "STORE" });
      const zipUrl = URL.createObjectURL(zipBlob);
      triggerDownload(zipUrl, `OneSpace-Shared-${added}.zip`);
      setTimeout(() => URL.revokeObjectURL(zipUrl), 10000);
      setNotice(`Downloaded ${added} files in OneSpace-Shared-${added}.zip.`);
      setNoticeError(false);
    } finally {
      setBulkDownloadBusy(false);
    }
  };

  const handleSavePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!passwordLink) return;
    if (plan === "free") {
      setPasswordError("Password-protected sharing links are only available on paid plans (Lite, Pro, Premium).");
      return;
    }
    if (newPassword.trim().length < 4) {
      setPasswordError("Password must be at least 4 characters.");
      return;
    }

    setPasswordBusy(true);
    setPasswordError("");
    try {
      const { data, error } = await (supabase.rpc as any)("update_share_link_password", {
        p_link_id: passwordLink.id,
        p_is_password_protected: true,
        p_new_password: newPassword.trim(),
      });

      if (error || !data?.success) {
        setPasswordError(error?.message || data?.error || "Could not update password.");
        return;
      }

      setLinks((prev) =>
        prev.map((l) => (l.id === passwordLink.id ? { ...l, is_password_protected: true } : l))
      );
      setPasswordLink(null);
      setNewPassword("");
      setNotice("Share link password updated.");
      setNoticeError(false);
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleRemovePassword = async () => {
    if (!passwordLink) return;
    setPasswordBusy(true);
    setPasswordError("");
    try {
      const { data, error } = await (supabase.rpc as any)("update_share_link_password", {
        p_link_id: passwordLink.id,
        p_is_password_protected: false,
        p_new_password: null,
      });

      if (error || !data?.success) {
        setPasswordError(error?.message || data?.error || "Could not remove password.");
        return;
      }

      setLinks((prev) =>
        prev.map((l) => (l.id === passwordLink.id ? { ...l, is_password_protected: false } : l))
      );
      setPasswordLink(null);
      setNewPassword("");
      setNotice("Password protection removed. The link is now public.");
      setNoticeError(false);
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleExtendExpiry = async (link: ShareLinkRow, addDays: number) => {
    setExtendBusyId(link.id);
    try {
      const { data, error } = await (supabase.rpc as any)("extend_share_link_expiry", {
        p_link_id: link.id,
        p_add_days: addDays,
      });

      if (error || !data?.success) {
        setNotice(error?.message || data?.error || "Could not extend link expiry.");
        setNoticeError(true);
        return;
      }

      const nextExpiresAt = data.expires_at ? String(data.expires_at) : null;
      setLinks((prev) =>
        prev.map((l) =>
          l.id === link.id
            ? {
                ...l,
                expires_at: nextExpiresAt,
                validity_days: addDays === 0 ? 0 : (l.validity_days ?? 0) + addDays,
              }
            : l
        )
      );
      setNotice(
        addDays === 0
          ? "Link validity set to Unlimited."
          : `Extended link expiry by +${addDays} ${addDays === 1 ? "day" : "days"}.`
      );
      setNoticeError(false);
    } finally {
      setExtendBusyId(null);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeLink) return;
    setRevokeBusy(true);
    try {
      const { data, error } = await (supabase.rpc as any)("delete_share_link", {
        p_link_id: revokeLink.id,
      });

      if (error || !data?.success) {
        setNotice(error?.message || data?.error || "Could not revoke link.");
        setNoticeError(true);
        return;
      }

      setLinks((prev) => prev.filter((l) => l.id !== revokeLink.id));
      if (viewingLink?.id === revokeLink.id) {
        setViewingLink(null);
      }
      setRevokeLink(null);
      setNotice("Share link revoked. Anyone with the link has lost access immediately.");
      setNoticeError(false);
    } finally {
      setRevokeBusy(false);
    }
  };

  const viewingLinkFiles = useMemo(
    () => (viewingLink ? getFilesForLink(viewingLink) : []),
    [viewingLink, getFilesForLink]
  );

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-archive-line bg-surface/95 backdrop-blur px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button asChild variant="ghost" size="icon" className="size-8 rounded-lg">
              <Link to="/" title="Back to library">
                <ArrowLeft className="size-4" />
              </Link>
            </Button>
            <div className="size-8 overflow-hidden rounded-lg shadow-xs">
              <img src={onespaceLogo} alt="OneSpace" className="h-full w-full object-cover" />
            </div>
            <div>
              <h1 className="font-display text-base font-semibold leading-tight flex items-center gap-2">
                <Link2 className="size-4 text-primary" /> Shared Links
              </h1>
              <p className="text-[11px] text-muted-foreground">
                View, protect, extend, or revoke temporary file sharing links
              </p>
            </div>
          </div>

          <Button asChild size="sm" variant="outline" className="h-8 text-xs">
            <Link to="/">Back to Library</Link>
          </Button>
        </div>
      </header>

      <section className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        {notice && (
          <div
            className={`flex items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-xs ${
              noticeError ? "bg-destructive/10 text-destructive" : "bg-secondary text-secondary-foreground"
            }`}
          >
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice("")}>
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex min-h-56 items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-5 animate-spin text-primary" />
            Loading your shared links…
          </div>
        ) : !userId ? (
          <div className="rounded-2xl border border-archive-line bg-surface p-10 text-center space-y-3">
            <Lock className="mx-auto size-8 text-primary" />
            <p className="font-display text-base font-semibold">Sign in required</p>
            <p className="text-xs text-muted-foreground">
              Sign in to your OneSpace account to manage your shared links.
            </p>
            <Button asChild size="sm" className="h-8 text-xs">
              <Link to="/">Go to Sign In</Link>
            </Button>
          </div>
        ) : (
          <>
            {/* Top Summary Cards */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-archive-line bg-surface p-4">
                <p className="text-[11px] font-medium text-muted-foreground">Active Links</p>
                <p className="mt-1 font-display text-2xl font-semibold text-emerald-600">
                  {stats.activeCount}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">Currently accessible to recipients</p>
              </div>
              <div className="rounded-xl border border-archive-line bg-surface p-4">
                <p className="text-[11px] font-medium text-muted-foreground">Password-Protected</p>
                <p className="mt-1 font-display text-2xl font-semibold text-primary">
                  {stats.passwordCount}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">Secured with a passkey</p>
              </div>
              <div className="rounded-xl border border-archive-line bg-surface p-4">
                <p className="text-[11px] font-medium text-muted-foreground">Expired</p>
                <p className="mt-1 font-display text-2xl font-semibold text-destructive">
                  {stats.expiredCount}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">Past validity deadline</p>
              </div>
            </div>

            {/* Filter Tabs & Search */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-archive-line bg-surface p-1 text-xs">
                {(
                  [
                    ["all", `All (${links.length})`],
                    ["active", `Active (${stats.activeCount})`],
                    ["password", `Password Protected (${stats.passwordCount})`],
                    ["expired", `Expired (${stats.expiredCount})`],
                  ] as const
                ).map(([tabKey, label]) => (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setFilterTab(tabKey)}
                    className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                      filterTab === tabKey
                        ? "bg-primary/15 text-primary"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by file name or date…"
                  className="h-9 rounded-lg pl-8 text-xs"
                />
              </div>
            </div>

            {/* Shared Link Cards */}
            {filteredLinks.length === 0 ? (
              <div className="rounded-2xl border border-archive-line bg-surface p-10 text-center text-sm text-muted-foreground">
                <Link2 className="mx-auto mb-3 size-8 text-muted-foreground" />
                {links.length === 0
                  ? "You haven’t created any shared links yet. Select files in your library and click Share File."
                  : "No shared links match this filter."}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredLinks.map((link) => {
                  const expired = isLinkExpired(link);
                  const linkedFiles = getFilesForLink(link);
                  const totalBytes = linkedFiles.reduce((acc, f) => acc + (f.size_bytes || 0), 0);
                  const shareUrl = getShareUrl(link.share_token);
                  const shortDisplayUrl = shareUrl.replace(/^https?:\/\//, "");
                  const missingCount = Math.max(0, (link.file_ids?.length || 0) - linkedFiles.length);

                  return (
                    <div
                      key={link.id}
                      onClick={() => setViewingLink(link)}
                      className="cursor-pointer rounded-xl border border-archive-line bg-surface p-4 transition-colors hover:border-primary/40"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-2">
                          {/* URL + Copy */}
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate rounded-md border border-archive-line bg-background px-2.5 py-1 font-mono text-[11px] text-foreground max-w-full sm:max-w-md">
                              {shortDisplayUrl}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCopyUrl(link);
                              }}
                              className="h-7 gap-1.5 text-[11px]"
                            >
                              {copiedLinkId === link.id ? (
                                <>
                                  <Check className="size-3 text-emerald-600" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="size-3" /> Copy Link
                                </>
                              )}
                            </Button>
                          </div>

                          {/* Status & Protection Badges */}
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
                                expired
                                  ? "bg-destructive/10 text-destructive"
                                  : "bg-emerald-500/10 text-emerald-600"
                              }`}
                            >
                              <span
                                className={`size-1.5 rounded-full ${
                                  expired ? "bg-destructive" : "bg-emerald-500"
                                }`}
                              />
                              {expired ? "Expired" : "Active"}
                            </span>

                            <span className="inline-flex items-center gap-1 text-muted-foreground">
                              <Clock3 className="size-3" />
                              {formatRemainingText(link)}
                            </span>

                            <span className="inline-flex items-center gap-1 rounded-full border border-archive-line bg-background px-2 py-0.5 text-muted-foreground">
                              {link.is_password_protected ? (
                                <>
                                  <Lock className="size-3 text-primary" /> Password Protected
                                </>
                              ) : (
                                <>
                                  <Globe className="size-3 text-primary" /> Public Link
                                </>
                              )}
                            </span>
                          </div>

                          {/* Files Summary */}
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                              <Files className="size-3.5 text-primary" />
                              {linkedFiles.length} {linkedFiles.length === 1 ? "file" : "files"} · {readableSize(totalBytes)}
                            </span>
                            {linkedFiles.length > 0 && (
                              <span className="truncate max-w-md text-[11px]">
                                ({linkedFiles
                                  .slice(0, 3)
                                  .map((f) => f.name)
                                  .join(", ")}
                                {linkedFiles.length > 3 ? ` +${linkedFiles.length - 3} more` : ""})
                              </span>
                            )}
                            {missingCount > 0 && (
                              <span className="text-[11px] text-amber-600">
                                ({missingCount} deleted from library)
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Action Controls */}
                        <div
                          className="flex flex-wrap items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setViewingLink(link)}
                            className="h-8 gap-1.5 text-xs"
                          >
                            <Eye className="size-3.5" /> View Files
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setPasswordLink(link);
                              setNewPassword("");
                              setShowNewPassword(false);
                              setPasswordError("");
                            }}
                            className="h-8 gap-1.5 text-xs"
                          >
                            <KeyRound className="size-3.5" />
                            {link.is_password_protected ? "Password" : "Add Password"}
                          </Button>

                          <select
                            aria-label="Extend Expiry"
                            disabled={extendBusyId === link.id}
                            value=""
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) return;
                              void handleExtendExpiry(link, Number(val));
                            }}
                            className="h-8 rounded-md border border-archive-line bg-background px-2 text-xs text-foreground focus:outline-none"
                          >
                            <option value="">
                              {extendBusyId === link.id ? "Extending…" : "Extend Expiry"}
                            </option>
                            <option value="1">+1 Day</option>
                            <option value="7">+7 Days</option>
                            <option value="15">+15 Days</option>
                            <option value="30">+30 Days</option>
                            {plan === "pro" && <option value="0">Unlimited (Pro)</option>}
                          </select>

                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            onClick={() => setRevokeLink(link)}
                            className="h-8 gap-1.5 text-xs"
                          >
                            <Trash2 className="size-3.5" /> Revoke
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>

      {/* 1. View Shared Files Modal */}
      <Dialog open={viewingLink !== null} onOpenChange={(open) => !open && setViewingLink(null)}>
        <DialogContent className="max-h-[88dvh] w-[95vw] max-w-2xl overflow-y-auto rounded-xl border-archive-line bg-surface p-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-lg">
              <Files className="size-5 text-primary" /> Shared Files
            </DialogTitle>
            <DialogDescription className="text-xs">
              {viewingLink
                ? `${viewingLinkFiles.length} available ${viewingLinkFiles.length === 1 ? "file" : "files"} · ${formatRemainingText(viewingLink)}`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {viewingLink && (
            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleCopyUrl(viewingLink)}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Copy className="size-3.5" /> Copy Share Link
                </Button>
                {viewingLinkFiles.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={bulkDownloadBusy}
                    onClick={() => void handleDownloadAllForLink(viewingLink)}
                    className="h-8 gap-1.5 text-xs"
                  >
                    <Download className="size-3.5" />
                    {bulkDownloadBusy ? "Preparing…" : `Download All (${viewingLinkFiles.length})`}
                  </Button>
                )}
              </div>

              {viewingLinkFiles.length === 0 ? (
                <div className="rounded-xl border border-archive-line bg-background p-8 text-center text-xs text-muted-foreground">
                  All files originally attached to this link have been deleted from your library.
                </div>
              ) : (
                <div className="divide-y divide-archive-line rounded-xl border border-archive-line bg-background">
                  {viewingLinkFiles.map((file) => {
                    const ext = file.name.split(".").pop()?.slice(0, 5).toUpperCase() || "FILE";
                    return (
                      <div
                        key={file.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => void handlePreviewOwnedFile(file)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left hover:text-primary"
                        >
                          <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary/10 font-mono text-[10px] font-semibold text-primary">
                            {ext}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-foreground">{file.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {readableSize(file.size_bytes)}
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            title="Preview"
                            onClick={() => void handlePreviewOwnedFile(file)}
                            className="size-8"
                          >
                            <Eye className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            title="Download"
                            disabled={downloadBusyId === file.id}
                            onClick={() => void handleDownloadSingle(file)}
                            className="size-8"
                          >
                            {downloadBusyId === file.id ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <Download className="size-4" />
                            )}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 2. In-App File Preview Modal */}
      <Dialog
        open={previewFile !== null}
        onOpenChange={(open) => {
          if (!open) {
            if (previewUrlRef.current && previewUrlRef.current.startsWith("blob:")) {
              URL.revokeObjectURL(previewUrlRef.current);
              previewUrlRef.current = "";
            }
            setPreviewFile(null);
            setPreviewUrl("");
            setPreviewText("");
            setPreviewProgress(0);
          }
        }}
      >
        <DialogContent className="max-h-[92dvh] w-[95vw] max-w-4xl overflow-y-auto rounded-xl border-archive-line bg-surface p-4 sm:p-6">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-8">
              <DialogTitle className="break-all font-display text-base flex items-center gap-2">
                <span>{previewFile?.name ?? "Preview"}</span>
                {previewUrl && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-normal text-primary">
                    <ShieldCheck className="size-3" /> Decrypted
                  </span>
                )}
              </DialogTitle>
              {previewUrl && previewFile && (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => window.open(previewUrl, "_blank")}
                    className="h-8 gap-1.5 text-xs hidden sm:flex"
                  >
                    <ExternalLink className="size-3.5" /> Open
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
                    <a href={previewUrl} download={previewFile.name}>
                      <Download className="size-3.5" /> Download
                    </a>
                  </Button>
                </div>
              )}
            </div>
            <DialogDescription className="text-xs">
              {previewFile ? `${readableSize(previewFile.size_bytes)} · ${previewFile.mime_type}` : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="flex min-h-[55vh] w-full flex-col items-center justify-center overflow-hidden rounded-md border border-archive-line bg-background p-3">
            {previewBusy ? (
              <div className="w-full max-w-xs space-y-3 text-center">
                <Loader2 className="mx-auto size-7 animate-spin text-primary" />
                <p className="text-xs font-medium">Decrypting file… ({previewProgress}%)</p>
                <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-200"
                    style={{ width: `${previewProgress}%` }}
                  />
                </div>
              </div>
            ) : previewFile && previewUrl ? (
              (() => {
                const mime = getMimeType(previewFile.name, previewFile.mime_type);
                if (mime.startsWith("image/")) {
                  return (
                    <img
                      src={previewUrl}
                      alt={previewFile.name}
                      className="max-h-[65dvh] max-w-full rounded-md object-contain"
                    />
                  );
                }
                if (mime.startsWith("video/")) {
                  return (
                    <video
                      controls
                      autoPlay
                      playsInline
                      src={previewUrl}
                      className="max-h-[65dvh] max-w-full rounded-md bg-black"
                    />
                  );
                }
                if (mime.startsWith("audio/")) {
                  return <audio controls autoPlay src={previewUrl} className="w-full max-w-lg" />;
                }
                if (mime === "application/pdf" || previewFile.name.toLowerCase().endsWith(".pdf")) {
                  return (
                    <iframe
                      title={previewFile.name}
                      src={`${previewUrl}#toolbar=1&view=FitH`}
                      className="min-h-[65vh] w-full rounded-md border-0 bg-white"
                    />
                  );
                }
                if (previewText) {
                  return (
                    <pre className="max-h-[65dvh] w-full overflow-auto whitespace-pre-wrap break-words p-3 text-left font-mono text-xs">
                      {previewText}
                    </pre>
                  );
                }
                return (
                  <div className="space-y-3 p-6 text-center">
                    <FileText className="mx-auto size-10 text-primary" />
                    <p className="text-sm font-medium">{previewFile.name}</p>
                    <Button asChild size="sm" className="h-8 gap-1.5 text-xs">
                      <a href={previewUrl} download={previewFile.name}>
                        <Download className="size-3.5" /> Download File
                      </a>
                    </Button>
                  </div>
                );
              })()
            ) : (
              <p className="text-xs text-muted-foreground">Preview unavailable.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* 3. Change / Toggle Password Modal */}
      <Dialog open={passwordLink !== null} onOpenChange={(open) => !open && setPasswordLink(null)}>
        <DialogContent className="max-w-sm rounded-xl border-archive-line bg-surface p-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-lg">
              <KeyRound className="size-4 text-primary" />
              {passwordLink?.is_password_protected ? "Manage Link Password" : "Add Password Protection"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {passwordLink?.is_password_protected
                ? "Set a new passkey for this link or remove password protection to make it public."
                : "Require recipients to enter a password before opening this shared link."}
            </DialogDescription>
          </DialogHeader>

          {plan === "free" && !passwordLink?.is_password_protected ? (
            <div className="space-y-3 pt-2 text-center">
              <div className="rounded-lg border border-archive-line bg-secondary/50 p-4 space-y-1.5">
                <Lock className="mx-auto size-5 text-primary" />
                <p className="text-xs font-semibold">Paid Plan Feature</p>
                <p className="text-xs text-muted-foreground">
                  Password-protected sharing links are available on Lite, Pro, and Premium plans.
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPasswordLink(null)}
                  className="h-8 text-xs"
                >
                  Cancel
                </Button>
                <Button asChild size="sm" className="h-8 text-xs">
                  <Link to="/pricing">Upgrade Plan</Link>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSavePassword} className="space-y-3 pt-2">
              <label className="block space-y-1.5 text-xs font-medium">
                {passwordLink?.is_password_protected ? "New Password" : "Link Password"}
                <div className="relative">
                  <Input
                    required
                    minLength={4}
                    type={showNewPassword ? "text" : "password"}
                    placeholder="Enter password (min 4 characters)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="h-9 pr-9 rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showNewPassword ? "Hide password" : "Show password"}
                  >
                    {showNewPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </button>
                </div>
              </label>

              {passwordError && (
                <p role="alert" className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                  {passwordError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {passwordLink?.is_password_protected ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={passwordBusy}
                    onClick={() => void handleRemovePassword()}
                    className="h-8 gap-1 text-xs text-destructive hover:bg-destructive/10"
                  >
                    <Unlock className="size-3.5" /> Remove Password
                  </Button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={passwordBusy}
                    onClick={() => setPasswordLink(null)}
                    className="h-8 text-xs"
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={passwordBusy} className="h-8 text-xs">
                    {passwordBusy ? "Saving…" : "Save Password"}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* 4. Revoke / Delete Link Confirmation Modal */}
      <Dialog open={revokeLink !== null} onOpenChange={(open) => !open && setRevokeLink(null)}>
        <DialogContent className="max-w-sm rounded-xl border-archive-line bg-surface p-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-base">
              <Trash2 className="size-4 text-destructive" /> Revoke &amp; Delete Link?
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              Anyone with this link will immediately lose access and be redirected away. Your original files in your library will stay safe.
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end gap-2 pt-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={revokeBusy}
              onClick={() => setRevokeLink(null)}
              className="h-8 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={revokeBusy}
              onClick={() => void handleConfirmRevoke()}
              className="h-8 text-xs"
            >
              {revokeBusy ? "Revoking…" : "Revoke Access"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
