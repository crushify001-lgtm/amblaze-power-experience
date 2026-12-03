import type { WarrantyRecord } from "./warranty.functions";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Opens an official, vector-styled AMBLAZE Extended Warranty Certificate
 * formatted for instant PDF download (Save as PDF) with zero paid dependencies.
 */
export function downloadWarrantyCertificatePdf(warranty: WarrantyRecord): void {
  if (typeof window === "undefined") return;

  const verifyUrl = `${window.location.origin}/warranty?code=${encodeURIComponent(warranty.warranty_number)}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&margin=6&color=080D19&bgcolor=FFFFFF&data=${encodeURIComponent(verifyUrl)}`;

  const statusLabel =
    warranty.status === "claimed"
      ? "REPLACEMENT CLAIMED"
      : warranty.status === "void"
        ? "VOID / CANCELLED"
        : "VERIFIED ACTIVE & EXTENDED";

  const statusColor =
    warranty.status === "claimed"
      ? "#245FFF"
      : warranty.status === "void"
        ? "#DC2626"
        : "#059669";

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>AMBLAZE Warranty Certificate — ${escapeHtml(warranty.warranty_number)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      background: #F4F6FA;
      color: #080D19;
      padding: 24px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .cert {
      max-width: 780px;
      margin: 0 auto;
      background: #FFFFFF;
      border-radius: 20px;
      overflow: hidden;
      border: 1px solid #D9E2F2;
      box-shadow: 0 18px 40px rgba(8, 13, 25, 0.08);
    }
    .header {
      background: linear-gradient(135deg, #080D19 0%, #101A2D 65%, #162B54 100%);
      color: #F7F8FA;
      padding: 32px 36px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 20px;
    }
    .brand {
      font-size: 26px;
      font-weight: 800;
      letter-spacing: 0.14em;
      margin: 0;
    }
    .subtitle {
      font-size: 11px;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      color: #8EB2FF;
      margin: 6px 0 0;
      font-weight: 700;
    }
    .seal {
      width: 96px;
      height: 96px;
      border-radius: 999px;
      border: 2px dashed #4789FF;
      background: rgba(36, 95, 255, 0.16);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 8px;
      flex-shrink: 0;
    }
    .seal span {
      font-size: 8.5px;
      font-weight: 800;
      letter-spacing: 0.12em;
      color: #D7E5FF;
      line-height: 1.3;
    }
    .body { padding: 32px 36px; }
    .id-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      background: #F5F8FF;
      border: 1px solid #D5E2FF;
      border-radius: 14px;
      padding: 18px 22px;
      margin-bottom: 24px;
    }
    .id-label {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      color: #4A5A78;
    }
    .id-value {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 22px;
      font-weight: 800;
      color: #080D19;
      margin-top: 4px;
    }
    .status-pill {
      padding: 7px 14px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.08em;
      color: #FFFFFF;
      background: ${statusColor};
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      margin-bottom: 26px;
    }
    .field {
      border: 1px solid #E6ECF5;
      border-radius: 12px;
      padding: 14px 16px;
    }
    .field-label {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #64748B;
      font-weight: 700;
    }
    .field-val {
      font-size: 14px;
      font-weight: 700;
      color: #080D19;
      margin-top: 4px;
    }
    .timeline-box {
      border: 1px solid #E2E8F0;
      border-radius: 14px;
      padding: 18px 20px;
      margin-bottom: 24px;
    }
    .timeline-title {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #080D19;
      margin: 0 0 12px;
    }
    .bar {
      display: flex;
      height: 14px;
      border-radius: 999px;
      overflow: hidden;
      background: #E2E8F0;
    }
    .bar-base { width: 50%; background: #080D19; }
    .bar-ext { width: 50%; background: #245FFF; }
    .bar-labels {
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #475569;
      margin-top: 8px;
      font-weight: 600;
    }
    .footer-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 20px;
      border-top: 1px solid #E2E8F0;
      padding-top: 22px;
    }
    .terms {
      font-size: 11.5px;
      line-height: 1.6;
      color: #475569;
    }
    .terms strong { color: #080D19; }
    .qr-box {
      text-align: center;
      flex-shrink: 0;
    }
    .qr-box img {
      width: 108px;
      height: 108px;
      border: 1px solid #E2E8F0;
      border-radius: 10px;
      padding: 4px;
      background: #FFFFFF;
    }
    .qr-box p {
      margin: 6px 0 0;
      font-size: 9.5px;
      font-weight: 700;
      color: #475569;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .print-bar {
      max-width: 780px;
      margin: 18px auto 0;
      text-align: right;
    }
    .print-btn {
      background: #080D19;
      color: #FFFFFF;
      border: none;
      border-radius: 999px;
      padding: 11px 22px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .cert { box-shadow: none; border-radius: 0; }
      .print-bar { display: none; }
    }
  </style>
</head>
<body>
  <div class="cert">
    <div class="header">
      <div>
        <p class="brand">AMBLAZE®</p>
        <p class="subtitle">Official Extended Hardware Warranty Certificate</p>
      </div>
      <div class="seal">
        <span>VERIFIED<br/>AUTHENTIC<br/>&amp; EXTENDED</span>
      </div>
    </div>
    <div class="body">
      <div class="id-banner">
        <div>
          <div class="id-label">Unique Warranty Number</div>
          <div class="id-value">${escapeHtml(warranty.warranty_number)}</div>
        </div>
        <span class="status-pill">${statusLabel}</span>
      </div>

      <div class="grid">
        <div class="field">
          <div class="field-label">Registered Owner</div>
          <div class="field-val">${escapeHtml(warranty.customer_name)}</div>
        </div>
        <div class="field">
          <div class="field-label">Registered Email</div>
          <div class="field-val">${escapeHtml(warranty.customer_email)}</div>
        </div>
        <div class="field">
          <div class="field-label">Covered Product</div>
          <div class="field-val">${escapeHtml(warranty.product_name)}</div>
        </div>
        <div class="field">
          <div class="field-label">Order Reference</div>
          <div class="field-val">${escapeHtml(warranty.order_number)}</div>
        </div>
        <div class="field">
          <div class="field-label">Delivery Date</div>
          <div class="field-val">${escapeHtml(formatDate(warranty.delivered_at))}</div>
        </div>
        <div class="field">
          <div class="field-label">Valid Until (6 Months Total)</div>
          <div class="field-val" style="color:#059669">${escapeHtml(formatDate(warranty.expires_at))}</div>
        </div>
      </div>

      <div class="timeline-box">
        <p class="timeline-title">Coverage Timeline — 3 Months Standard + 3 Months Free Website Exclusive Extension</p>
        <div class="bar">
          <div class="bar-base"></div>
          <div class="bar-ext"></div>
        </div>
        <div class="bar-labels">
          <span>Months 1–3: Base Standard Warranty</span>
          <span style="color:#245FFF">Months 4–6: +3M Free Extended Warranty</span>
        </div>
      </div>

      <div class="footer-row">
        <div class="terms">
          <strong>Replacement Guarantee Terms:</strong> Covers manufacturing defects, charging port failure,
          internal short circuits, and thermal safety faults under normal everyday use. Physical breakage,
          liquid immersion, or unauthorized tampering are excluded. For support, email
          <strong>support@amblaze.store</strong> with your Warranty Number.
        </div>
        <div class="qr-box">
          <img src="${qrUrl}" alt="Scan to verify warranty" />
          <p>Scan to Verify</p>
        </div>
      </div>
    </div>
  </div>
  <div class="print-bar">
    <button class="print-btn" onclick="window.print()">Save / Download PDF Certificate</button>
  </div>
</body>
</html>`;

  const win = window.open("", "_blank", "noopener,noreferrer");
  if (!win) {
    // Fallback download as HTML certificate if popup blocked
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${warranty.warranty_number}-certificate.html`;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  window.setTimeout(() => {
    try {
      win.print();
    } catch {
      // User can click Save / Download PDF Certificate button directly
    }
  }, 450);
}
