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

type TesseractWorker = Awaited<
  ReturnType<(typeof import("tesseract.js"))["createWorker"]>
>;

let cachedOcrWorker: TesseractWorker | null = null;

async function getOcrWorker(): Promise<TesseractWorker> {
  if (cachedOcrWorker) return cachedOcrWorker;
  const Tesseract = await import("tesseract.js");
  const worker = await Tesseract.createWorker("eng");
  await worker.setParameters({
    tessedit_char_whitelist: "0123456789",
    tessedit_pageseg_mode: Tesseract.PSM.SPARSE_TEXT
  });
  cachedOcrWorker = worker;
  return worker;
}

function renderPreprocessedTorso(
  img: HTMLImageElement,
  mode: "contrast" | "otsu"
): HTMLCanvasElement {
  const sx = Math.round(img.naturalWidth * 0.12);
  const sy = Math.round(img.naturalHeight * 0.2);
  const sw = Math.max(1, Math.round(img.naturalWidth * 0.76));
  const sh = Math.max(1, Math.round(img.naturalHeight * 0.58));

  const targetW = 900;
  const targetH = Math.max(1, Math.round((sh / sw) * targetW));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

  const imageData = ctx.getImageData(0, 0, targetW, targetH);
  const data = imageData.data;
  const pixelCount = targetW * targetH;
  const gray = new Uint8Array(pixelCount);
  const hist = new Uint32Array(256);

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const lum = Math.round(
      0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]
    );
    gray[i] = lum;
    hist[lum] += 1;
  }

  if (mode === "contrast") {
    let low = 0;
    let high = 255;
    let cum = 0;
    const lowTarget = Math.floor(pixelCount * 0.02);
    const highTarget = Math.floor(pixelCount * 0.98);
    for (let v = 0; v < 256; v++) {
      cum += hist[v];
      if (cum >= lowTarget) {
        low = v;
        break;
      }
    }
    cum = 0;
    for (let v = 0; v < 256; v++) {
      cum += hist[v];
      if (cum >= highTarget) {
        high = v;
        break;
      }
    }
    const span = Math.max(1, high - low);
    for (let i = 0; i < pixelCount; i++) {
      const stretched = Math.max(
        0,
        Math.min(255, Math.round(((gray[i] - low) / span) * 255))
      );
      const idx = i * 4;
      data[idx] = stretched;
      data[idx + 1] = stretched;
      data[idx + 2] = stretched;
    }
  } else {
    // Otsu global thresholding
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0;
    let wB = 0;
    let maxVar = -1;
    let threshold = 128;

    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = pixelCount - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const varBetween = wB * wF * (mB - mF) * (mB - mF);
      if (varBetween > maxVar) {
        maxVar = varBetween;
        threshold = t;
      }
    }

    for (let i = 0; i < pixelCount; i++) {
      const bin = gray[i] >= threshold ? 255 : 0;
      const idx = i * 4;
      data[idx] = bin;
      data[idx + 1] = bin;
      data[idx + 2] = bin;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function extractBibCandidates(rawText: string): string[] {
  const matches = rawText.match(/\b\d{3,6}\b/g) ?? [];
  const unique = Array.from(new Set(matches));
  const yearNoise = new Set(["2024", "2025", "2026", "2027"]);
  const filtered = unique.filter((b) => !yearNoise.has(b));
  return filtered.slice(0, 5);
}

/**
 * Runs ₱0 client-side race bib OCR using Tesseract.js with torso cropping & dual-pass preprocessing.
 */
export async function detectBibNumbersBrowser(
  fileOrUrl: File | string
): Promise<string[]> {
  let objectUrl: string | null = null;
  try {
    const src =
      typeof fileOrUrl === "string"
        ? fileOrUrl
        : (objectUrl = URL.createObjectURL(fileOrUrl));

    const img = await loadImage(src);
    const worker = await getOcrWorker();

    // Pass 1: Grayscale contrast stretch on torso crop
    const pass1Canvas = renderPreprocessedTorso(img, "contrast");
    const res1 = await worker.recognize(pass1Canvas);
    const bibs1 = extractBibCandidates(res1?.data?.text ?? "");
    if (bibs1.length > 0) {
      return bibs1;
    }

    // Pass 2: Otsu binarized torso crop for night / colorful bibs
    const pass2Canvas = renderPreprocessedTorso(img, "otsu");
    const res2 = await worker.recognize(pass2Canvas);
    return extractBibCandidates(res2?.data?.text ?? "");
  } catch {
    return [];
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
