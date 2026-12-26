// A photo from a phone, made ready to keep (browser only). The copy sent to the server is drawn again at up to
// 1600 px, which also leaves out what the phone wrote inside the file (where it was taken, which phone).
// The fingerprint of the original is taken first, on the device, so the original still matches the record.
import {SIDE_FILE_BYTES, SIDE_MIMES} from './side-record';

export type Ready = {name: string; blob: Blob; sha256: string};
const LONGEST = 1600;
const hex = async (b: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');

async function draw(file: Blob): Promise<Blob | null> {
  const picture = await createImageBitmap(file, {imageOrientation: 'from-image'}).catch(() => null);
  if (!picture) return null;
  const k = Math.min(1, LONGEST / Math.max(picture.width, picture.height)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * k)); canvas.height = Math.max(1, Math.round(picture.height * k));
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height); // a see-through PNG stays readable as a JPEG
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height); picture.close();
  return new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.82));
}

/** `why` is a key for the reader's own words: the file is not a picture or PDF, or it is too big to keep. */
export async function readyToKeep(file: File): Promise<Ready | {why: 'type' | 'size'}> {
  const sha256 = await hex(await file.arrayBuffer());
  if (file.type === 'application/pdf') return file.size > SIDE_FILE_BYTES ? {why: 'size'} : {name: file.name.slice(-160), blob: file, sha256};
  const drawn = await draw(file);
  if (drawn && drawn.size <= SIDE_FILE_BYTES) return {name: file.name.replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 150) + '.jpg', blob: drawn, sha256};
  if (!(SIDE_MIMES as readonly string[]).includes(file.type)) return {why: 'type'};
  return file.size > SIDE_FILE_BYTES ? {why: 'size'} : {name: file.name.slice(-160), blob: file, sha256};
}
