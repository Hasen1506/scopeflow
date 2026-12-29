/**
 * Hands a file to the browser's downloads (browser only). UX-13: the address is kept for a while, because Safari and
 * some Android browsers read it only after the click has returned; taking it back at once left an empty or failed file.
 */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
