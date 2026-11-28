export function setBoundedMap<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  maxEntries: number
): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function pruneExpiredEntries<K, V>(
  map: Map<K, V>,
  isExpired: (val: V) => boolean
): void {
  for (const [key, val] of map) {
    if (isExpired(val)) {
      map.delete(key);
    }
  }
}

export class ByteLruCache<V> {
  private map = new Map<string, { value: V; bytes: number }>();
  private totalBytes = 0;

  constructor(
    private readonly maxBytes: number,
    private readonly maxEntries: number,
    private readonly maxItemBytes: number = maxBytes
  ) {}

  public get(key: string): V | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }

  public set(key: string, value: V, bytes: number): void {
    if (bytes <= 0 || bytes > this.maxItemBytes) return;
    const existing = this.map.get(key);
    if (existing) {
      this.totalBytes -= existing.bytes;
      this.map.delete(key);
    }
    this.map.set(key, { value, bytes });
    this.totalBytes += bytes;
    while (this.map.size > this.maxEntries || this.totalBytes > this.maxBytes) {
      const oldest = this.map.entries().next().value as
        | [string, { value: V; bytes: number }]
        | undefined;
      if (!oldest) break;
      this.totalBytes -= oldest[1].bytes;
      this.map.delete(oldest[0]);
    }
  }

  public clear(): void {
    this.map.clear();
    this.totalBytes = 0;
  }
}
