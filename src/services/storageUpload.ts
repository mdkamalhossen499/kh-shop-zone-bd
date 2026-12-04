import { getDownloadURL, getStorage, ref, uploadString } from 'firebase/storage';
import { app } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import { recompressDataUrlToFit } from '../utils/crypto';

let storageAvailabilityPromise: Promise<boolean> | null = null;

/**
 * Single fast session probe to verify if Cloud Storage bucket is provisioned.
 * Caches `false` immediately on HTTP 404/network failure so Storage-less projects
 * fall back to tight client-side compression without repeated failing uploads.
 */
export function checkFirebaseStorageAvailable(): Promise<boolean> {
  if (storageAvailabilityPromise) {
    return storageAvailabilityPromise;
  }

  storageAvailabilityPromise = (async () => {
    const bucket = (firebaseConfig as { storageBucket?: string }).storageBucket;
    if (!bucket || typeof fetch !== 'function') {
      return false;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1500);
    try {
      const probeUrl = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(
        bucket
      )}/o?maxResults=1`;
      const res = await fetch(probeUrl, {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
      });
      // HTTP 200 or 401/403 means bucket exists; HTTP 404 means Storage is not provisioned
      return res.status !== 404;
    } catch {
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  })();

  return storageAvailabilityPromise;
}

export interface UploadImageAssetOptions {
  maxDataUrlLength?: number;
  maxDimension?: number;
  storageMaxDimension?: number;
  storageMaxLength?: number;
  fallbackOmitOnFailure?: boolean;
}

export async function uploadImageAssetIfAvailable(
  rawSource: string,
  folder: 'products' | 'store' | 'orders',
  options: UploadImageAssetOptions = {}
): Promise<string> {
  const trimmed = (rawSource || '').trim();
  if (!trimmed) return '';

  // Already a hosted HTTPS/HTTP URL or relative static asset (e.g. /payment-logos/*.png) or lightweight SVG
  if (
    !trimmed.startsWith('data:image/') ||
    trimmed.startsWith('data:image/svg+xml')
  ) {
    return trimmed;
  }

  const {
    maxDataUrlLength = 85000,
    maxDimension = 640,
    storageMaxDimension = 1000,
    storageMaxLength = 350000,
    fallbackOmitOnFailure = false,
  } = options;

  try {
    const storageAvailable = await checkFirebaseStorageAvailable();
    if (storageAvailable) {
      const storagePrepared = await recompressDataUrlToFit(
        trimmed,
        storageMaxLength,
        storageMaxDimension
      );
      const storage = getStorage(app);
      const ext = storagePrepared.startsWith('data:image/webp')
        ? 'webp'
        : storagePrepared.startsWith('data:image/png')
        ? 'png'
        : 'jpg';
      const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const storageRef = ref(storage, `${folder}/${uniqueName}`);
      await uploadString(storageRef, storagePrepared, 'data_url');
      return await getDownloadURL(storageRef);
    }
  } catch (storageErr) {
    console.warn('Firebase Storage upload unavailable, falling back to compressed Firestore image:', storageErr);
  }

  // Fallback: compress strictly to fit safely inside Firestore's 1 MiB document budget
  try {
    return await recompressDataUrlToFit(trimmed, maxDataUrlLength, maxDimension);
  } catch (err) {
    if (fallbackOmitOnFailure) {
      return '';
    }
    throw err;
  }
}
