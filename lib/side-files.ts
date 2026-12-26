import {encryptionConfigured, openBytes, sealBytes} from './crypto-box';

// Copies of kept files are encrypted at rest when the server has a key for it (SCOPEFLOW_ENCRYPTION_KEY).
// Each row says whether it is, so files kept before a key was set stay readable.
const aad = (id: string) => 'side_files:' + id;
export function encryptFile(bytes: Uint8Array, id: string): {data: Uint8Array; encrypted: boolean} {
  return encryptionConfigured() ? {data: sealBytes(bytes, aad(id)), encrypted: true} : {data: bytes, encrypted: false};
}
export function decryptFile(row: {data: Buffer; encrypted: boolean}, id: string): Buffer {
  return row.encrypted ? openBytes(row.data, aad(id)) : row.data;
}
