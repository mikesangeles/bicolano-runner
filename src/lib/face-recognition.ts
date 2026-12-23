"use client";

import type { RacePhoto } from "@/types/database";

const FACE_MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model";

type FaceApiModule = typeof import("@vladmandic/face-api");

let faceApiPromise: Promise<FaceApiModule | null> | null = null;

async function loadFaceApi(): Promise<FaceApiModule | null> {
  if (typeof window === "undefined") return null;
  if (!faceApiPromise) {
    faceApiPromise = (async () => {
      try {
        const faceapi = await import("@vladmandic/face-api");
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(FACE_MODEL_URL),
          faceapi.nets.faceLandmark68TinyNet.loadFromUri(FACE_MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(FACE_MODEL_URL)
        ]);
        return faceapi;
      } catch {
        faceApiPromise = null;
        return null;
      }
    })();
  }
  return faceApiPromise;
}

export async function preloadFaceModels(): Promise<boolean> {
  const faceapi = await loadFaceApi();
  return faceapi !== null;
}

async function imageToFaceCanvas(
  fileOrUrl: File | string,
  maxDim = 1280
): Promise<HTMLCanvasElement> {
  let objectUrl: string | null = null;
  const src =
    typeof fileOrUrl === "string"
      ? fileOrUrl
      : (objectUrl = URL.createObjectURL(fileOrUrl));

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = src;
    });

    const longest = Math.max(img.naturalWidth, img.naturalHeight, 1);
    const scale = longest > maxDim ? maxDim / longest : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(img, 0, 0, width, height);
    }
    return canvas;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function extractFaceDescriptors(
  fileOrUrl: File | string,
  maxFaces = 8
): Promise<number[][]> {
  try {
    const faceapi = await loadFaceApi();
    if (!faceapi) return [];

    const canvas = await imageToFaceCanvas(fileOrUrl, 1280);
    const detections = await faceapi
      .detectAllFaces(
        canvas,
        new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.35 })
      )
      .withFaceLandmarks(true)
      .withFaceDescriptors();

    if (!detections.length) return [];

    const sorted = [...detections].sort(
      (a, b) =>
        b.detection.box.width * b.detection.box.height -
        a.detection.box.width * a.detection.box.height
    );

    return sorted.slice(0, maxFaces).map((det) =>
      Array.from(det.descriptor, (val) => Math.round(val * 10000) / 10000)
    );
  } catch {
    return [];
  }
}

export async function extractPrimarySelfieDescriptor(
  file: File
): Promise<number[] | null> {
  const descriptors = await extractFaceDescriptors(file, 1);
  return descriptors[0] ?? null;
}

export function euclideanDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

export interface FaceMatchResult {
  photo: RacePhoto;
  distance: number;
  similarity: number;
}

export function matchPhotosByFace(
  selfieDescriptor: number[],
  photos: RacePhoto[],
  threshold = 0.54
): FaceMatchResult[] {
  const results: FaceMatchResult[] = [];

  for (const photo of photos) {
    const list = photo.face_descriptors;
    if (!Array.isArray(list) || list.length === 0) continue;

    let minDist = Number.POSITIVE_INFINITY;
    for (const desc of list) {
      if (!Array.isArray(desc) || desc.length === 0) continue;
      const dist = euclideanDistance(selfieDescriptor, desc);
      if (dist < minDist) {
        minDist = dist;
      }
    }

    if (minDist <= threshold) {
      const similarity = Math.max(
        50,
        Math.min(99, Math.round((1 - minDist / 0.9) * 100))
      );
      results.push({ photo, distance: minDist, similarity });
    }
  }

  results.sort((a, b) => a.distance - b.distance);
  return results;
}

export interface FaceIdMatchResult {
  id: string;
  distance: number;
  similarity: number;
}

export function matchFaceDescriptorIds(
  selfieDescriptor: number[],
  candidates: Array<{ id: string; face_descriptors?: number[][] | null }>,
  threshold = 0.54
): FaceIdMatchResult[] {
  const results: FaceIdMatchResult[] = [];

  for (const item of candidates) {
    const list = item.face_descriptors;
    if (!Array.isArray(list) || list.length === 0) continue;

    let minDist = Number.POSITIVE_INFINITY;
    for (const desc of list) {
      if (!Array.isArray(desc) || desc.length === 0) continue;
      const dist = euclideanDistance(selfieDescriptor, desc);
      if (dist < minDist) {
        minDist = dist;
      }
    }

    if (minDist <= threshold) {
      const similarity = Math.max(
        50,
        Math.min(99, Math.round((1 - minDist / 0.9) * 100))
      );
      results.push({ id: item.id, distance: minDist, similarity });
    }
  }

  results.sort((a, b) => a.distance - b.distance);
  return results;
}
