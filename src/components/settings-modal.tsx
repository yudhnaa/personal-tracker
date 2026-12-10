import { Moon, Sun } from "lucide-react";
import { AccountTimeZoneSettings } from "./account-time-zone-settings";
import { LanguageSwitcher } from "./language-switcher";
import type { Settings } from "../lib/settings";
import { TextField } from "./form-controls";
import { Modal } from "./modal";
import { messages, type Locale } from "@/lib/i18n";
import { GoogleCalendarSettingsPanel } from "@/features/google-calendar/google-calendar-settings-panel";
import type { UseGoogleCalendarResult } from "@/features/google-calendar/use-google-calendar";
import { NotificationSettingsPanel } from "@/features/notifications/notification-settings-panel";
import type { useNotifications } from "@/features/notifications/use-notifications";

type SettingsModalProps = {
	open: boolean;
	settings: Settings;
	onClose: () => void;
	onUpdate: (patch: Partial<Settings>) => void;
	locale: Locale;
	onLocaleChange: (l: Locale) => void;
	googleCalendar: UseGoogleCalendarResult;
	notifications: ReturnType<typeof useNotifications>;
	saveError: string | null;
};

export function SettingsModal({
	open,
	settings,
	onClose,
	onUpdate,
	locale,
	onLocaleChange,
	googleCalendar,
	notifications,
	saveError,
}: SettingsModalProps) {
	const t = messages[locale].components.settings;

	const vi = locale === "vi";
	const hasSaveError = Boolean(saveError || notifications.error);
	return (
		<Modal
			open={open}
			title={t.title}
			onClose={onClose}
			className="settings-dialog"
			overlayClassName="settings-overlay"
			footer={
				<footer className="settings-footer">
					{hasSaveError || notifications.saving ? <p className="settings-save-status" role="status">
						{hasSaveError ? (vi ? "Không thể lưu một số thay đổi" : "Some changes could not be saved") : (vi ? "Đang lưu…" : "Saving…")}
					</p> : null}
					<button type="button" className="settings-done" onClick={onClose}>{vi ? "Xong" : "Done"}</button>
				</footer>
			}
		>
			<div className="settings-body">
				{saveError ? <p role="alert" className="settings-error">
					{vi ? "Không thể lưu cài đặt: " : "Could not save settings: "}{saveError}
				</p> : null}
				<section aria-label={vi ? "Chung" : "General"}>
					<AccountTimeZoneSettings locale={locale} />
					<div className="settings-preference">
						<label htmlFor="settings-board-name" className="settings-label">{vi ? "Tên bảng" : "Board name"}</label>
						<TextField id="settings-board-name" className="settings-control" value={settings.boardTitle} placeholder={t.boardTitlePlaceholder} onChange={(event) => onUpdate({ boardTitle: event.target.value })} />
					</div>
					<div className="settings-preference">
						<span id="settings-appearance-label" className="settings-label">{t.appearance}</span>
						<div className="settings-theme-control" role="group" aria-labelledby="settings-appearance-label">
							<ThemeOption active={settings.theme === "light"} icon={<Sun size={16} aria-hidden="true" />} label={t.light} onClick={() => onUpdate({ theme: "light" })} />
							<ThemeOption active={settings.theme === "dark"} icon={<Moon size={16} aria-hidden="true" />} label={t.dark} onClick={() => onUpdate({ theme: "dark" })} />
						</div>
					</div>
					<div className="settings-preference">
						<label htmlFor="settings-language" className="settings-label">{t.language}</label>
						<LanguageSwitcher id="settings-language" variant="select" locale={locale} onChange={onLocaleChange} />
					</div>
				</section>
				<section className="settings-connections" aria-label={vi ? "Kết nối và nhắc nhở" : "Connections and reminders"}>
					<GoogleCalendarSettingsPanel calendar={googleCalendar} locale={locale} />
					<NotificationSettingsPanel notifications={notifications} />
				</section>

			</div>
		</Modal>
	);
}

function ThemeOption({
	active,
	icon,
	label,
	onClick,
}: {
	active: boolean;
	icon: React.ReactNode;
	label: string;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={active}
			className="settings-theme-button"
		>
			{icon}
			{label}
		</button>
	);
}
