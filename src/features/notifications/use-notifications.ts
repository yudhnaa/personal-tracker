import { requiresHomeScreenInstallation } from "./push-environment";
import { useCallback, useEffect, useRef, useState } from "react";

import { apiJson } from "../../lib/api-client";
import {
  messagingAvailability,
  startFirebaseMessaging,
  type MessagingAvailability,
  type MessagingSession,
} from "./firebase-messaging";
import {
  deactivateCurrentNotificationDevice,
  registerNotificationDevice,
} from "./notification-device";

export type NotificationPreferences = {
  emailEnabled: boolean;
  pushEnabled: boolean;
};

export type PushState =
  | "loading"
  | "prompt"
  | "enabled"
  | "blocked"
  | "install-required"
  | "unsupported"
  | "unconfigured"
  | "insecure"
  | "error";

export function useNotifications(accountId: string) {
  const sessionRef = useRef<MessagingSession | null>(null);
  const startingRef = useRef<Promise<void> | null>(null);
  const [preferencesState, setPreferencesState] = useState<{
    accountId: string;
    value: NotificationPreferences;
  } | null>(null);
  const preferences = preferencesState?.accountId === accountId ? preferencesState.value : null;
  const [pushState, setPushState] = useState<PushState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const stop = useCallback(() => {
    sessionRef.current?.stop();
    sessionRef.current = null;
    startingRef.current = null;
  }, []);

  const start = useCallback(async () => {
    if (sessionRef.current) return;
    if (startingRef.current) return startingRef.current;
    const pending = startFirebaseMessaging({
      onRegistered: async (installationId) => {
        await registerNotificationDevice(installationId);
        setPushState("enabled");
        setError(null);
      },
      onUnregistered: async () => {
        await deactivateCurrentNotificationDevice();
      },
      onError: (reason) => {
        setPushState("error");
        setError(errorMessage(reason));
      },
    }).then((session) => {
      sessionRef.current = session;
    }).finally(() => {
      startingRef.current = null;
    });
    startingRef.current = pending;
    return pending;
  }, []);

  useEffect(() => {
    let active = true;
    void apiJson<NotificationPreferences>("/api/v1/notification-preferences")
      .then((value) => {
        if (active) setPreferencesState({ accountId, value });
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason));
      });

    void resolveInitialPushState().then(async (state) => {
      if (!active) return;
      setPushState(state);
      if (state === "enabled") {
        try {
          await start();
        } catch (reason) {
          if (active) {
            setPushState("error");
            setError(errorMessage(reason));
          }
        }
      }
    });

    return () => {
      active = false;
      stop();
    };
  }, [accountId, start, stop]);

  const updatePreferences = useCallback(async (patch: Partial<NotificationPreferences>) => {
    setSaving(true);
    setError(null);
    try {
      const value = await apiJson<NotificationPreferences>("/api/v1/notification-preferences", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setPreferencesState({ accountId, value });
      return value;
    } catch (reason) {
      setError(errorMessage(reason));
      throw reason;
    } finally {
      setSaving(false);
    }
  }, [accountId]);

  const enablePush = useCallback(async () => {
    if (requiresHomeScreenInstallation()) {
      setPushState("install-required");
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPushState("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setPushState("blocked");
      return;
    }
    setError(null);
    try {
      // This method is invoked directly by the settings button's click handler.
      const permission = Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
      if (permission === "denied") {
        setPushState("blocked");
        return;
      }
      if (permission !== "granted") {
        setPushState("prompt");
        return;
      }
      setPushState("loading");
      await start();
      await updatePreferences({ pushEnabled: true });
    } catch (reason) {
      setPushState("error");
      setError(errorMessage(reason));
    }
  }, [start, updatePreferences]);

  const deactivateCurrentDevice = useCallback(async () => {
    await deactivateCurrentNotificationDevice();
    stop();
  }, [stop]);

  return {
    preferences,
    pushState,
    error,
    saving,
    enablePush,
    updatePreferences,
    deactivateCurrentDevice,
  };
}

async function resolveInitialPushState(): Promise<PushState> {
  const availability: MessagingAvailability = await messagingAvailability();
  if (availability !== "ready") return availability;
  if (Notification.permission === "granted") return "enabled";
  if (Notification.permission === "denied") return "blocked";
  return "prompt";
}

function errorMessage(reason: unknown) {
  return reason instanceof Error && reason.message ? reason.message : "Notification setup failed";
}
