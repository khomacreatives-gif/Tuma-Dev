/**
 * TUMA Payment Service - Netlify Serverless Function Integration for PayChangu
 */
import { auth } from '../lib/firebase';

export interface PayChanguCheckoutInput {
  taskId: string;
  taskReference: string;
  customerName: string;
  customerEmail: string;
  amountMWK?: number;
  customerPhone?: string;
}

export interface RunnerPromotionCheckoutInput {
  planKey: 'daily' | 'weekly' | 'monthly';
  runnerName?: string;
  runnerEmail?: string;
}

export interface PayChanguCheckoutPayload {
  public_key: string;
  tx_ref: string;
  amount: number;
  currency: 'MWK';
  callback_url: string;
  return_url: string;
  customer: {
    email: string;
    first_name: string;
    last_name: string;
  };
  customization: {
    title: string;
    description: string;
  };
  meta: {
    uuid: string;
    response: string;
  };
}

declare global {
  interface Window {
    PaychanguCheckout?: (payload: PayChanguCheckoutPayload) => void;
    jQuery?: unknown;
    $?: unknown;
  }
}

const PAYCHANGU_SCRIPT_URL = 'https://in.paychangu.com/js/popup.js';
const JQUERY_SCRIPT_URL = 'https://code.jquery.com/jquery-3.7.1.min.js';
let jqueryScriptPromise: Promise<void> | null = null;
let checkoutScriptPromise: Promise<void> | null = null;

export function buildPayChanguCheckoutPayload(
  input: PayChanguCheckoutInput & { amountMWK: number },
  config: { publicKey: string; callbackUrl: string; returnUrl: string },
  txRef: string
): PayChanguCheckoutPayload {
  if (!Number.isSafeInteger(input.amountMWK) || input.amountMWK <= 0) {
    throw new Error('The TUMA service fee must be a positive whole amount in MWK.');
  }
  if (!input.taskId || !input.taskReference || !txRef) {
    throw new Error('A task ID, task reference, and payment reference are required.');
  }
  if (!config.publicKey || !config.callbackUrl || !config.returnUrl) {
    throw new Error('PayChangu public key, callback URL, and return URL must be configured.');
  }
  if (!input.customerEmail.trim()) {
    throw new Error('A customer email address is required for PayChangu checkout.');
  }

  const [firstName = '', ...lastNameParts] = input.customerName.trim().split(/\s+/).filter(Boolean);

  return {
    public_key: config.publicKey,
    tx_ref: txRef,
    amount: input.amountMWK,
    currency: 'MWK',
    callback_url: config.callbackUrl,
    return_url: config.returnUrl,
    customer: {
      email: input.customerEmail.trim(),
      first_name: firstName || 'TUMA',
      last_name: lastNameParts.join(' ') || 'Customer',
    },
    customization: {
      title: 'TUMA Service Fee',
      description: `Service fee for errand ${input.taskReference}`,
    },
    meta: {
      uuid: input.taskId,
      response: input.taskReference,
    },
  };
}

async function loadPayChanguScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('PayChangu checkout is available only in a browser.');
  }

  if (typeof window.jQuery !== 'function' || typeof window.$ !== 'function') {
    if (!jqueryScriptPromise) {
      jqueryScriptPromise = new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = JQUERY_SCRIPT_URL;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
          script.remove();
          reject(new Error('Could not load the checkout dependency. Please try again.'));
        };
        document.head.appendChild(script);
      }).catch((error: unknown) => {
        jqueryScriptPromise = null;
        throw error;
      });
    }

    await jqueryScriptPromise;
    if (typeof window.jQuery !== 'function' || typeof window.$ !== 'function') {
      jqueryScriptPromise = null;
      throw new Error('The checkout dependency did not initialize correctly.');
    }
  }

  if (window.PaychanguCheckout) return;

  if (!checkoutScriptPromise) {
    checkoutScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = PAYCHANGU_SCRIPT_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(new Error('Could not load the PayChangu checkout script. Please try again.'));
      };
      document.head.appendChild(script);
    }).catch((error: unknown) => {
      checkoutScriptPromise = null;
      throw error;
    });
  }

  await checkoutScriptPromise;
  if (!window.PaychanguCheckout) {
    checkoutScriptPromise = null;
    throw new Error('PayChangu checkout did not initialize correctly.');
  }
}

export class PaymentService {
  public static async openPayChanguCheckout(
    input: PayChanguCheckoutInput
  ): Promise<{ txRef: string; amountMWK: number; redirected?: boolean }> {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Please sign in to proceed with PayChangu payment.');
    }

    const token = await currentUser.getIdToken();
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://tumamw.com';
    const returnUrl =
      import.meta.env.VITE_PAYCHANGU_RETURN_URL?.trim() || `${origin}/customer?payment=returned`;
    const callbackUrl = import.meta.env.VITE_PAYCHANGU_CALLBACK_URL?.trim();
    const publicKey = import.meta.env.VITE_PAYCHANGU_PUBLIC_KEY?.trim();

    const res = await fetch('/api/paychangu-init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        paymentType: 'task_service_fee',
        taskId: input.taskId,
        return_url: returnUrl,
        meta: {
          uuid: input.taskId,
          response: input.taskReference,
        },
      }),
    });

    const data = await res.json();
    if (!res.ok || !data?.success) {
      throw new Error(data?.message || 'Could not initialize PayChangu payment.');
    }

    const txRef = String(data.tx_ref || '');
    const amountMWK = Number(data.amountMWK || input.amountMWK || 0);

    if (typeof data.checkout_url === 'string' && data.checkout_url.startsWith('https://')) {
      window.location.assign(data.checkout_url);
      return { txRef, amountMWK, redirected: true };
    }

    if (publicKey && callbackUrl) {
      await loadPayChanguScript();
      const checkout = window.PaychanguCheckout;
      if (!checkout) {
        throw new Error('PayChangu checkout is unavailable. Please try again.');
      }

      const payload = buildPayChanguCheckoutPayload(
        { ...input, amountMWK },
        { publicKey, callbackUrl, returnUrl },
        txRef
      );
      checkout(payload);
      return { txRef, amountMWK, redirected: false };
    }

    throw new Error('PayChangu checkout URL was not returned by the payment server.');
  }

  public static async startRunnerPromotionCheckout(
    input: RunnerPromotionCheckoutInput
  ): Promise<{ txRef: string; amountMWK: number; checkoutUrl: string }> {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Please sign in with your approved runner account to promote your profile.');
    }

    const token = await currentUser.getIdToken();
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://tumamw.com';
    const returnUrl = `${origin}/runner?payment=returned`;

    const res = await fetch('/api/paychangu-init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        paymentType: 'runner_promotion',
        planKey: input.planKey,
        return_url: returnUrl,
        ...(input.runnerName ? { runnerName: input.runnerName } : {}),
        ...(input.runnerEmail ? { runnerEmail: input.runnerEmail } : {}),
      }),
    });

    const data = await res.json();
    if (!res.ok || !data?.success || typeof data.checkout_url !== 'string' || !data.checkout_url.startsWith('https://')) {
      throw new Error(data?.message || 'Could not initialize PayChangu promotion checkout.');
    }

    window.location.assign(data.checkout_url);
    return {
      txRef: String(data.tx_ref || ''),
      amountMWK: Number(data.amountMWK || 0),
      checkoutUrl: data.checkout_url,
    };
  }
}
