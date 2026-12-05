import type { Json } from "@/integrations/supabase/types";

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function readJsonField(obj: Json | null | undefined, key: string): string {
  if (typeof obj !== "object" || obj === null || Array.isArray(obj)) return "";
  const val = (obj as Record<string, Json>)[key];
  return typeof val === "string" ? val : typeof val === "number" ? String(val) : "";
}

export function readJsonObject(obj: Json | null | undefined): Record<string, Json> {
  if (typeof obj !== "object" || obj === null || Array.isArray(obj)) return {};
  return { ...(obj as Record<string, Json>) };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const blob = new Blob([`\uFEFF${csvLines.join("\n")}`], {
    type: "text/csv;charset=utf-8;",
  });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => window.URL.revokeObjectURL(url), 4000);
}
