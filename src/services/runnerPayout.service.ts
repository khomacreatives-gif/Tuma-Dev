/**
 * TUMA Runner Payout Ledger Service (Stage 7)
 * Manages runner payout records and ledger entries at /users/{runnerId}/payouts/{payoutId}
 */

import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  where,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../lib/firebase';

export interface RunnerPayoutRecord {
  id: string;
  runnerId: string;
  taskId: string;
  amountMWK: number;
  status: 'pending' | 'approved' | 'disbursed' | 'failed';
  referenceCode?: string;
  createdAt: string;
  disbursedAt?: string;
  notes?: string;
}

export class RunnerPayoutService {
  /**
   * Retrieves payout records for a runner from Firestore.
   */
  public static async getRunnerPayouts(runnerId: string): Promise<RunnerPayoutRecord[]> {
    if (!runnerId) return [];
    try {
      const payoutsRef = collection(db, 'users', runnerId, 'payouts');
      const q = query(payoutsRef, orderBy('createdAt', 'desc'));
      const snapshot = await getDocs(q);

      return snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          runnerId: data.runnerId || runnerId,
          taskId: data.taskId || '',
          amountMWK: Number(data.amountMWK || 0),
          status: data.status || 'pending',
          referenceCode: data.referenceCode,
          createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString() : (data.createdAt || new Date().toISOString()),
          disbursedAt: data.disbursedAt instanceof Timestamp ? data.disbursedAt.toDate().toISOString() : data.disbursedAt,
          notes: data.notes,
        };
      });
    } catch (error) {
      console.error('[RunnerPayoutService] Failed to fetch payouts:', error);
      return [];
    }
  }

  /**
   * Subscribes to real-time updates for runner payout records.
   */
  public static subscribeRunnerPayouts(
    runnerId: string,
    onUpdate: (payouts: RunnerPayoutRecord[]) => void
  ): () => void {
    if (!runnerId) return () => {};
    try {
      const payoutsRef = collection(db, 'users', runnerId, 'payouts');
      const q = query(payoutsRef, orderBy('createdAt', 'desc'));

      return onSnapshot(
        q,
        (snapshot) => {
          const payouts = snapshot.docs.map((docSnap) => {
            const data = docSnap.data();
            return {
              id: docSnap.id,
              runnerId: data.runnerId || runnerId,
              taskId: data.taskId || '',
              amountMWK: Number(data.amountMWK || 0),
              status: data.status || 'pending',
              referenceCode: data.referenceCode,
              createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString() : (data.createdAt || new Date().toISOString()),
              disbursedAt: data.disbursedAt instanceof Timestamp ? data.disbursedAt.toDate().toISOString() : data.disbursedAt,
              notes: data.notes,
            };
          });
          onUpdate(payouts);
        },
        (error) => {
          console.error('[RunnerPayoutService] Payout subscription error:', error);
        }
      );
    } catch (error) {
      console.error('[RunnerPayoutService] Failed to subscribe to payouts:', error);
      return () => {};
    }
  }
}
