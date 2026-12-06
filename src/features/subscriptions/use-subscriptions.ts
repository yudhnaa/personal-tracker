import type { ReminderSettingsPatch } from "../notifications/reminder-settings";
import { apiJson, ClientSessionChangedError } from "../../lib/api-client";
import {
  sortSubscriptions,
  type BillingCycle,
  type Subscription,
  type SubscriptionStatus,
} from "../../lib/subscription-utils";
import { useApiState } from "../../lib/use-api-state";

export type { BillingCycle, Subscription, SubscriptionStatus };

export type SubscriptionDraft = {
  name: string;
  amount: number;
  billingCycle: BillingCycle;
  nextRenewalDate: string;
  lastPaymentDate?: string | null;
};

export function useSubscriptions() {
  const { data: subscriptions, setData, reload } = useApiState<Subscription[]>(
    "/api/v1/subscriptions",
    [],
  );

  async function addSubscription(draft: SubscriptionDraft, reminderSettings?: ReminderSettingsPatch) {
    const existingIds = new Set(subscriptions.map((item) => item.id));
    const next = await apiJson<Subscription[]>("/api/v1/subscriptions", {
      method: "POST",
      body: JSON.stringify({ ...draft, ...(reminderSettings ? { reminderSettings } : {}) }),
    });
    setData(sortSubscriptions(next));
    return next.find((item) => !existingIds.has(item.id)) ?? null;
  }

  async function updateSubscription(id: string, draft: SubscriptionDraft) {
    const updated = await apiJson<Subscription>(`/api/v1/subscriptions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(draft),
    });
    setData((prev) =>
      sortSubscriptions(prev.map((item) => (item.id === id ? updated : item))),
    );
    return updated;
  }

  async function removeSubscription(id: string) {
    setData((prev) => prev.filter((item) => item.id !== id));
    try {
      const next = await apiJson<Subscription[]>(`/api/v1/subscriptions/${id}`, {
        method: "DELETE",
      });
      setData(sortSubscriptions(next));
    } catch (error) {
      if (error instanceof ClientSessionChangedError) throw error;
      await reload();
      throw error;
    }
  }

  async function confirmPayment(id: string) {
    const updated = await apiJson<Subscription>(
      `/api/v1/subscriptions/${id}/confirm`,
      {
        method: "POST",
        headers: { "idempotency-key": crypto.randomUUID() },
      },
    );
    setData((prev) =>
      sortSubscriptions(prev.map((item) => (item.id === id ? updated : item))),
    );
    return updated;
  }

  return {
    subscriptions: sortSubscriptions(subscriptions),
    addSubscription,
    updateSubscription,
    removeSubscription,
    confirmPayment,
  };
}
