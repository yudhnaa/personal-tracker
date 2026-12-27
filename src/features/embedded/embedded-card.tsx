"use client";

import { createPortal } from "react-dom";
import { ExternalLink, Pencil, PictureInPicture2, X } from "lucide-react";
import { useLocale } from "../../components/locale-provider";
import { messages } from "../../lib/i18n";
import { BentoCard } from "../../components/bento-card";
import { useDocumentPip } from "../../lib/use-document-pip";
import type { EmbeddedModule } from "../../lib/settings";

export function EmbeddedCard({ module, editMode, onHide, onEdit, onRemove }: { module: EmbeddedModule; editMode: boolean; onHide: () => void; onEdit: () => void; onRemove: () => void }) {
	const pip = useDocumentPip();
	const t = messages[useLocale()].features.embedded;
	return <BentoCard icon={ExternalLink} title={module.title} scrollBody={false} className="h-full" editMode={editMode} onHide={onHide} action={
		<div className="flex items-center gap-1">
			<a href={module.url} target="_blank" rel="noopener noreferrer" title={t.open} aria-label={t.open} className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><ExternalLink size={14} /></a>
			<button type="button" title={t.pip} aria-label={t.pip} disabled={!pip.supported} onClick={() => pip.pipWindow ? pip.close() : void pip.open(720, 480)} className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><PictureInPicture2 size={14} /></button>
			<button type="button" title={t.edit} aria-label={t.edit} onClick={onEdit} className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><Pencil size={14} /></button>
			<button type="button" title={t.remove} aria-label={t.remove} onClick={onRemove} className="p-1.5 rounded text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={14} /></button>
		</div>
	}>
		{pip.pipWindow ? (
			<>
				<div className="flex h-full flex-col items-center justify-center gap-3 text-xs text-slate-500 dark:text-slate-400">
					<PictureInPicture2 size={24} />
					<p>{t.floating}</p>
					<button type="button" onClick={pip.close} className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5">{t.returnToDashboard}</button>
				</div>
				{createPortal(
					<iframe src={module.url} title={module.title} style={{ width: "100vw", height: "100vh", border: 0, background: "white", display: "block" }} referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" allow="fullscreen" />,
					pip.pipWindow.document.body,
				)}
			</>
		) : (
			<iframe src={module.url} title={module.title} className="h-full w-full rounded-md border-0 bg-white" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" allow="fullscreen" />
		)}
	</BentoCard>;
}
