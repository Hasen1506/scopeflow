// Heavy work that holds a lot of memory runs one after another per key on this server, so a burst of
// requests costs the memory of one. A failed run does not stop the next.
const tails = new Map<string, Promise<unknown>>();
export function oneAtATime<T>(key: string, run: () => Promise<T>): Promise<T> {
  const turn = (tails.get(key) ?? Promise.resolve()).then(run);
  const tail = turn.catch(() => {}).then(() => { if (tails.get(key) === tail) tails.delete(key); });
  tails.set(key, tail);
  return turn;
}
