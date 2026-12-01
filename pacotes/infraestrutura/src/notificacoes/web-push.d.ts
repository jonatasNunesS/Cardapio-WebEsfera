// Tipos só do que usamos, conferidos em src/index.js e src/web-push-error.js da 4.0.0: docs/adr/0019-modo-tv-pwa-e-push.md
declare module 'web-push' {
  export interface PushSubscription {
    readonly endpoint: string;
    readonly keys: { readonly p256dh: string; readonly auth: string };
  }

  export interface VapidDetails {
    readonly subject: string;
    readonly publicKey: string;
    readonly privateKey: string;
  }

  export interface RequestOptions {
    readonly vapidDetails?: VapidDetails;
    readonly TTL?: number;
    readonly urgency?: 'very-low' | 'low' | 'normal' | 'high';
    readonly topic?: string;
    readonly timeout?: number;
  }

  export interface SendResult {
    readonly statusCode: number;
    readonly body: string;
  }

  export class WebPushError extends Error {
    readonly statusCode: number;
    readonly body: string;
    readonly endpoint: string;
  }

  export function sendNotification(
    subscription: PushSubscription,
    payload: string,
    options?: RequestOptions,
  ): Promise<SendResult>;

  export function generateVAPIDKeys(): { readonly publicKey: string; readonly privateKey: string };
}
