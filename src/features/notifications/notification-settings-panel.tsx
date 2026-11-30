import { BellOff, BellRing, Loader2, Mail } from "lucide-react";

import { useLocale } from "../../components/locale-provider";
import type { useNotifications } from "./use-notifications";

type Notifications = ReturnType<typeof useNotifications>;

export function NotificationSettingsPanel({ notifications }: { notifications: Notifications }) {
  const locale = useLocale();
  const vi = locale === "vi";
  const { preferences, pushState, error, saving } = notifications;

  return (
    <section className="space-y-3 rounded-lg border border-slate-200 p-3.5 dark:border-slate-700">
      <div className="flex items-center gap-2">
        <BellRing size={15} className="text-emerald-700 dark:text-emerald-400" />
        <div>
          <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            {vi ? "Thông báo" : "Notifications"}
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {vi ? "Kênh mặc định cho tài khoản này" : "Default channels for this account"}
          </p>
        </div>
      </div>

      {!preferences ? (
        <p className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 size={13} className="animate-spin" /> {vi ? "Đang tải…" : "Loading…"}
        </p>
      ) : (
        <div className="space-y-2">
          <PreferenceRow
            icon={<Mail size={14} />}
            label={vi ? "Email" : "Email"}
            description={vi ? "Nhắc gia hạn đăng ký" : "Subscription renewal reminders"}
            checked={preferences.emailEnabled}
            disabled={saving}
            onChange={(emailEnabled) => void notifications.updatePreferences({ emailEnabled })}
          />
          <PreferenceRow
            icon={<BellRing size={14} />}
            label={vi ? "Thông báo đẩy" : "Push notifications"}
            description={pushDescription(pushState, vi)}
            checked={preferences.pushEnabled}
            disabled={saving || pushState === "unsupported" || pushState === "unconfigured" || pushState === "insecure"}
            onChange={(pushEnabled) => {
              if (pushEnabled && pushState !== "enabled") void notifications.enablePush();
              else void notifications.updatePreferences({ pushEnabled });
            }}
          />
        </div>
      )}

      <div className="rounded-md border border-emerald-100 bg-emerald-50/70 p-3 text-[11px] leading-relaxed text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
        <p className="font-semibold">
          {vi ? "Thời gian gửi được đặt riêng cho từng mục" : "Delivery time is configured per item"}
        </p>
        <p className="mt-1 text-emerald-800/80 dark:text-emerald-200/80">
          {vi
            ? "Mở Task hoặc Event để chọn Nhắc nhở cá nhân. Với Habit và Subscription, bấm nút Nhắc luôn hiển thị trên từng dòng."
            : "Open a Task or Event to set its Personal reminder. For Habits and Subscriptions, use the visible Remind button on each row."}
        </p>
      </div>

      {pushState === "prompt" ? (
        <button
          type="button"
          onClick={() => void notifications.enablePush()}
          className="w-full rounded-md bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
        >
          {vi ? "Bật thông báo trên trình duyệt này" : "Enable notifications on this browser"}
        </button>
      ) : null}

      {pushState === "blocked" ? (
        <div className="flex gap-2 rounded-md bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          <BellOff size={14} className="mt-0.5 shrink-0" />
          <p>{vi ? "Thông báo đã bị chặn. Hãy mở quyền thông báo trong cài đặt của trình duyệt; ứng dụng sẽ không hỏi lại." : "Notifications are blocked. Enable them in your browser settings; the app will not prompt again."}</p>
        </div>
      ) : null}

      {["unsupported", "unconfigured", "insecure"].includes(pushState) ? (
        <p className="rounded-md bg-slate-100 p-2.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {unavailableDescription(pushState, vi)}
        </p>
      ) : null}
      {error ? <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p> : null}
    </section>
  );
}

function PreferenceRow({ icon, label, description, checked, disabled, onChange }: { icon: React.ReactNode; label: string; description: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
      <span className="text-slate-500 dark:text-slate-400">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium text-slate-700 dark:text-slate-200">{label}</span>
        <span className="block text-[11px] text-slate-500 dark:text-slate-400">{description}</span>
      </span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-emerald-700 disabled:opacity-50" />
    </label>
  );
}

function pushDescription(state: string, vi: boolean) {
  if (state === "enabled") return vi ? "Đã kết nối trên trình duyệt này" : "Connected on this browser";
  if (state === "blocked") return vi ? "Bị chặn bởi trình duyệt" : "Blocked by browser";
  if (state === "loading") return vi ? "Đang kết nối…" : "Connecting…";
  return vi ? "Nhắc công việc, sự kiện, thói quen và đăng ký" : "Task, event, habit, and subscription reminders";
}

function unavailableDescription(state: string, vi: boolean) {
  if (state === "insecure") return vi ? "Thông báo đẩy cần HTTPS." : "Push notifications require HTTPS.";
  if (state === "unconfigured") return vi ? "Firebase chưa được cấu hình cho môi trường này." : "Firebase is not configured for this environment.";
  return vi ? "Trình duyệt này không hỗ trợ thông báo đẩy." : "This browser does not support push notifications.";
}
