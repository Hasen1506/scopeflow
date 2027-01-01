// A photo from a phone, made ready to keep (browser only). The copy sent to the server is drawn again at up to
// 1600 px, which also leaves out what the phone wrote inside the file (where it was taken, which phone).
// The fingerprint of the original is taken first, on the device, so the original still matches the record.
import {SIDE_FILE_BYTES} from './side-record';

export type Ready = {name: string; blob: Blob; sha256: string};
const LONGEST = 1600, ORIGINAL_BYTES = 60_000_000;
const hex = async (b: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');

/** For a browser whose createImageBitmap refuses a picture that an <img> can still show. */
async function shown(file: Blob) {
  const url = URL.createObjectURL(file), img = new Image();
  try { img.src = url; await img.decode(); return {from: img, width: img.naturalWidth, height: img.naturalHeight, close() {}}; } catch { return null; } finally { URL.revokeObjectURL(url); }
}
async function draw(file: Blob, quality = 0.82): Promise<Blob | null> {
  const picture = await createImageBitmap(file, {imageOrientation: 'from-image'}).then(b => ({from: b, width: b.width, height: b.height, close() { b.close(); }}), () => shown(file));
  if (!picture?.width || !picture.height) return null;
  const k = Math.min(1, LONGEST / Math.max(picture.width, picture.height)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * k)); canvas.height = Math.max(1, Math.round(picture.height * k));
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height); // a see-through PNG stays readable as a JPEG
  pen.drawImage(picture.from, 0, 0, canvas.width, canvas.height); picture.close();
  return new Promise(done => canvas.toBlob(done, 'image/jpeg', quality));
}

/**
 * `why` is a key for the reader's own words: the file is not a picture or PDF, or it is too big to keep.
 * UX-06: a picture is only ever sent as the drawn copy. One that cannot be drawn is refused, never sent as it
 * is, because the original says where it was taken. What cannot be kept is refused before it is read.
 */
export async function readyToKeep(file: File): Promise<Ready | {why: 'type' | 'size'}> {
  const pdf = file.type === 'application/pdf';
  if (file.type === 'image/svg+xml' || (!pdf && file.type && !file.type.startsWith('image/'))) return {why: 'type'};
  if (file.size > (pdf ? SIDE_FILE_BYTES : ORIGINAL_BYTES)) return {why: 'size'};
  if (pdf) return {name: file.name.slice(-160), blob: file, sha256: await hex(await file.arrayBuffer())};
  let drawn = await draw(file);
  const tooBig = !!(drawn && drawn.size > SIDE_FILE_BYTES);
  if (tooBig) drawn = await draw(file, 0.5);
  if (!drawn) return {why: tooBig ? 'size' : 'type'};
  if (drawn.size > SIDE_FILE_BYTES) return {why: 'size'};
  return {name: file.name.replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 150) + '.jpg', blob: drawn, sha256: await hex(await file.arrayBuffer())};
}
