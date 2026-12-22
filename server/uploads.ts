import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { RateLimiter } from './security.ts';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'contact-images');
const RIVER_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'river-conditions');
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB decoded
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/;

const uploadRateLimiter = new RateLimiter(15 * 60 * 1000, 20, 4000);

export function checkUploadRateLimit(key: string): boolean {
  return uploadRateLimiter.consume(key).allowed;
}

function detectImageTypeFromMagicBytes(
  buf: Buffer,
): { ext: 'jpg' | 'png' | 'webp'; mime: string } | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

function saveImageInDir(
  dir: string,
  prefix: string,
  urlBase: string,
  dataUrl: string,
): { url: string; mime: string; sizeBytes: number } {
  if (typeof dataUrl !== 'string') {
    throw new Error('Image payload must be a base64 data URL.');
  }

  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Only JPG, PNG, or WebP images are supported.');
  }

  const declaredExt = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image file must be under 2 MB.');
  }

  const verifiedType = detectImageTypeFromMagicBytes(buffer);
  if (!verifiedType || verifiedType.ext !== declaredExt) {
    throw new Error('Uploaded file failed image signature verification.');
  }

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const filename = `${prefix}-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 12)}.${verifiedType.ext}`;
  const resolvedPath = path.resolve(dir, filename);

  if (!resolvedPath.startsWith(dir + path.sep)) {
    throw new Error('Invalid destination path.');
  }

  fs.writeFileSync(resolvedPath, buffer, { mode: 0o600 });
  return {
    url: `${urlBase}/${filename}`,
    mime: verifiedType.mime,
    sizeBytes: buffer.length,
  };
}

function resolveImageInDir(
  dir: string,
  filename: string,
): { filePath: string; mime: string } | null {
  if (typeof filename !== 'string' || !SAFE_FILENAME_REGEX.test(filename)) {
    return null;
  }

  const resolvedPath = path.resolve(dir, filename);
  if (!resolvedPath.startsWith(dir + path.sep)) {
    return null;
  }

  if (!fs.existsSync(resolvedPath)) {
    return null;
  }

  const ext = path.extname(filename).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

  return { filePath: resolvedPath, mime };
}

export function saveUploadedSituationImage(
  dataUrl: string,
): { url: string; mime: string; sizeBytes: number } {
  return saveImageInDir(UPLOAD_DIR, 'rep', '/api/contact/images', dataUrl);
}

export function resolveSafeUploadedImage(
  filename: string,
): { filePath: string; mime: string } | null {
  return resolveImageInDir(UPLOAD_DIR, filename);
}

export function saveUploadedRiverConditionImage(
  dataUrl: string,
): { url: string; mime: string; sizeBytes: number } {
  return saveImageInDir(RIVER_UPLOAD_DIR, 'rc', '/api/river-conditions/images', dataUrl);
}

export function resolveSafeRiverConditionImage(
  filename: string,
): { filePath: string; mime: string } | null {
  return resolveImageInDir(RIVER_UPLOAD_DIR, filename);
}
