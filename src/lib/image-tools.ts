"use client";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Generates a JPEG Blob with the optional subtle Bicolano Runner corner mascot watermark.
 * Used both when runners click Free Download and when photographers upload bulk photos.
 */
export async function generateWatermarkedBlob(
  fileOrUrl: File | string,
  photographerName: string,
  options?: {
    withWatermark?: boolean;
    mascotUrl?: string;
    maxWidth?: number;
    quality?: number;
  }
): Promise<Blob> {
  const withWatermark = options?.withWatermark ?? true;
  const mascotUrl = options?.mascotUrl ?? "/images/mascot.jpg";
  const maxWidth = options?.maxWidth ?? 1400;
  const quality = options?.quality ?? 0.9;

  let objectUrl: string | null = null;
  const src =
    typeof fileOrUrl === "string"
      ? fileOrUrl
      : (objectUrl = URL.createObjectURL(fileOrUrl));

  try {
    const img = await loadImage(src);
    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const width = Math.round(img.naturalWidth * scale);
    const height = Math.round(img.naturalHeight * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context is unavailable");
    }

    ctx.drawImage(img, 0, 0, width, height);

    if (withWatermark) {
      try {
        const mascot = await loadImage(mascotUrl);
        const pad = Math.round(width * 0.03);
        const boxH = Math.max(44, Math.round(width * 0.088));
        const fontSize1 = Math.max(13, Math.round(width * 0.023));
        const fontSize2 = Math.max(11, Math.round(width * 0.018));

        ctx.font = `700 ${fontSize1}px system-ui, -apple-system, sans-serif`;
        const w1 = ctx.measureText("Bicolano Runner").width;
        ctx.font = `500 ${fontSize2}px system-ui, -apple-system, sans-serif`;
        const w2 = ctx.measureText(`Shot by ${photographerName}`).width;

        const iconSize = Math.round(boxH * 0.72);
        const boxW = Math.round(iconSize + Math.max(w1, w2) + pad * 1.4);
        const bx = width - boxW - pad;
        const by = height - boxH - pad;

        ctx.fillStyle = "rgba(9, 9, 11, 0.78)";
        if (typeof ctx.roundRect === "function") {
          ctx.beginPath();
          ctx.roundRect(bx, by, boxW, boxH, 10);
          ctx.fill();
        } else {
          ctx.fillRect(bx, by, boxW, boxH);
        }

        const ix = bx + Math.round(pad * 0.4);
        const iy = by + Math.round((boxH - iconSize) / 2);
        ctx.drawImage(mascot, ix, iy, iconSize, iconSize);

        const tx = ix + iconSize + Math.round(pad * 0.35);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `700 ${fontSize1}px system-ui, -apple-system, sans-serif`;
        ctx.fillText("Bicolano Runner", tx, by + Math.round(boxH * 0.44));
        ctx.fillStyle = "#E4E4E7";
        ctx.font = `500 ${fontSize2}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(`Shot by ${photographerName}`, tx, by + Math.round(boxH * 0.76));
      } catch {
        // Fallback text-only watermark if mascot fails to load
        ctx.fillStyle = "rgba(9, 9, 11, 0.78)";
        ctx.fillRect(width - 230, height - 46, 214, 34);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "700 13px system-ui, sans-serif";
        ctx.fillText(`Bicolano Runner · ${photographerName}`, width - 220, height - 24);
      }
    }

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Failed to encode JPEG blob"));
        },
        "image/jpeg",
        quality
      );
    });
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function downloadWatermarkedImage(
  srcUrl: string,
  photographerName: string,
  filename: string,
  withWatermark: boolean
): Promise<void> {
  const blob = await generateWatermarkedBlob(srcUrl, photographerName, {
    withWatermark,
    maxWidth: 1800,
    quality: 0.92
  });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
}

/**
 * Runs ₱0 client-side race bib OCR using Tesseract.js (dynamically imported only in browser).
 */
export async function detectBibNumbersBrowser(file: File): Promise<string[]> {
  try {
    const Tesseract = await import("tesseract.js");
    const result = await Tesseract.recognize(file, "eng");
    const rawText = result?.data?.text ?? "";
    const matches = rawText.match(/\b\d{3,6}\b/g) ?? [];
    const unique = Array.from(new Set(matches));
    return unique.slice(0, 5);
  } catch {
    return [];
  }
}
