import {
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  type Product,
  type Purchase,
} from 'expo-iap';

import { insert, LocalDatabase, purchaseSchema } from './database';

export const proProductId = 'woonmate_pro_lifetime';

export interface PurchaseVerifier {
  verify(purchase: Purchase): Promise<boolean>;
}

/** Store purchases stay unverified until a server-side strategy exists. */
export const unverifiedPurchases: PurchaseVerifier = { verify: async () => false };

export type StoreStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'requesting'
  | 'pending'
  | 'success'
  | 'cancelled'
  | 'failed'
  | 'restoring'
  | 'restored'
  | 'unavailable';

export interface PurchaseRepository {
  readonly localizedPrice: string | null;
  readonly status: StoreStatus;
  readonly owned: boolean;
  refresh(): Promise<void>;
  purchase(): Promise<void>;
  restore(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

export class EntitlementStore {
  readonly db = new LocalDatabase('woonmate_purchase.sqlite', purchaseSchema);

  async hasPro() {
    const found = await this.db.row(
      `SELECT 1 AS active FROM PurchaseEntitlement WHERE productId=? AND purchaseStatus='purchased'
       AND ((source='test' AND ?=1) OR (source='store' AND verificationStatus='verified')) LIMIT 1`,
      [proProductId, __DEV__ ? 1 : 0],
    );
    return found != null;
  }

  async save(source: string, status: string, verified = false) {
    await this.db.use((db) =>
      insert(
        db,
        'PurchaseEntitlement',
        {
          productId: proProductId,
          purchaseStatus: status,
          source,
          verificationStatus: verified ? 'verified' : 'unverified',
          lastVerifiedAt: verified ? new Date().toISOString() : null,
        },
        'OR REPLACE',
      ),
    );
  }
}

abstract class Notifier {
  private listeners = new Set<() => void>();
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  protected notify() {
    this.listeners.forEach((listener) => listener());
  }
}

const busy: StoreStatus[] = ['loading', 'requesting', 'pending', 'restoring'];

export class StorePurchaseRepository extends Notifier implements PurchaseRepository {
  private product: Product | null = null;
  private queue: Promise<void> = Promise.resolve();
  private connected = false;
  private disposed = false;
  private subscriptions: { remove(): void }[] = [];
  owned = false;
  status: StoreStatus = 'idle';

  constructor(
    private readonly entitlements: EntitlementStore,
    private readonly verifier: PurchaseVerifier = unverifiedPurchases,
  ) {
    super();
    this.subscriptions.push(
      purchaseUpdatedListener((purchase) => this.enqueue(() => this.handle([purchase]))),
      purchaseErrorListener((error) =>
        this.set(error.code === ErrorCode.UserCancelled ? 'cancelled' : 'failed'),
      ),
    );
  }

  get localizedPrice() {
    return this.product?.displayPrice ?? null;
  }

  private set(value: StoreStatus) {
    if (this.disposed) return;
    this.status = value;
    this.notify();
  }

  private enqueue(task: () => Promise<void>) {
    const next = this.queue.then(task);
    this.queue = next.catch(() => this.set('failed'));
    return next;
  }

  private async connect() {
    if (!this.connected) this.connected = await initConnection();
    return this.connected;
  }

  async refresh() {
    if (this.status !== 'idle' && this.status !== 'unavailable' && this.status !== 'failed') return;
    this.set('loading');
    try {
      if (!(await this.connect())) {
        this.set('unavailable');
        return;
      }
      await this.queryOwned();
      const products = (await fetchProducts({ skus: [proProductId], type: 'in-app' })) as Product[] | null;
      this.product = products?.find((item) => item.id === proProductId) ?? null;
      this.set(this.product != null ? 'ready' : 'unavailable');
    } catch {
      this.set('failed');
    }
  }

  private async queryOwned() {
    const items = (await getAvailablePurchases()).filter((item) => item.productId === proProductId);
    await this.enqueue(async () => {
      this.owned = items.some((item) => item.purchaseState === 'purchased' || item.purchaseState === 'pending');
      if (items.length === 0) {
        await this.entitlements.save('store', 'revoked');
      } else {
        await this.handle(items, false);
      }
    });
  }

  async purchase() {
    if (this.product == null || this.owned || busy.includes(this.status)) return;
    this.set('requesting');
    try {
      await requestPurchase({
        request: { apple: { sku: proProductId }, google: { skus: [proProductId] } },
        type: 'in-app',
      });
    } catch (error: any) {
      if (this.status === 'requesting') this.set(error?.code === ErrorCode.UserCancelled ? 'cancelled' : 'failed');
    }
  }

  async restore() {
    if (this.status === 'restoring' || this.status === 'requesting' || this.status === 'loading') return;
    this.set('restoring');
    try {
      if (!(await this.connect())) throw new Error('Store unavailable');
      await this.queryOwned();
      this.set('restored');
    } catch {
      this.set('failed');
    }
  }

  private async handle(items: Purchase[], report = true) {
    for (const item of items.filter((purchase) => purchase.productId === proProductId)) {
      if (item.purchaseState === 'pending') {
        if (report) this.set('pending');
      } else if (item.purchaseState === 'purchased') {
        this.owned = true;
        await this.entitlements.save('store', 'purchased', await this.verifier.verify(item));
        await finishTransaction({ purchase: item, isConsumable: false });
        if (report) this.set('success');
      }
    }
  }

  dispose() {
    this.disposed = true;
    this.subscriptions.forEach((subscription) => subscription.remove());
  }
}

export class FakePurchaseRepository extends Notifier implements PurchaseRepository {
  readonly localizedPrice = null;
  status: StoreStatus = 'idle';
  owned = false;

  constructor(private readonly entitlements: EntitlementStore) {
    super();
  }

  async refresh() {
    if (!__DEV__) return;
    this.owned = await this.entitlements.hasPro();
    this.status = 'ready';
    this.notify();
  }

  async purchase() {
    if (!__DEV__ || this.owned || this.status === 'requesting') return;
    this.status = 'requesting';
    this.notify();
    try {
      await this.entitlements.save('test', 'purchased', true);
      this.owned = true;
      this.status = 'success';
    } catch {
      this.status = 'failed';
    }
    this.notify();
  }

  restore() {
    return this.refresh();
  }
}
