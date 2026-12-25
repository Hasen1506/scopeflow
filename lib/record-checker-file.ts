import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
/** The downloadable checker, so a dispute pack carries it too. Null when the file is not deployed here. */
export async function checkerSource(): Promise<string | null> {
  try { return await readFile(join(process.cwd(), 'public', 'contractlock-verify.mjs'), 'utf8'); } catch { return null; }
}
