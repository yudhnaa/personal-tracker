import { useState, type FormEvent } from "react";
import { TextField } from "../../components/form-controls";
import { Modal } from "../../components/modal";
import { useLocale } from "../../components/locale-provider";
import { messages } from "../../lib/i18n";
import type { EmbeddedModule } from "../../lib/settings";
import { normalizeUrl } from "../../lib/url";

export type EmbeddedDraft = Pick<EmbeddedModule, "title" | "url">;

export function EmbeddedDialog({ module, onClose, onSave }: {
	module?: EmbeddedModule;
	onClose: () => void;
	onSave: (draft: EmbeddedDraft) => Promise<void>;
}) {
	const t = messages[useLocale()].features.embedded;
	const [title, setTitle] = useState(module?.title ?? "");
	const [url, setUrl] = useState(module?.url ?? "");
	const [error, setError] = useState("");
	const [saving, setSaving] = useState(false);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (saving) return;
		let parsed: URL;
		try {
			const input = url.trim();
			if (/^[a-z][a-z\d+.-]*:\/\//i.test(input) && !/^https?:\/\//i.test(input)) {
				throw new Error("Invalid URL scheme");
			}
			parsed = new URL(normalizeUrl(input));
			if (!parsed.hostname || !["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.href.length > 2048) {
				throw new Error("Invalid URL");
			}
		} catch {
			setError(t.invalidUrl);
			return;
		}
		const name = title.trim() || parsed.hostname;
		if (name.length > 120) {
			setError(t.invalidTitle);
			return;
		}
		setSaving(true);
		setError("");
		try {
			await onSave({ title: name, url: parsed.href });
		} catch {
			setError(t.saveError);
		} finally {
			setSaving(false);
		}
	}

	return (
		<Modal open title={module ? t.edit : t.add} onClose={() => { if (!saving) onClose(); }}>
			<form onSubmit={submit} className="space-y-4">
				<label className="block space-y-1.5 text-xs font-medium">
					<span>{t.name}</span>
					<TextField disabled={saving} autoFocus value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder={t.namePlaceholder} className="dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700" />
				</label>
				<label className="block space-y-1.5 text-xs font-medium">
					<span>{t.url}</span>
					<TextField disabled={saving} value={url} onChange={(event) => { setUrl(event.target.value); setError(""); }} required maxLength={2048} placeholder="https://example.com" inputMode="url" className="dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700" />
				</label>
				{error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
				<div className="flex justify-end gap-2 pt-2">
					<button type="button" disabled={saving} onClick={onClose} className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium">{t.cancel}</button>
					<button type="submit" disabled={saving} className="rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-xs font-semibold">{saving ? t.saving : t.save}</button>
				</div>
			</form>
		</Modal>
	);
}
