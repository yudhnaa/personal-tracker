import { useEffect, useRef, useState } from "react";
import { ensureNotifyPermission, notify, playChime } from "../../lib/notify";
import { messages } from "../../lib/i18n";
import { useLocale } from "../../components/locale-provider";
import { displaySeconds, remainingMilliseconds } from "./pomodoro-clock";

export type Phase = "focus" | "break";

export type Preset = {
  id: string;
  label: string;
  focus: number; // minutes
  break: number; // minutes
};

/** Countdown timer that auto-flips between focus and break phases. */
export function usePomodoro() {
  const locale = useLocale();
  const t = messages[locale].features.pomodoro;

  const presets: Preset[] = [
    { id: "classic", label: locale === "vi" ? "Cổ điển" : "Classic", focus: 25, break: 5 },
    { id: "deep", label: locale === "vi" ? "Chuyên sâu" : "Deep focus", focus: 50, break: 10 },
  ];

  const [presetId, setPresetId] = useState<string>("classic");
  const preset = presets.find((p) => p.id === presetId) ?? presets[0];

  const [phase, setPhase] = useState<Phase>("focus");
  const [secondsLeft, setSecondsLeft] = useState(preset.focus * 60);
  const [running, setRunning] = useState(false);
  const deadline = useRef<number | null>(null);
  const remainingMs = useRef(preset.focus * 60_000);

  const total = (phase === "focus" ? preset.focus : preset.break) * 60;

  useEffect(() => {
    if (!running) return;
    function syncClock() {
      if (deadline.current === null) return;
      remainingMs.current = remainingMilliseconds(deadline.current, Date.now());
      setSecondsLeft(displaySeconds(remainingMs.current));
    }
    const tick = window.setInterval(syncClock, 250);
    document.addEventListener("visibilitychange", syncClock);
    window.addEventListener("focus", syncClock);
    syncClock();
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", syncClock);
      window.removeEventListener("focus", syncClock);
    };
  }, [running]);

  // Phase rollover when the countdown hits zero — chime + system notification.
  useEffect(() => {
    if (secondsLeft > 0) return;
    const timeout = window.setTimeout(() => {
      deadline.current = null;
      setRunning(false);
      playChime();
      const next: Phase = phase === "focus" ? "break" : "focus";
      if (phase === "focus") {
        notify(t.notifyFocusEndTitle, t.notifyFocusEndBody(preset.break));
      } else {
        notify(t.notifyBreakEndTitle, t.notifyBreakEndBody(preset.focus));
      }
      setPhase(next);
      remainingMs.current = (next === "focus" ? preset.focus : preset.break) * 60_000;
      setSecondsLeft(displaySeconds(remainingMs.current));
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [phase, preset.break, preset.focus, secondsLeft, t]);

  function setDuration(seconds: number, keepRunning: boolean) {
    remainingMs.current = seconds * 1000;
    deadline.current = keepRunning ? Date.now() + remainingMs.current : null;
    setSecondsLeft(seconds);
  }

  function switchTo(next: Phase) {
    setPhase(next);
    setDuration((next === "focus" ? preset.focus : preset.break) * 60, running);
  }

  function selectPreset(next: Preset) {
    setPresetId(next.id);
    setRunning(false);
    setPhase("focus");
    setDuration(next.focus * 60, false);
  }

  function reset() {
    setRunning(false);
    setDuration(total, false);
  }

  function toggle() {
    ensureNotifyPermission();
    if (deadline.current !== null) {
      remainingMs.current = remainingMilliseconds(deadline.current, Date.now());
      deadline.current = null;
      setSecondsLeft(displaySeconds(remainingMs.current));
      setRunning(false);
    } else if (remainingMs.current > 0) {
      deadline.current = Date.now() + remainingMs.current;
      setRunning(true);
    }
  }

  return {
    preset,
    presets,
    phase,
    secondsLeft,
    total,
    running,
    progress: 1 - secondsLeft / total,
    toggle,
    reset,
    selectPreset,
    switchPhase: () => switchTo(phase === "focus" ? "break" : "focus"),
  };
}
