export class Emitter<T> {
  private listeners = new Set<(value: T) => void>();
  private closed = false;

  listen(listener: (value: T) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  add(value: T) {
    if (this.closed) return;
    [...this.listeners].forEach((listener) => listener(value));
  }

  close() {
    this.closed = true;
    this.listeners.clear();
  }
}
