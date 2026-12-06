export type PushEnvironment = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  standalone: boolean;
  hasPushApi: boolean;
};

/** Platform detection only explains missing APIs; available push APIs take precedence. */
export function homeScreenInstallRequired(environment: PushEnvironment): boolean {
  const appleMobile = /iPhone|iPad|iPod/.test(environment.userAgent)
    || (environment.platform === "MacIntel" && environment.maxTouchPoints > 1);
  return appleMobile && !environment.standalone && !environment.hasPushApi;
}

export function requiresHomeScreenInstallation(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return homeScreenInstallRequired({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: window.matchMedia?.("(display-mode: standalone)").matches === true
      || window.matchMedia?.("(display-mode: fullscreen)").matches === true
      || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    hasPushApi: "Notification" in window && "PushManager" in window && "serviceWorker" in navigator,
  });
}
