import { Pause, PictureInPicture2, Play, RotateCcw, SkipForward, Timer } from "lucide-react";
import { createPortal } from "react-dom";
import { BentoCard } from "../../components/bento-card";
import { Tooltip } from "../../components/ui/tooltip";
import { cn } from "../../lib/cn";
import { usePomodoro } from "./use-pomodoro";
import { messages } from "../../lib/i18n";
import { useLocale } from "../../components/locale-provider";
import { useDocumentPip } from "../../lib/use-document-pip";

/** Pomodoro timer with fixed 25/5 and 50/10 presets and a progress ring. */
export function PomodoroCard({
  className,
  editMode,
  onHide,
}: {
  className?: string;
  editMode?: boolean;
  onHide?: () => void;
}) {
  const p = usePomodoro();
  const mm = String(Math.floor(p.secondsLeft / 60)).padStart(2, "0");
  const ss = String(p.secondsLeft % 60).padStart(2, "0");
  const locale = useLocale();
  const t = messages[locale].features.pomodoro;
  const pip = useDocumentPip();

  return (
    <BentoCard
      icon={Timer}
      title={t.title}
      scrollBody={false}
      className={className}
      editMode={editMode}
      onHide={onHide}
      action={
        <div className="flex items-center gap-1">
        <button type="button" title={t.pip} aria-label={t.pip} disabled={!pip.supported} onClick={() => pip.pipWindow ? pip.close() : void pip.open(260, 180)} className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><PictureInPicture2 size={14} /></button>
        <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {p.presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={t.presetTooltip(preset.focus, preset.break)}
              onClick={() => p.selectPreset(preset)}
              className={cn(
                "px-2 py-0.5 rounded-[4px] transition-all text-[11px]",
                p.preset.id === preset.id
                  ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs font-semibold"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              )}
            >
              {preset.label}
            </button>
          ))}
        </div></div>
      }
    >
      {pip.pipWindow && createPortal(
        <div style={{ height: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
          <div style={{ fontSize: 12, opacity: 0.75 }}>{p.phase === "focus" ? t.stateFocus : t.stateBreak}</div>
          <div style={{ fontSize: 42, fontFamily: "ui-monospace,monospace", fontVariantNumeric: "tabular-nums" }}>{mm}:{ss}</div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={p.toggle} style={{ padding: "7px 14px", border: 0, borderRadius: 6, background: "#f8fafc", color: "#0f172a" }}>{p.running ? t.pause : t.start}</button>
            <button type="button" onClick={p.switchPhase} style={{ padding: "7px 10px", border: "1px solid #475569", borderRadius: 6, background: "transparent", color: "#f8fafc" }}>{t.skipTooltip}</button>
          </div>
        </div>, pip.pipWindow.document.body,
      )}
      <div className="flex min-h-full flex-col items-center justify-center py-1">
        {/* Circular Dial Countdown Area */}
        <div className="relative w-40 h-40 flex items-center justify-center my-1">
          <svg className="w-36 h-36 transform -rotate-90" viewBox="0 0 160 160">
            {/* Background Hairline Ring */}
            <circle cx="80" cy="80" fill="transparent" r="68" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="4" />
            {/* Active Progress Stroke */}
            <circle
              className={cn(
                "transition-all duration-1000 ease-linear",
                p.running
                  ? p.phase === "focus"
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-sky-600 dark:text-sky-400"
                  : "text-slate-400 dark:text-slate-500",
              )}
              cx="80"
              cy="80"
              fill="transparent"
              r="68"
              stroke="currentColor"
              strokeDasharray="427.26"
              strokeDashoffset={427.26 * (1 - p.progress)}
              strokeLinecap="round"
              strokeWidth="4"
            />
          </svg>
          {/* Center Digital Time Display */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[10px] uppercase tracking-widest font-semibold text-slate-400 dark:text-slate-500">
              {p.phase === "focus" ? t.stateFocus : t.stateBreak}
            </span>
            <span className="text-3xl font-semibold font-mono tracking-tight text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
              {mm}:{ss}
            </span>
          </div>
        </div>

        {/* Timer Controls */}
        <div className="flex items-center gap-2 mt-1">
          <button
            type="button"
            onClick={p.toggle}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0f172a] dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 rounded-md text-xs font-semibold shadow-xs min-w-[76px] justify-center transition-colors"
          >
            {p.running ? <Pause size={13} /> : <Play size={13} />}
            <span>{p.running ? t.pause : t.start}</span>
          </button>
          <Tooltip label={t.skipTooltip}>
            <button
              type="button"
              aria-label={t.skipTooltip}
              onClick={p.switchPhase}
              className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
            >
              <SkipForward size={14} />
            </button>
          </Tooltip>
          <Tooltip label={t.resetTooltip}>
            <button
              type="button"
              aria-label={t.resetTooltip}
              onClick={p.reset}
              className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
            >
              <RotateCcw size={14} />
            </button>
          </Tooltip>
        </div>

        <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-2.5 font-medium">
          {t.footer(p.preset.focus, p.preset.break)}
        </p>
      </div>
    </BentoCard>
  );
}
