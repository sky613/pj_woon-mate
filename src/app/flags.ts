export const kProEnabled = false;

type Listener = () => void;

export class AppFlags {
  private debugPro = false;
  private fast = false;
  private listeners = new Set<Listener>();

  get proEnabled() {
    return kProEnabled || (__DEV__ && this.debugPro);
  }
  get accelerated() {
    return __DEV__ && this.fast;
  }

  setDebugPro(value: boolean) {
    if (!__DEV__) return;
    this.debugPro = value;
    this.notify();
  }

  accelerate(value: boolean) {
    if (!__DEV__) return;
    this.fast = value;
    this.notify();
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((listener) => listener());
  }
}
