"use client";

import { CalendarClock, ChevronRight, ExternalLink, RefreshCw, Unplug } from "lucide-react";
import { messages, type Locale } from "@/lib/i18n";
import type { UseGoogleCalendarResult } from "./use-google-calendar";

type GoogleCalendarSettingsPanelProps = {
  calendar: UseGoogleCalendarResult;
  locale: Locale;
};

export function GoogleCalendarSettingsPanel({
  calendar,
  locale,
}: GoogleCalendarSettingsPanelProps) {
  const t = messages[locale].components.settings.googleCalendar;
  const connections = calendar.connection.connections;

  return (
    <details className="settings-integration">
      <summary>
        <span className="settings-integration-symbol"><CalendarClock size={20} aria-hidden="true" /></span>
        <span className="settings-integration-copy">
          <span className="settings-integration-name">{t.title}</span>
          <span className="settings-calendar-meta">
            {calendar.error || connections.some((connection) => connection.reconnectRequired) ? (
              <span className="settings-integration-status">{t.reconnectPrompt}</span>
            ) : !connections.some((connection) => connection.connected) ? (
              <span className="settings-integration-status">{locale === "vi" ? "Chưa kết nối" : "Not connected"}</span>
            ) : null}
          {connections.length ? <button
            type="button"
            className="settings-add-account-button settings-add-account-in-heading"
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); calendar.connect(); }}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <ExternalLink size={14} aria-hidden="true" />
            {locale === "vi" ? "Kết nối" : "Connect"}
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path fill="#4285F4" d="M21.35 12.04c0-.71-.06-1.39-.18-2.04H12v3.87h5.24a4.48 4.48 0 0 1-1.94 2.95v2.45h3.13c1.83-1.69 2.92-4.18 2.92-7.23Z" />
              <path fill="#34A853" d="M12 21.5c2.62 0 4.82-.87 6.43-2.36l-3.13-2.45c-.87.58-1.98.93-3.3.93-2.54 0-4.69-1.72-5.46-4.03H3.3v2.52A9.5 9.5 0 0 0 12 21.5Z" />
              <path fill="#FBBC05" d="M6.54 13.59a5.7 5.7 0 0 1 0-3.18V7.89H3.3a9.5 9.5 0 0 0 0 8.22l3.24-2.52Z" />
              <path fill="#EA4335" d="M12 6.38c1.39 0 2.63.48 3.61 1.42l2.71-2.71C16.82 3.61 14.62 2.5 12 2.5a9.5 9.5 0 0 0-8.7 5.39l3.24 2.52C7.31 8.1 9.46 6.38 12 6.38Z" />
            </svg>
          </button> : null}
          </span>
        </span>
        <ChevronRight size={16} className="settings-chevron" aria-hidden="true" />
      </summary>
      <div className="settings-integration-body">
      {calendar.error ? (
        <p className="rounded-[var(--radius-inner)] bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/15 dark:text-red-200">
          {connections.some((connection) => connection.reconnectRequired) ? t.reconnectPrompt : calendar.error}
        </p>
      ) : null}

      {connections.length ? (
        <div className="space-y-3">
          {connections.map((connection) => {
            const accountCalendars = calendar.calendars.filter((item) => item.connectionId === connection.id);
            const healthy = connection.connected && !connection.reconnectRequired;
            return (
              <div key={connection.id} className="settings-calendar-account space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">
                      {connection.googleEmail || t.unknownAccount}
                    </p>
                  </div>
                  <div className="settings-account-actions">
                    {connection.reconnectRequired ? (
                      <button
                        type="button"
                        onClick={() => calendar.connect(connection.id)}
                        className="settings-primary-button"
                      >
                        <ExternalLink size={14} />
                        {t.reconnect}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void calendar.loadCalendars()}
                      className="settings-outline-button disabled:opacity-60"
                      disabled={calendar.calendarsLoading || !healthy}
                    >
                      <RefreshCw size={14} className={calendar.calendarsLoading ? "animate-spin" : ""} />
                      {t.refresh}
                    </button>
                    <button
                      type="button"
                      onClick={() => void calendar.disconnect(connection.id)}
                      className="settings-outline-button"
                    >
                      <Unplug size={14} />
                      {t.disconnect}
                    </button>
                  </div>
                </div>

                {healthy && accountCalendars.length ? (
                  <div className="max-h-44 space-y-1 overflow-y-auto">
                    {accountCalendars.map((item) => (
                      <label
                        key={`${item.connectionId}:${item.id}`}
                        className="settings-calendar-choice"
                      >
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={() => calendar.toggleCalendar(item.connectionId, item.id)}
                          className="h-4 w-4 accent-[var(--color-accent)]"
                        />
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: item.backgroundColor ?? "var(--color-accent)" }}
                        />
                        <span className="min-w-0 flex-1 truncate">{item.summary}</span>
                        {item.primary ? (
                          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-ink">
                            {t.primary}
                          </span>
                        ) : null}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-[var(--radius-inner)] bg-surface-sunken px-3 py-2 text-sm text-ink-faint">
                    {calendar.calendarsLoading ? t.loadingCalendars : t.noCalendars}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => calendar.connect()}
          className="settings-primary-button"
        >
          <ExternalLink size={16} />
          {t.connect}
        </button>
      )}
      </div>
    </details>
  );
}
