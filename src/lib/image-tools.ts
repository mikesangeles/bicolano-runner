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
 * Generates a JPEG Blob with optional Bicolano Runner mascot, event name/logo watermark, and photographer credit.
 */
export async function generateWatermarkedBlob(
  fileOrUrl: File | string,
  photographerName: string,
  options?: {
    withWatermark?: boolean;
    withDiagonalWatermark?: boolean;
    diagonalText?: string | null;
    mascotUrl?: string;
    eventName?: string;
    eventLogoUrl?: string | null;
    maxWidth?: number;
    quality?: number;
  }
): Promise<Blob> {
  const withWatermark = options?.withWatermark ?? true;
  const withDiagonalWatermark = options?.withDiagonalWatermark ?? true;
  const diagText =
    (options?.diagonalText ?? "BICOLANO RUNNER").trim().toUpperCase() ||
    "BICOLANO RUNNER";
  const mascotUrl = options?.mascotUrl ?? "/images/mascot.jpg";
  const rawEvent = (options?.eventName ?? "").trim();
  const eventLabel = rawEvent.length > 34 ? `${rawEvent.slice(0, 33)}…` : rawEvent;
  const eventLogoUrl = options?.eventLogoUrl ?? null;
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
      if (withDiagonalWatermark) {
        ctx.save();
        const rad = (-35 * Math.PI) / 180;
        ctx.translate(width / 2, height / 2);
        ctx.rotate(rad);

        const maxLByWidth = (width * 0.92) / Math.cos(Math.abs(rad));
        const maxLByHeight = (height * 0.72) / Math.sin(Math.abs(rad));
        const targetLen = Math.min(maxLByWidth, maxLByHeight);

        ctx.font = '800 100px system-ui, -apple-system, "Segoe UI", sans-serif';
        const measured = Math.max(1, ctx.measureText(diagText).width);
        const diagFontSize = Math.max(18, Math.round((targetLen / measured) * 100));

        ctx.font = `800 ${diagFontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
        ctx.shadowBlur = Math.max(4, Math.round(width * 0.008));
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = Math.max(1, Math.round(width * 0.002));
        ctx.fillStyle = "rgba(255, 255, 255, 0.38)";
        ctx.fillText(diagText, 0, 0);
        ctx.restore();
      }

      const pad = Math.round(width * 0.03);
      const boxH = eventLabel
        ? Math.max(58, Math.round(width * 0.112))
        : Math.max(44, Math.round(width * 0.088));

      try {
        const mascot = await loadImage(mascotUrl);
        const fontSize1 = Math.max(12, Math.round(width * 0.022));
        const fontSizeEv = Math.max(11, Math.round(width * 0.019));
        const fontSize2 = Math.max(10, Math.round(width * 0.017));

        ctx.font = `700 ${fontSize1}px system-ui, -apple-system, sans-serif`;
        const w1 = ctx.measureText("Bicolano Runner").width;
        ctx.font = `700 ${fontSizeEv}px system-ui, -apple-system, sans-serif`;
        const wEv = eventLabel ? ctx.measureText(eventLabel).width : 0;
        ctx.font = `500 ${fontSize2}px system-ui, -apple-system, sans-serif`;
        const w2 = ctx.measureText(`Shot by ${photographerName}`).width;

        const iconSize = Math.round(boxH * 0.68);
        const boxW = Math.round(iconSize + Math.max(w1, wEv, w2) + pad * 1.4);
        const bx = width - boxW - pad;
        const by = height - boxH - pad;

        ctx.fillStyle = "rgba(9, 9, 11, 0.80)";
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
        if (eventLabel) {
          ctx.fillStyle = "#FFFFFF";
          ctx.font = `700 ${fontSize1}px system-ui, -apple-system, sans-serif`;
          ctx.fillText("Bicolano Runner", tx, by + Math.round(boxH * 0.33));

          ctx.fillStyle = "#FBBF24";
          ctx.font = `700 ${fontSizeEv}px system-ui, -apple-system, sans-serif`;
          ctx.fillText(eventLabel, tx, by + Math.round(boxH * 0.6));

          ctx.fillStyle = "#E4E4E7";
          ctx.font = `500 ${fontSize2}px system-ui, -apple-system, sans-serif`;
          ctx.fillText(`Shot by ${photographerName}`, tx, by + Math.round(boxH * 0.85));
        } else {
          ctx.fillStyle = "#FFFFFF";
          ctx.font = `700 ${fontSize1}px system-ui, -apple-system, sans-serif`;
          ctx.fillText("Bicolano Runner", tx, by + Math.round(boxH * 0.44));

          ctx.fillStyle = "#E4E4E7";
          ctx.font = `500 ${fontSize2}px system-ui, -apple-system, sans-serif`;
          ctx.fillText(`Shot by ${photographerName}`, tx, by + Math.round(boxH * 0.76));
        }
      } catch {
        ctx.fillStyle = "rgba(9, 9, 11, 0.80)";
        ctx.fillRect(width - 246, height - 52, 230, 38);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "700 12px system-ui, sans-serif";
        ctx.fillText(
          eventLabel ? `${eventLabel.slice(0, 26)}` : `Bicolano Runner · ${photographerName}`,
          width - 236,
          height - 29
        );
      }

      if (eventLogoUrl) {
        try {
          const eventLogo = await loadImage(eventLogoUrl);
          const logoPad = Math.round(boxH * 0.14);
          const maxLogoH = Math.round(boxH * 0.72);
          const ratio =
            eventLogo.naturalHeight > 0
              ? eventLogo.naturalWidth / eventLogo.naturalHeight
              : 1;
          let logoW = Math.min(
            Math.round(width * 0.28),
            Math.max(maxLogoH, Math.round(maxLogoH * ratio))
          );
          let logoH = Math.round(logoW / Math.max(0.2, ratio));
          if (logoH > maxLogoH) {
            logoH = maxLogoH;
            logoW = Math.round(logoH * ratio);
          }

          const pillW = logoW + logoPad * 2;
          const pillH = logoH + logoPad * 2;
          const lx = pad;
          const ly = height - pillH - pad;

          ctx.fillStyle = "rgba(9, 9, 11, 0.72)";
          if (typeof ctx.roundRect === "function") {
            ctx.beginPath();
            ctx.roundRect(lx, ly, pillW, pillH, 10);
            ctx.fill();
          } else {
            ctx.fillRect(lx, ly, pillW, pillH);
          }
          ctx.drawImage(eventLogo, lx + logoPad, ly + logoPad, logoW, logoH);
        } catch {
          // Skip event logo badge if external image cannot be drawn
        }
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

export async function generateCleanHiResBlob(
  file: File,
  maxWidth = 2400,
  quality = 0.85
): Promise<Blob> {
  if (file.type === "image/jpeg" && file.size <= 2 * 1024 * 1024) {
    return file;
  }
  return generateWatermarkedBlob(file, "", {
    withWatermark: false,
    maxWidth,
    quality
  });
}

export async function downloadWatermarkedImage(
  srcUrl: string,
  photographerName: string,
  filename: string,
  withWatermark: boolean,
  options?: {
    withDiagonalWatermark?: boolean;
    diagonalText?: string | null;
    eventName?: string;
    eventLogoUrl?: string | null;
    alreadyBaked?: boolean;
  }
): Promise<void> {
  let blob: Blob;
  if (options?.alreadyBaked) {
    try {
      let res = await fetch(srcUrl);
      if (!res.ok) throw new Error("Fetch failed");
      blob = await res.blob();
    } catch {
      try {
        const freshRes = await fetch(srcUrl, { cache: "no-cache" });
        if (!freshRes.ok) throw new Error("Fresh fetch failed");
        blob = await freshRes.blob();
      } catch {
        blob = await generateWatermarkedBlob(srcUrl, photographerName, {
          withWatermark: false,
          maxWidth: 1800,
          quality: 0.92
        });
      }
    }
  } else {
    blob = await generateWatermarkedBlob(srcUrl, photographerName, {
      withWatermark,
      withDiagonalWatermark: options?.withDiagonalWatermark,
      diagonalText: options?.diagonalText,
      eventName: options?.eventName,
      eventLogoUrl: options?.eventLogoUrl,
      maxWidth: 1800,
      quality: 0.92
    });
  }

  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
}

export async function triggerDirectDownload(
  url: string,
  filename: string
): Promise<void> {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

type TesseractWorker = Awaited<
  ReturnType<(typeof import("tesseract.js"))["createWorker"]>
>;

let cachedOcrWorker: TesseractWorker | null = null;
let geminiAvailable: boolean | null = null;

async function getOcrWorker(): Promise<TesseractWorker> {
  if (cachedOcrWorker) return cachedOcrWorker;
  const Tesseract = await import("tesseract.js");
  const worker = await Tesseract.createWorker("eng");
  await worker.setParameters({
    tessedit_char_whitelist: "0123456789-",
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
  const matches = rawText.match(/\b(?:\d{1,5}-\d{1,5}|\d{3,6})\b/g) ?? [];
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

    const pass1Canvas = renderPreprocessedTorso(img, "contrast");
    const res1 = await worker.recognize(pass1Canvas);
    const bibs1 = extractBibCandidates(res1?.data?.text ?? "");
    if (bibs1.length > 0) {
      return bibs1;
    }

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

async function encodeImageForAiOcr(fileOrUrl: File | string): Promise<string | null> {
  let objectUrl: string | null = null;
  try {
    const src =
      typeof fileOrUrl === "string"
        ? fileOrUrl
        : (objectUrl = URL.createObjectURL(fileOrUrl));

    const img = await loadImage(src);
    const maxWidth = 1024;
    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    return dataUrl.split(",")[1] ?? null;
  } catch {
    return null;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function detectBibNumbersSmart(
  fileOrUrl: File | string,
  authToken?: string | null
): Promise<{ bibs: string[]; engine: "gemini" | "browser" }> {
  if (geminiAvailable !== false && authToken) {
    try {
      const imageBase64 = await encodeImageForAiOcr(fileOrUrl);
      if (imageBase64) {
        const res = await fetch("/api/ai/detect-bibs", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({ imageBase64, mimeType: "image/jpeg" })
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          configured?: boolean;
          bibs?: string[];
        };
        if (res.ok && data.configured === false) {
          geminiAvailable = false;
        } else if (res.ok && data.ok) {
          geminiAvailable = true;
          return {
            bibs: Array.isArray(data.bibs) ? data.bibs : [],
            engine: "gemini"
          };
        }
      }
    } catch {
      // Fall through cleanly to ₱0 browser OCR
    }
  }

  const bibs = await detectBibNumbersBrowser(fileOrUrl);
  return { bibs, engine: "browser" };
}
