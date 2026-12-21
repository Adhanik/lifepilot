// Store session chunks only in the platform keychain. The manifest is committed last,
// so a failed write leaves the previous session readable. No plaintext fallback.
export interface SecretStore { getItemAsync(key: string): Promise<string | null>; setItemAsync(key: string, value: string): Promise<void>; deleteItemAsync(key: string): Promise<void> }
type Manifest = { generation: string; count: number };
function manifest(raw: string | null): Manifest | null {
  if (!raw) return null;
  const value = JSON.parse(raw);
  if (!/^[a-z0-9-]+$/.test(value.generation) || !Number.isInteger(value.count) || value.count < 1 || value.count > 128) throw Error('Invalid secure session');
  return value;
}
export function sessionStorage(store: SecretStore) {
  let tail: Promise<unknown> = Promise.resolve();
  function serialized<T>(work: () => Promise<T>): Promise<T> { const next = tail.then(work, work); tail = next.catch(() => {}); return next; }
  const chunk = (key: string, entry: Manifest, i: number) => `${key}.${entry.generation}.${i}`;
  const clean = async (key: string, entry: Manifest | null) => { if (entry) await Promise.all(Array.from({ length: entry.count }, (_, i) => store.deleteItemAsync(chunk(key, entry, i)).catch(() => {}))); };
  return {
    getItem: (key: string) => serialized(async () => {
      const entry = manifest(await store.getItemAsync(key)); if (!entry) return null;
      const values = await Promise.all(Array.from({ length: entry.count }, (_, i) => store.getItemAsync(chunk(key, entry, i))));
      if (values.some(v => v === null)) throw Error('Secure session could not be loaded');
      return values.join('');
    }),
    setItem: (key: string, value: string) => serialized(async () => {
      const characters = Array.from(value);
      const chunks: string[] = [];
      for (let i = 0; i < characters.length; i += 350) chunks.push(characters.slice(i, i + 350).join(''));
      const count = chunks.length; if (count < 1 || count > 128) throw Error('Session too large for secure storage');
      const previous = manifest(await store.getItemAsync(key));
      const entry = { generation: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2), count };
      try {
        for (let i = 0; i < count; i++) await store.setItemAsync(chunk(key, entry, i), chunks[i]);
        await store.setItemAsync(key, JSON.stringify(entry));
      } catch (error) { await clean(key, entry); throw error; }
      await clean(key, previous);
    }),
    removeItem: (key: string) => serialized(async () => {
      const previous = manifest(await store.getItemAsync(key)); await store.deleteItemAsync(key); await clean(key, previous);
    }),
  };
}
