import { BellOff, BellRing, ChevronRight, Loader2 } from "lucide-react";

import { useLocale } from "../../components/locale-provider";
import type { useNotifications } from "./use-notifications";

type Notifications = ReturnType<typeof useNotifications>;

export function NotificationSettingsPanel({ notifications }: { notifications: Notifications }) {
  const locale = useLocale();
  const vi = locale === "vi";
  const { preferences, pushState, error, saving } = notifications;

  return (
    <details className="settings-integration">
      <summary>
        <span className="settings-integration-symbol"><BellRing size={20} aria-hidden="true" /></span>
        <span className="settings-integration-copy">
          <span className="settings-integration-name">{vi ? "Thông báo" : "Notifications"}</span>
          <span className="settings-integration-status">{error ? (vi ? "Cần kiểm tra cài đặt" : "Check notification settings") : !preferences ? (vi ? "Đang tải…" : "Loading…") : vi ? `Email ${preferences.emailEnabled ? "bật" : "tắt"} · Đẩy ${preferences.pushEnabled ? "bật" : "tắt"}` : `Email ${preferences.emailEnabled ? "on" : "off"} · Push ${preferences.pushEnabled ? "on" : "off"}`}</span>
        </span>
        <ChevronRight size={16} className="settings-chevron" aria-hidden="true" />
      </summary>
      <div className="settings-integration-body">
      {!preferences ? (
        <p className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 size={13} className="animate-spin" /> {vi ? "Đang tải…" : "Loading…"}
        </p>
      ) : (
        <div className="space-y-2">
          <PreferenceRow
            label={vi ? "Email" : "Email"}
            description={vi ? "Nhắc gia hạn đăng ký" : "Subscription renewal reminders"}
            checked={preferences.emailEnabled}
            disabled={saving}
            onChange={(emailEnabled) => void notifications.updatePreferences({ emailEnabled })}
          />
          <PreferenceRow
            label={vi ? "Thông báo đẩy" : "Push notifications"}
            description={pushDescription(pushState, vi)}
            checked={preferences.pushEnabled}
            disabled={saving || pushState === "install-required" || pushState === "unsupported" || pushState === "unconfigured" || pushState === "insecure"}
            onChange={(pushEnabled) => {
              if (pushEnabled && pushState !== "enabled") void notifications.enablePush();
              else void notifications.updatePreferences({ pushEnabled });
            }}
          />
        </div>
      )}

      {pushState === "install-required" ? (
        <div className="rounded-md border border-line bg-surface-muted px-3 py-2.5 text-xs text-ink-soft" role="note">
          <p className="font-semibold text-ink">{vi ? "Bật thông báo trên iPhone / iPad" : "Enable notifications on iPhone / iPad"}</p>
          <ol className="mt-2 list-decimal space-y-1 pl-4">
            <li>{vi ? "Mở Personal Tracker bằng Safari, rồi bấm Chia sẻ." : "Open Personal Tracker in Safari, then tap Share."}</li>
            <li>{vi ? "Chọn Thêm vào Màn hình chính. Bật Mở dưới dạng ứng dụng web nếu có tùy chọn này." : "Choose Add to Home Screen. Turn on Open as Web App if shown."}</li>
            <li>{vi ? "Mở app từ icon mới. Vào Cài đặt → Thông báo, bật Thông báo đẩy rồi chọn Cho phép." : "Open the new app icon. Go to Settings → Notifications, enable Push notifications, then choose Allow."}</li>
          </ol>
          <p className="mt-2">{vi ? "Yêu cầu iOS / iPadOS 16.4 trở lên và kết nối HTTPS." : "Requires iOS / iPadOS 16.4 or later and HTTPS."}</p>
        </div>
      ) : null}

      {pushState === "blocked" ? (
        <div className="flex gap-2 rounded-md bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          <BellOff size={14} className="mt-0.5 shrink-0" />
          <p>{vi ? "Thông báo đã bị chặn. Hãy mở quyền thông báo trong cài đặt thiết bị hoặc trình duyệt; ứng dụng sẽ không hỏi lại." : "Notifications are blocked. Enable them in your device or browser settings; the app will not prompt again."}</p>
        </div>
      ) : null}

      {["unsupported", "unconfigured", "insecure"].includes(pushState) ? (
        <p className="rounded-md bg-slate-100 p-2.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {unavailableDescription(pushState, vi)}
        </p>
      ) : null}
      {error ? <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p> : null}
      </div>
    </details>
  );
}

function PreferenceRow({ label, description, checked, disabled, onChange }: { label: string; description: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="settings-notification-row">
      <span className="min-w-0 flex-1">
        <span className="settings-notification-label">{label}</span>
        <span className="settings-helper block">{description}</span>
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="settings-switch" />
    </label>
  );
}

function pushDescription(state: string, vi: boolean) {
  if (state === "install-required") return vi ? "Cần mở app từ Màn hình chính" : "Open the app from your Home Screen";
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
