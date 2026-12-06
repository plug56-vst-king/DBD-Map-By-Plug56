export class ScanSession {
  private generation = 0;
  private busy = false;
  private pending: { key: string; count: number } | null = null;

  begin(): number | null {
    if (this.busy) return null;
    this.busy = true;
    return this.generation;
  }

  finish() { this.busy = false; }
  isCurrent(ticket: number) { return ticket === this.generation; }
  invalidate() { this.generation++; this.pending = null; return this.generation; }

  consider(ticket: number, match: { key: string; score: number } | null, automatic: boolean): boolean {
    if (!this.isCurrent(ticket)) return false;
    if (!match) return false; // keep a pending confirmation: one unreadable crop should not restart the wait
    if (!automatic || match.score >= 1) { this.pending = null; return true; }
    this.pending = this.pending?.key === match.key
      ? { key: match.key, count: this.pending.count + 1 }
      : { key: match.key, count: 1 };
    if (this.pending.count < 2) return false;
    this.pending = null;
    return true;
  }
}
