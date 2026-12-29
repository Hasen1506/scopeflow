import {encryptionConfigured, openBytes, sealBytes} from './crypto-box';
import {Unavailable} from './errors';

// Copies of kept files are encrypted at rest when the server has a key for it (SCOPEFLOW_ENCRYPTION_KEY).
// Each row says whether it is, so files kept before a key was set stay readable. A key that is set but cannot be
// used stops the upload (REC-20): storing the file open would be the silent opposite of what was asked for.
const aad = (id: string) => 'side_files:' + id;
const wanted = () => !!process.env.SCOPEFLOW_ENCRYPTION_KEY?.trim();
export function encryptFile(bytes: Uint8Array, id: string): {data: Uint8Array; encrypted: boolean} {
  if (wanted() && !encryptionConfigured()) { console.error('ContractLock: SCOPEFLOW_ENCRYPTION_KEY cannot be used; it must be 32 bytes, base64-encoded.'); throw new Unavailable('encryption', 'Files cannot be kept right now; nothing was saved. Try again later.'); }
  return encryptionConfigured() ? {data: sealBytes(bytes, aad(id)), encrypted: true} : {data: bytes, encrypted: false};
}
export function decryptFile(row: {data: Buffer; encrypted: boolean}, id: string): Buffer {
  return row.encrypted ? openBytes(row.data, aad(id)) : row.data;
}
