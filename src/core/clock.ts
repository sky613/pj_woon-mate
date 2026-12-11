export interface Clock {
  readonly nowMs: number;
}

export class StopwatchClock implements Clock {
  private readonly origin = performance.now();
  get nowMs() {
    return Math.floor(performance.now() - this.origin);
  }
}

export class WorkoutClock implements Clock {
  private baseline = 0;
  private elapsed = 0;
  private rateValue = 1;
  constructor(private readonly clock: Clock) {}

  get nowMs() {
    return this.elapsed + (this.clock.nowMs - this.baseline) * this.rateValue;
  }

  set rate(value: number) {
    const now = this.clock.nowMs;
    this.elapsed += (now - this.baseline) * this.rateValue;
    this.baseline = now;
    this.rateValue = value;
  }
}
