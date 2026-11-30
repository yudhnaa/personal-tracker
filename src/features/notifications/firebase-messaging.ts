import { getApp, getApps, initializeApp } from "firebase/app";
import {
  getMessaging,
  isSupported,
  onRegistered,
  onUnregistered,
  register,
  type MessagePayload,
  type Messaging,
} from "firebase/messaging";

export type MessagingAvailability = "ready" | "unsupported" | "unconfigured" | "insecure";

type MessagingCallbacks = {
  onRegistered: (installationId: string) => void | Promise<void>;
  onUnregistered: (installationId: string) => void | Promise<void>;
  onForegroundMessage?: (payload: MessagePayload) => void;
  onError?: (error: unknown) => void;
};

export type MessagingSession = {
  stop: () => void;
};

export async function messagingAvailability(): Promise<MessagingAvailability> {
  if (typeof window === "undefined" || !window.isSecureContext) return "insecure";
  if (!(await isSupported())) return "unsupported";
  return firebaseConfig() && process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ? "ready" : "unconfigured";
}

export async function startFirebaseMessaging(callbacks: MessagingCallbacks): Promise<MessagingSession> {
  const availability = await messagingAvailability();
  if (availability !== "ready") throw new Error(`Firebase messaging is ${availability}`);

  const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  const messaging = createMessaging();
  const handleWorkerMessage = (event: MessageEvent<unknown>) => {
    if (!isForegroundMessage(event.data)) return;
    callbacks.onForegroundMessage?.(event.data.payload);
  };
  navigator.serviceWorker.addEventListener("message", handleWorkerMessage);
  const cleanups = [
    onRegistered(messaging, (installationId) => {
      void Promise.resolve(callbacks.onRegistered(installationId)).catch(callbacks.onError);
    }),
    onUnregistered(messaging, (installationId) => {
      void Promise.resolve(callbacks.onUnregistered(installationId)).catch(callbacks.onError);
    }),
    () => navigator.serviceWorker.removeEventListener("message", handleWorkerMessage),
  ];

  try {
    await register(messaging, {
      vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY!,
      serviceWorkerRegistration: registration,
    });
  } catch (error) {
    cleanups.forEach((cleanup) => cleanup());
    throw error;
  }

  return { stop: () => cleanups.forEach((cleanup) => cleanup()) };
}

function isForegroundMessage(value: unknown): value is {
  type: "PERSONAL_TRACKER_FCM_PUSH";
  payload: MessagePayload;
} {
  return typeof value === "object"
    && value !== null
    && "type" in value
    && value.type === "PERSONAL_TRACKER_FCM_PUSH"
    && "payload" in value
    && typeof value.payload === "object"
    && value.payload !== null;
}

export function showForegroundNotification(payload: MessagePayload) {
  if (typeof window === "undefined" || Notification.permission !== "granted") return;
  const title = payload.notification?.title || payload.data?.title || "Personal Tracker";
  const body = payload.notification?.body || payload.data?.body || "";
  const targetUrl = safeTargetUrl(payload.fcmOptions?.link || payload.data?.targetUrl);
  const notification = new Notification(title, {
    body,
    icon: payload.notification?.icon || "/logo.png",
    tag: payload.data?.requestId || payload.messageId,
  });
  notification.onclick = () => {
    window.focus();
    if (targetUrl) window.location.assign(targetUrl);
    notification.close();
  };
}

export function safeTargetUrl(value?: string): string | null {
  if (!value || typeof window === "undefined") return null;
  try {
    const url = new URL(value, window.location.origin);
    return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

function createMessaging(): Messaging {
  const config = firebaseConfig();
  if (!config) throw new Error("Firebase public configuration is incomplete");
  const app = getApps().length ? getApp() : initializeApp(config);
  return getMessaging(app);
}

function firebaseConfig() {
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };
  return Object.values(config).every(Boolean) ? config as Record<string, string> : null;
}
