import { useCallback, useEffect, useState } from "react";

type DocumentPictureInPictureWindow = Window & { documentPictureInPicture?: { requestWindow(options?: { width?: number; height?: number }): Promise<Window> } };

/** Opens a same-origin document PiP window when the browser supports it. */
export function useDocumentPip() {
	const [pipWindow, setPipWindow] = useState<Window | null>(null);
	const open = useCallback(async (width: number, height: number) => {
		const api = (window as DocumentPictureInPictureWindow).documentPictureInPicture;
		if (!api) return false;
		try {
			const next = await api.requestWindow({ width, height });
			next.document.body.style.cssText = "margin:0;background:#0f172a;color:#f8fafc;font-family:system-ui,sans-serif";
			next.addEventListener("pagehide", () => setPipWindow(current => current === next ? null : current), { once: true });
			setPipWindow(next);
			return true;
		} catch {
			return false;
		}
	}, []);
	const close = useCallback(() => {
		pipWindow?.close();
		setPipWindow(null);
	}, [pipWindow]);
	useEffect(() => () => pipWindow?.close(), [pipWindow]);
	return { pipWindow, open, close, supported: typeof window !== "undefined" && Boolean((window as DocumentPictureInPictureWindow).documentPictureInPicture) };
}
