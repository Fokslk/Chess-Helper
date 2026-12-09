/** Latest-value delivery with explicit flush/cancel. Engine calculations are never throttled. */
export class Latest<T> {
  private timer?: ReturnType<typeof setTimeout>;
  private latest?: T;
  private receiver: (value: T) => void;
  private interval: number;
  constructor(receiver: (value: T) => void, interval = 100) {
    this.receiver = receiver;
    this.interval = interval;
  }
  publish(value: T) {
    this.latest = value;
    if (!this.interval) {
      this.flush();
      return;
    }
    this.timer ||= setTimeout(() => this.flush(), this.interval);
  }
  flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.latest !== undefined) {
      const value = this.latest;
      this.latest = undefined;
      this.receiver(value);
    }
  }
  cancel() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.latest = undefined;
  }
}
