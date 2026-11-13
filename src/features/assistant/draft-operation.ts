export class DraftOperations {
  private active = new Set<number>();
  claim(id: number): boolean { if (this.active.has(id)) return false; this.active.add(id); return true; }
  release(id: number) { this.active.delete(id); }
  has(id: number) { return this.active.has(id); }
}
