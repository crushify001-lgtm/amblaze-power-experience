import { useRef, useState, type ChangeEvent } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { formatPrice, productImage } from "@/lib/catalog";
import { readJsonField, readJsonObject, slugify } from "./admin-utils";

export type AdminProductWithImages = Tables<"products"> & {
  product_images: Tables<"product_images">[];
};

export type ProductStudioMode = "create" | "edit" | "duplicate";

interface StudioImageItem {
  id: string;
  url: string;
  alt: string;
  isPrimary: boolean;
}

const BADGE_OPTIONS = ["None", "New", "Best Seller", "Flagship"] as const;

export function AdminProductStudio({
  mode,
  initialProduct,
  categories,
  nextSortOrder,
  onBack,
  onSaved,
}: {
  mode: ProductStudioMode;
  initialProduct: AdminProductWithImages | null;
  categories: Tables<"categories">[];
  nextSortOrder: number;
  onBack: () => void;
  onSaved: () => Promise<void>;
}) {
  const isEdit = mode === "edit" && initialProduct !== null;
  const specsObj = readJsonObject(initialProduct?.specifications);
  const initialPorts = Array.isArray(specsObj["ports"])
    ? (specsObj["ports"] as Json[]).map(String).join(", ")
    : readJsonField(initialProduct?.specifications, "connector");

  const [name, setName] = useState(
    mode === "duplicate" && initialProduct ? `${initialProduct.name} (Copy)` : (initialProduct?.name ?? ""),
  );
  const [subtitle, setSubtitle] = useState(readJsonField(initialProduct?.specifications, "subtitle"));
  const [slug, setSlug] = useState(
    mode === "duplicate" && initialProduct
      ? `${initialProduct.slug}-copy-${Date.now().toString().slice(-4)}`
      : (initialProduct?.slug ?? ""),
  );
  const [slugTouched, setSlugTouched] = useState(Boolean(initialProduct));
  const [categoryId, setCategoryId] = useState(initialProduct?.category_id ?? categories[0]?.id ?? "");
  const [description, setDescription] = useState(initialProduct?.description ?? "");

  // Pricing & Stock
  const [priceInr, setPriceInr] = useState(
    initialProduct ? String(initialProduct.price_inr) : "699",
  );
  const [mrpInr, setMrpInr] = useState(readJsonField(initialProduct?.specifications, "mrp_inr"));
  const [stockQty, setStockQty] = useState(
    initialProduct?.stock_qty !== null && initialProduct?.stock_qty !== undefined
      ? String(initialProduct.stock_qty)
      : "25",
  );

  // Structured Tech Specs
  const [wattageW, setWattageW] = useState(readJsonField(initialProduct?.specifications, "wattage_w"));
  const [currentA, setCurrentA] = useState(
    readJsonField(initialProduct?.specifications, "output_current_a"),
  );
  const [portsText, setPortsText] = useState(initialPorts);
  const [protocol, setProtocol] = useState(readJsonField(initialProduct?.specifications, "protocol"));
  const [lengthOrMaterial, setLengthOrMaterial] = useState(
    readJsonField(initialProduct?.specifications, "length_m") ||
      readJsonField(initialProduct?.specifications, "material"),
  );
  const [inTheBox, setInTheBox] = useState(readJsonField(initialProduct?.specifications, "in_the_box"));

  // Warranty & Badges
  const [badgeLabel, setBadgeLabel] = useState<string>(
    readJsonField(initialProduct?.specifications, "badge") || "None",
  );
  const [isFeatured, setIsFeatured] = useState(Boolean(initialProduct?.is_featured));

  // Multi-image gallery
  const [images, setImages] = useState<StudioImageItem[]>(() => {
    if (initialProduct?.product_images?.length) {
      const sorted = [...initialProduct.product_images].sort((a, b) => a.sort_order - b.sort_order);
      return sorted
        .filter((img) => Boolean(img.image_url))
        .map((img, idx) => ({
          id: img.id || `img-${idx}`,
          url: img.image_url ?? "",
          alt: img.alt_text || initialProduct.name,
          isPrimary: img.is_primary || idx === 0,
        }));
    }
    if (initialProduct) {
      const fallback = productImage(initialProduct);
      if (fallback) {
        return [{ id: "existing-primary", url: fallback, alt: initialProduct.name, isPrimary: true }];
      }
    }
    return [];
  });
  const [urlDraft, setUrlDraft] = useState("");
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [saving, setSaving] = useState<"draft" | "publish" | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function handleNameChange(val: string) {
    setName(val);
    if (!slugTouched) {
      setSlug(slugify(val));
    }
  }

  function addImageUrl() {
    const cleaned = urlDraft.trim();
    if (!cleaned) return;
    if (!/^(\/|https?:\/\/|data:image\/)/i.test(cleaned)) {
      toast.error("Enter a valid image URL starting with https:// or /products/...");
      return;
    }
    setImages((prev) => [
      ...prev,
      {
        id: `url-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        url: cleaned,
        alt: `${name.trim() || "AMBLAZE product"} studio view`,
        isPrimary: prev.length === 0,
      },
    ]);
    setUrlDraft("");
  }

  async function handleFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    setUploadingFiles(true);
    const added: StudioImageItem[] = [];

    for (const file of files) {
      if (!file.type.startsWith("image/")) {
        toast.error(`Skipped ${file.name} (not an image).`);
        continue;
      }

      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const filePath = `products/${slugify(slug || name || "item")}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)}.${ext}`;

      let finalUrl = "";
      try {
        const { error: uploadError } = await supabase.storage
          .from("product-images")
          .upload(filePath, file, { upsert: true, contentType: file.type });

        if (!uploadError) {
          const { data: pub } = supabase.storage.from("product-images").getPublicUrl(filePath);
          finalUrl = pub.publicUrl;
        }
      } catch {
        // Fallback below if storage bucket is unavailable
      }

      if (!finalUrl) {
        finalUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
          reader.onerror = () => resolve("");
          reader.readAsDataURL(file);
        });
      }

      if (finalUrl) {
        added.push({
          id: `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          url: finalUrl,
          alt: `${name.trim() || "AMBLAZE product"} photo`,
          isPrimary: false,
        });
      }
    }

    if (added.length > 0) {
      setImages((prev) => {
        const next = [...prev, ...added];
        if (!next.some((item) => item.isPrimary) && next[0]) {
          next[0] = { ...next[0], isPrimary: true };
        }
        return next;
      });
      toast.success(`Added ${added.length} image${added.length === 1 ? "" : "s"} to gallery.`);
    }

    setUploadingFiles(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function setPrimaryImage(id: string) {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (!target) return prev;
      const rest = prev.filter((i) => i.id !== id).map((i) => ({ ...i, isPrimary: false }));
      return [{ ...target, isPrimary: true }, ...rest];
    });
  }

  function moveImage(index: number, delta: -1 | 1) {
    setImages((prev) => {
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const current = copy[index];
      const swap = copy[nextIdx];
      if (!current || !swap) return prev;
      copy[index] = swap;
      copy[nextIdx] = current;
      return copy.map((img, i) => ({ ...img, isPrimary: i === 0 }));
    });
  }

  function removeImage(id: string) {
    setImages((prev) => {
      const filtered = prev.filter((i) => i.id !== id);
      if (filtered.length > 0 && !filtered.some((i) => i.isPrimary) && filtered[0]) {
        filtered[0] = { ...filtered[0], isPrimary: true };
      }
      return filtered;
    });
  }

  async function handleSave(publishLive: boolean) {
    const cleanedName = name.trim();
    const cleanedSlug = slugify(slug || cleanedName);
    const parsedPrice = Number(priceInr);
    const parsedStock = Number(stockQty);

    if (!cleanedName || !cleanedSlug) {
      toast.error("Product title and slug are required.");
      return;
    }
    if (!categoryId) {
      toast.error("Select a category.");
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 1) {
      toast.error("Enter a valid selling price in INR.");
      return;
    }

    const nextSpecs: Record<string, Json> = { ...specsObj };
    if (subtitle.trim()) nextSpecs["subtitle"] = subtitle.trim();
    else delete nextSpecs["subtitle"];

    if (wattageW.trim() && Number.isFinite(Number(wattageW))) {
      nextSpecs["wattage_w"] = Number(wattageW);
    }
    if (currentA.trim() && Number.isFinite(Number(currentA))) {
      nextSpecs["output_current_a"] = Number(currentA);
    }
    if (portsText.trim()) {
      const portList = portsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      nextSpecs["ports"] = portList;
      nextSpecs["connector"] = portsText.trim();
    }
    if (protocol.trim()) nextSpecs["protocol"] = protocol.trim();
    if (lengthOrMaterial.trim()) {
      const numVal = Number(lengthOrMaterial);
      if (Number.isFinite(numVal) && numVal > 0 && numVal <= 10) {
        nextSpecs["length_m"] = numVal;
      } else {
        nextSpecs["material"] = lengthOrMaterial.trim();
      }
    }
    if (inTheBox.trim()) nextSpecs["in_the_box"] = inTheBox.trim();

    const parsedMrp = Number(mrpInr);
    if (mrpInr.trim() && Number.isFinite(parsedMrp) && parsedMrp > parsedPrice) {
      nextSpecs["mrp_inr"] = Math.round(parsedMrp);
    } else {
      delete nextSpecs["mrp_inr"];
    }

    if (badgeLabel && badgeLabel !== "None") {
      nextSpecs["badge"] = badgeLabel;
    } else {
      delete nextSpecs["badge"];
    }
    nextSpecs["warranty"] = "3M Standard + 3M Free Extended (6M Total)";

    setSaving(publishLive ? "publish" : "draft");
    try {
      let targetProductId = initialProduct?.id ?? "";

      if (isEdit && initialProduct) {
        const { data, error } = await supabase
          .from("products")
          .update({
            name: cleanedName,
            slug: cleanedSlug,
            category_id: categoryId,
            price_inr: Math.round(parsedPrice),
            stock_qty: Number.isInteger(parsedStock) && parsedStock >= 0 ? parsedStock : 0,
            description: description.trim() || `${cleanedName} by AMBLAZE.`,
            specifications: nextSpecs,
            is_active: publishLive,
            is_featured: isFeatured,
          })
          .eq("id", initialProduct.id)
          .select("id");

        if (error || !data?.length) {
          toast.error(error?.message ?? "Product update blocked.");
          return;
        }
        targetProductId = initialProduct.id;
      } else {
        const { data: inserted, error } = await supabase
          .from("products")
          .insert({
            name: cleanedName,
            slug: cleanedSlug,
            category_id: categoryId,
            price_inr: Math.round(parsedPrice),
            stock_qty: Number.isInteger(parsedStock) && parsedStock >= 0 ? parsedStock : 0,
            description: description.trim() || `${cleanedName} by AMBLAZE.`,
            specifications: nextSpecs,
            source_listing_url: "https://amblaze.store",
            is_active: publishLive,
            is_featured: isFeatured,
            sort_order: nextSortOrder,
          })
          .select("id")
          .single();

        if (error || !inserted) {
          toast.error(error?.message ?? "Could not create product.");
          return;
        }
        targetProductId = inserted.id;
      }

      // Sync product_images cleanly (replace existing set for this product)
      if (targetProductId) {
        await supabase.from("product_images").delete().eq("product_id", targetProductId);
        if (images.length > 0) {
          const ordered = [
            ...images.filter((i) => i.isPrimary),
            ...images.filter((i) => !i.isPrimary),
          ];
          const rows = ordered.map((img, idx) => ({
            product_id: targetProductId,
            asset_key: `${cleanedSlug}-view-${String(idx + 1).padStart(2, "0")}-${Date.now()}`,
            image_url: img.url,
            alt_text: img.alt || `${cleanedName} studio photo`,
            is_primary: idx === 0,
            sort_order: idx,
            source_url: "https://amblaze.store",
          }));
          const { error: imgErr } = await supabase.from("product_images").insert(rows);
          if (imgErr) {
            toast.error(`Product saved, but image sync failed: ${imgErr.message}`);
          }
        }
      }

      toast.success(
        publishLive
          ? `${cleanedName} published live to storefront!`
          : `${cleanedName} saved as hidden draft.`,
      );
      await onSaved();
      onBack();
    } finally {
      setSaving(null);
    }
  }

  const primaryPreviewImg = images.find((i) => i.isPrimary)?.url ?? images[0]?.url ?? null;
  const previewPrice = Number.isFinite(Number(priceInr)) && Number(priceInr) > 0 ? Number(priceInr) : 0;
  const previewMrp = Number.isFinite(Number(mrpInr)) && Number(mrpInr) > previewPrice ? Number(mrpInr) : null;

  return (
    <div className="space-y-6">
      {/* Studio Action Header */}
      <div className="sticky top-[68px] z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E1626]/95 px-5 py-3.5 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onBack}
            className="h-9 rounded-xl border-white/15 bg-[#060A13] text-xs text-slate-200 hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Inventory
          </Button>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#245FFF]">
              AMBLAZE Product Studio
            </p>
            <h2 className="font-display text-base font-bold text-white sm:text-lg">
              {mode === "edit"
                ? `Edit: ${initialProduct?.name ?? ""}`
                : mode === "duplicate"
                  ? "Duplicate Product as Template"
                  : "Add New Product"}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={saving !== null}
            onClick={() => void handleSave(false)}
            className="h-9 rounded-xl border-white/15 bg-[#060A13] px-4 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            {saving === "draft" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save Draft
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving !== null}
            onClick={() => void handleSave(true)}
            className="h-9 rounded-xl bg-[#FF6538] px-5 text-xs font-bold text-white shadow-lg shadow-[#FF6538]/20 hover:bg-[#FF8A54]"
          >
            {saving === "publish" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {isEdit ? "Update & Publish Live" : "Publish Live"}
          </Button>
        </div>
      </div>

      {/* 6-Card Studio Grid */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left & Center Workspace (8 cols) */}
        <div className="space-y-5 xl:col-span-8">
          {/* 1. Basic Info */}
          <section className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                1. Basic Info
              </h3>
              <span className="text-[11px] text-slate-400">Title, category &amp; copy</span>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs text-slate-300">Product Title *</Label>
                <Input
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="e.g. AMBLAZE 65W Adaptive Fast Charging 5.4A Wall Charger"
                  className="h-10 border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-300">Subtitle / Tagline</Label>
                <Input
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="e.g. Compact high-current fast charging"
                  className="h-10 border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-300">Category *</Label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="h-10 w-full rounded-md border border-white/15 bg-[#060A13] px-3 text-sm text-white"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs text-slate-300">Product Slug (URL) *</Label>
                <Input
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(slugify(e.target.value));
                  }}
                  placeholder="charger-65w-gan"
                  className="h-10 border-white/15 bg-[#060A13] font-mono text-xs text-slate-200"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs text-slate-300">Full Description</Label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="Describe charging performance, safety protection, and everyday build quality..."
                  className="border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
            </div>
          </section>

          {/* 2. Multi-Image Media Gallery */}
          <section className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                  2. Multi-Image Media Gallery ({images.length})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Upload multiple photos or paste URLs. First starred tile is the storefront cover.
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleFilesSelected(e)}
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={uploadingFiles}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-9 rounded-xl bg-[#245FFF] px-3.5 text-xs font-semibold text-white hover:bg-[#1b4de0]"
                >
                  {uploadingFiles ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  Upload Photos
                </Button>
              </div>
            </div>

            <div className="flex gap-2">
              <Input
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addImageUrl();
                  }
                }}
                placeholder="Paste image URL (https://... or /products/charger-65w/view-01.jpg)"
                className="h-10 border-white/15 bg-[#060A13] text-xs text-white"
              />
              <Button
                type="button"
                variant="outline"
                onClick={addImageUrl}
                className="h-10 shrink-0 rounded-xl border-white/15 bg-[#060A13] px-4 text-xs text-white hover:bg-white/10"
              >
                <Plus className="h-3.5 w-3.5" /> Add URL
              </Button>
            </div>

            {images.length === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 flex w-full flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-[#060A13]/60 px-4 py-8 text-center text-xs text-slate-400 transition hover:border-[#245FFF] hover:text-white"
              >
                <ImagePlus className="mb-2 h-7 w-7 text-[#245FFF]" />
                <span className="font-semibold text-white">Click to upload multiple product photos</span>
                <span className="mt-1 text-[11px] text-slate-500">
                  PNG, JPG, or WEBP — supports multi-angle storefront gallery &amp; hover swap
                </span>
              </button>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {images.map((img, idx) => (
                  <div
                    key={img.id}
                    className={`group relative overflow-hidden rounded-xl border p-2 ${
                      img.isPrimary
                        ? "border-[#245FFF] bg-[#245FFF]/10"
                        : "border-white/10 bg-[#060A13]"
                    }`}
                  >
                    <div className="relative aspect-square overflow-hidden rounded-lg bg-white p-1.5">
                      <img
                        src={img.url}
                        alt={img.alt}
                        className="h-full w-full object-contain"
                      />
                      {img.isPrimary && (
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-[#245FFF] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                          Primary
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveImage(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Move image left"
                          className="rounded bg-white/5 p-1 text-slate-300 hover:bg-white/15 disabled:opacity-30"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveImage(idx, 1)}
                          disabled={idx === images.length - 1}
                          aria-label="Move image right"
                          className="rounded bg-white/5 p-1 text-slate-300 hover:bg-white/15 disabled:opacity-30"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPrimaryImage(img.id)}
                          title="Set as primary cover"
                          className={`rounded p-1 ${
                            img.isPrimary
                              ? "text-amber-400"
                              : "text-slate-400 hover:bg-white/10 hover:text-amber-300"
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${img.isPrimary ? "fill-amber-400" : ""}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImage(img.id)}
                          title="Remove image"
                          className="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. Technical Specs */}
          <section className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
            <h3 className="mb-4 font-display text-sm font-bold uppercase tracking-wider text-white">
              3. Technical Specifications
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-300">Wattage (W)</Label>
                <Input
                  type="number"
                  value={wattageW}
                  onChange={(e) => setWattageW(e.target.value)}
                  placeholder="e.g. 65"
                  className="h-10 border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-300">Output Current (A)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={currentA}
                  onChange={(e) => setCurrentA(e.target.value)}
                  placeholder="e.g. 5.4"
                  className="h-10 border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-300">Length (m) / Material</Label>
                <Input
                  value={lengthOrMaterial}
                  onChange={(e) => setLengthOrMaterial(e.target.value)}
                  placeholder="e.g. 1 or Nylon Braided"
                  className="h-10 border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs text-slate-300">Ports / Connectors (comma separated)</Label>
                <Input
                  value={portsText}
                  onChange={(e) => setPortsText(e.target.value)}
                  placeholder="e.g. USB-C, USB-A"
                  className="h-10 border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-300">Fast Charge Protocol</Label>
                <Input
                  value={protocol}
                  onChange={(e) => setProtocol(e.target.value)}
                  placeholder="e.g. USB-C PD 3.0, PPS"
                  className="h-10 border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label className="text-xs text-slate-300">In-the-Box Contents</Label>
                <Input
                  value={inTheBox}
                  onChange={(e) => setInTheBox(e.target.value)}
                  placeholder="e.g. 65W Wall Charger + Detachable 5.4A Fast Cable"
                  className="h-10 border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Right Sidebar (4 cols): Pricing, Warranty & Live Storefront Preview */}
        <div className="space-y-5 xl:col-span-4">
          {/* 4. Pricing & Stock */}
          <section className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
            <h3 className="mb-4 font-display text-sm font-bold uppercase tracking-wider text-white">
              4. Pricing &amp; Stock
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-300">Selling Price (₹) *</Label>
                <Input
                  type="number"
                  min={1}
                  value={priceInr}
                  onChange={(e) => setPriceInr(e.target.value)}
                  className="h-10 border-white/15 bg-[#060A13] text-sm font-bold text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-300">Compare-at MRP (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  value={mrpInr}
                  onChange={(e) => setMrpInr(e.target.value)}
                  placeholder="Optional"
                  className="h-10 border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs text-slate-300">Stock Quantity *</Label>
                <Input
                  type="number"
                  min={0}
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="h-10 border-white/15 bg-[#060A13] text-sm text-white"
                />
              </div>
            </div>
          </section>

          {/* 5. Warranty & Badges */}
          <section className="rounded-2xl border border-white/10 bg-[#0E1626] p-5 space-y-4">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
              5. Warranty &amp; Badges
            </h3>
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                <strong>Default Coverage:</strong> 3 Months Standard + 3 Months Free Extended (6M
                Total) auto-enabled on all website orders.
              </span>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-slate-300">Merchandising Badge</Label>
              <div className="flex flex-wrap gap-2">
                {BADGE_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setBadgeLabel(opt)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      badgeLabel === opt
                        ? "bg-[#245FFF] text-white"
                        : "border border-white/15 bg-[#060A13] text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#060A13] px-3.5 py-2.5">
              <div>
                <p className="text-xs font-semibold text-white">Featured on Homepage</p>
                <p className="text-[11px] text-slate-400">Highlight in curated featured grid</p>
              </div>
              <Switch checked={isFeatured} onCheckedChange={setIsFeatured} />
            </div>
          </section>

          {/* 6. Live Storefront Preview */}
          <section className="rounded-2xl border border-white/10 bg-[#0E1626] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                6. Live Storefront Preview
              </h3>
              <Badge className="bg-white/10 text-[10px] text-slate-300">Mobile Card</Badge>
            </div>
            <div className="mx-auto max-w-[260px] rounded-2xl border border-slate-200 bg-white p-3 text-[#080D19] shadow-xl">
              <div className="relative aspect-square overflow-hidden rounded-xl bg-[#F7F8FA] p-3">
                {primaryPreviewImg ? (
                  <img
                    src={primaryPreviewImg}
                    alt={name || "Preview"}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                    Upload photo to preview
                  </div>
                )}
                {badgeLabel !== "None" && (
                  <span className="absolute left-2 top-2 rounded-full bg-[#FF6538] px-2.5 py-0.5 text-[10px] font-bold text-white">
                    {badgeLabel}
                  </span>
                )}
              </div>
              <div className="mt-3 space-y-1">
                {wattageW && (
                  <span className="inline-block rounded-full bg-[#245FFF]/10 px-2.5 py-0.5 text-[10px] font-bold text-[#245FFF]">
                    {wattageW}W {currentA ? `· ${currentA}A` : "Fast Charge"}
                  </span>
                )}
                <p className="line-clamp-2 font-display text-sm font-bold leading-snug text-[#080D19]">
                  {name.trim() || "AMBLAZE Product Title"}
                </p>
                <div className="flex items-baseline gap-2 pt-0.5">
                  <strong className="font-display text-base font-bold text-[#080D19]">
                    {formatPrice(previewPrice)}
                  </strong>
                  {previewMrp !== null && (
                    <span className="text-xs text-slate-400 line-through">
                      {formatPrice(previewMrp)}
                    </span>
                  )}
                </div>
                <div className="mt-2 rounded-xl bg-[#080D19] py-2 text-center text-xs font-bold text-white">
                  Add to Cart
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
