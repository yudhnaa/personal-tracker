import { Check, CreditCard, Loader2, MoreHorizontal, Plus } from "lucide-react";
import { useState } from "react";
import { BentoCard } from "../../components/bento-card";
import { Tooltip } from "../../components/ui/tooltip";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { cn } from "../../lib/cn";
import { messages } from "../../lib/i18n";
import { useLocale } from "../../components/locale-provider";
import { persistCreatedReminder, type ReminderSettings } from "../notifications/reminder-settings";
import { SubscriptionDialog } from "./subscription-dialog";
import {
  useSubscriptions,
  type Subscription,
  type SubscriptionDraft,
  type SubscriptionStatus,
} from "./use-subscriptions";

const STATUS_CLASSES: Record<SubscriptionStatus, string> = {
  normal: "text-slate-500",
  due_soon: "text-amber-700 font-medium",
  overdue: "text-red-700 font-medium",
};

const STATUS_CHIP_CLASSES: Record<SubscriptionStatus, string> = {
  normal: "bg-slate-50 text-slate-600 border border-slate-200 rounded-[4px] dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  due_soon: "bg-amber-50 text-amber-700 border border-amber-200 rounded-[4px]",
  overdue: "bg-red-50 text-red-700 border border-red-200 rounded-[4px]",
};

export function SubscriptionCard({
  className,
  editMode,
  onHide,
}: {
  className?: string;
  editMode?: boolean;
  onHide?: () => void;
}) {
  const {
    subscriptions,
    addSubscription,
    updateSubscription,
    removeSubscription,
    confirmPayment,
  } = useSubscriptions();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSubscription, setEditingSubscription] = useState<Subscription | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locale = useLocale();
  const t = messages[locale].features.subscriptions;

  // Calculate monthly total
  const monthlyTotal = subscriptions.reduce((sum, sub) => {
    let monthlyAmount = sub.amount;
    if (sub.billingCycle === "yearly") monthlyAmount = sub.amount / 12;
    return sum + monthlyAmount;
  }, 0);

  const formattedTotal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(monthlyTotal);

  async function handleSubmit(
    draft: SubscriptionDraft,
    reminder: ReminderSettings,
  ): Promise<"saved" | "partial" | "failed"> {
    if (editingSubscription) {
      await updateSubscription(editingSubscription.id, draft);
      return "saved";
    } else {
      const created = await addSubscription(draft);
      if (!created) return "failed";
      try {
        await persistCreatedReminder(reminder, created.id);
        return "saved";
      } catch {
        return "partial";
      }
    }
  }

  function handleOpenAdd() {
    setEditingSubscription(null);
    setDialogOpen(true);
  }

  function handleOpenEdit(sub: Subscription) {
    setEditingSubscription(sub);
    setDialogOpen(true);
  }

  async function handleConfirm(id: string) {
    setConfirmingId(id);
    setError(null);
    try {
      await confirmPayment(id);
    } catch {
      setError(t.confirmError);
    } finally {
      setConfirmingId(null);
    }
  }

  return (
    <BentoCard
      icon={CreditCard}
      title={
        <div className="flex items-center gap-2">
          <span>{t.title}</span>
          <span className="font-mono text-[11px] font-normal text-slate-500 tabular-nums">
            {formattedTotal}₫/mo
          </span>
        </div>
      }
      scrollBody={false}
      className={className}
      editMode={editMode}
      onHide={onHide}
      action={
        <button
          type="button"
          onClick={handleOpenAdd}
          aria-label={t.addSubscription}
          title={t.addSubscription}
          className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white shadow-sm"
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      }
    >
      <div className="flex h-full flex-col">
        {error ? (
          <p className="mb-3 rounded-md bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200">
            {error}
          </p>
        ) : null}

        <div className="flex min-h-0 flex-1 flex-col divide-y divide-slate-100 overflow-y-auto">
          {subscriptions.length === 0 ? (
            <p className="grid flex-1 place-items-center text-center text-xs text-slate-400 whitespace-pre-line py-8">
              {t.empty}
            </p>
          ) : (
            subscriptions.map((subscription) => (
              <SubscriptionRow
                key={subscription.id}
                subscription={subscription}
                confirming={confirmingId === subscription.id}
                onConfirm={() => handleConfirm(subscription.id)}
                onEdit={() => handleOpenEdit(subscription)}
                onReminder={() => handleOpenEdit(subscription)}
                onRemove={() => removeSubscription(subscription.id).catch(() => setError(t.deleteError))}
              />
            ))
          )}
        </div>
      </div>

      <SubscriptionDialog
        open={dialogOpen}
        initial={editingSubscription}
        onClose={() => {
          setDialogOpen(false);
          setEditingSubscription(null);
        }}
        onSubmit={handleSubmit}
      />
    </BentoCard>
  );
}

function SubscriptionRow({
  subscription,
  confirming,
  onConfirm,
  onEdit,
  onReminder,
  onRemove,
}: {
  subscription: Subscription;
  confirming: boolean;
  onConfirm: () => void;
  onEdit: () => void;
  onReminder: () => void;
  onRemove: () => void;
}) {
  const locale = useLocale();
  const t = messages[locale].features.subscriptions;
  const amount = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(subscription.amount);

  return (
    <div className="group relative flex items-center gap-3 px-1 py-2.5 transition-colors hover:bg-slate-50/70 rounded-md">
      <Tooltip label={t.confirmPayment}>
        <button
          type="button"
          onClick={onConfirm}
          disabled={confirming}
          aria-label={t.confirmPayment}
          className={cn(
            "grid h-4 w-4 shrink-0 place-items-center rounded border transition-colors",
            confirming
              ? "border-[#15803D]/40 bg-emerald-50 text-[#15803D]"
              : "border-slate-300 text-transparent hover:border-slate-400 hover:text-slate-400",
          )}
        >
          {confirming ? (
            <Loader2 size={11} className="animate-spin text-[#15803D]" />
          ) : (
            <Check size={11} strokeWidth={3} />
          )}
        </button>
      </Tooltip>

      <div
        className="min-w-0 flex-1 cursor-pointer"
        onClick={onEdit}
      >
        <div className="flex min-w-0 items-center gap-2">
          <p className="min-w-0 truncate text-xs font-medium text-slate-800 hover:text-[#15803D] transition-colors">
            {subscription.name}
          </p>
          <span
            className={cn(
              "shrink-0 px-1.5 py-0.5 text-[10px] font-medium leading-none",
              STATUS_CHIP_CLASSES[subscription.status],
            )}
          >
            {t.status[subscription.status]}
          </span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
          <span className={STATUS_CLASSES[subscription.status]}>
            {t.renewsOn(formatDate(subscription.nextRenewalDate, locale))}
          </span>
          {subscription.lastPaymentDate ? (
            <span>• {t.lastPaid(formatDate(subscription.lastPaymentDate, locale))}</span>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3 text-right">
        <div
          className="cursor-pointer"
          onClick={onEdit}
        >
          <span className="font-mono text-xs font-semibold tabular-nums text-slate-800">
            {amount}₫
          </span>
          <p className="text-[10px] text-slate-400 leading-none">
            {t.cycle[subscription.billingCycle]}
          </p>
        </div>

        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={locale === "vi" ? `Thao tác cho ${subscription.name}` : `Actions for ${subscription.name}`}
              title={locale === "vi" ? "Thao tác" : "Actions"}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 data-[state=open]:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 dark:focus-visible:ring-offset-slate-900 dark:data-[state=open]:bg-slate-800"
            >
              <MoreHorizontal size={18} aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            aria-label={locale === "vi" ? "Thao tác đăng ký" : "Subscription actions"}
            className="w-36 space-y-0.5 p-1 shadow-lg"
          >
            <PopoverClose asChild>
              <button
                type="button"
                onClick={onEdit}
                className="flex w-full items-center gap-2.5 rounded px-3 py-2 text-left text-xs text-ink transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
              >
                {locale === "vi" ? "Sửa" : "Edit"}
              </button>
            </PopoverClose>
            <PopoverClose asChild>
              <button
                type="button"
                onClick={onReminder}
                className="flex w-full items-center gap-2.5 rounded px-3 py-2 text-left text-xs text-ink transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
              >
                {locale === "vi" ? "Nhắc" : "Remind"}
              </button>
            </PopoverClose>
            <div className="my-1 border-t border-line" />
            <PopoverClose asChild>
              <button
                type="button"
                onClick={onRemove}
                className="flex w-full items-center gap-2.5 rounded px-3 py-2 text-left text-xs text-rose-600 transition-colors hover:bg-rose-50 focus-visible:bg-rose-50 focus-visible:outline-none dark:text-rose-400 dark:hover:bg-rose-950/40 dark:focus-visible:bg-rose-950/40"
              >
                {locale === "vi" ? "Xóa" : "Delete"}
              </button>
            </PopoverClose>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

function formatDate(iso: string, locale: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}
