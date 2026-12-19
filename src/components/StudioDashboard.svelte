<script lang="ts">
import { onMount, tick, untrack } from "svelte";
import {
	displayEntryTitle,
	formatDate,
	formatDateTime,
	formatDiaryDate,
	matchesDiarySearch,
	normalizeSearchQuery,
	splitSearchTerms,
} from "@/lib/format";
import { getDictionary, type Locale } from "@/lib/i18n";
import { isDarkColor } from "@/lib/palette";

type DeskFolder = {
	id: number;
	name: string;
};

type DeskEntry = {
	public_id: string;
	title: string;
	excerpt: string;
	diary_date: string;
	weather: string;
	folder_id: number | null;
	search_text: string;
	word_count: number;
	paper_color: string;
	status: "published" | "private";
	created_at: string;
	updated_at: string;
};

type Props = {
	entries: DeskEntry[];
	folders?: DeskFolder[];
	user: { username: string };
	locale?: Locale;
};

type FolderFilter = "all" | "uncategorized" | number;
type FolderFormMode = "create" | "rename";
const FOLDER_TONES = ["yellow", "green", "pink", "sky", "violet", "orange"];

let { entries: initialEntries = [], folders: initialFolders = [], user, locale = "zh" }: Props =
	$props();
const dict = $derived(getDictionary(locale));
const t = $derived(dict.dashboard);
const common = $derived(dict.common);

let items = $state<DeskEntry[]>(untrack(() => initialEntries.map((entry) => ({ ...entry }))));
let folders = $state<DeskFolder[]>(untrack(() => initialFolders.map((folder) => ({ ...folder }))));
let pendingDelete = $state<string | null>(null);
let deletingId = $state<string | null>(null);
let loggingOut = $state(false);
let message = $state<{ kind: "success" | "error"; text: string } | null>(null);
let ready = $state(false);

let activeFolder = $state<FolderFilter>("all");
let searchQuery = $state("");
let folderFormMode = $state<FolderFormMode | null>(null);
let folderFormId = $state<number | null>(null);
let folderNameInput = $state("");
let folderBusy = $state(false);
let pendingDeleteFolderId = $state<number | null>(null);
let folderInputEl = $state<HTMLInputElement>();
let searchInputEl = $state<HTMLInputElement>();

function entryWord(count: number): string {
	return count === 1 ? common.entrySingular : common.entryPlural;
}

function wordWord(count: number): string {
	return count === 1 ? common.wordSingular : common.wordPlural;
}

let folderCounts = $derived.by(() => {
	const counts = new Map<number, number>();
	for (const entry of items) {
		if (entry.folder_id === null) continue;
		counts.set(entry.folder_id, (counts.get(entry.folder_id) ?? 0) + 1);
	}
	return counts;
});
let uncategorizedCount = $derived(items.filter((entry) => entry.folder_id === null).length);

let normalizedQuery = $derived(normalizeSearchQuery(searchQuery));
let queryTerms = $derived(splitSearchTerms(searchQuery));

let folderFilteredItems = $derived.by(() => {
	if (activeFolder === "all") return items;
	if (activeFolder === "uncategorized") return items.filter((entry) => entry.folder_id === null);
	return items.filter((entry) => entry.folder_id === activeFolder);
});

let visibleItems = $derived.by(() => {
	if (!queryTerms.length) return folderFilteredItems;
	return folderFilteredItems.filter((entry) =>
		matchesDiarySearch(entry.search_text, normalizedQuery),
	);
});

let activeFolderName = $derived.by(() => {
	if (activeFolder === "all") return t.allEntries;
	if (activeFolder === "uncategorized") return common.uncategorized;
	return folders.find((folder) => folder.id === activeFolder)?.name ?? t.allEntries;
});

let searchStatusText = $derived.by(() => {
	if (!normalizedQuery) return "";
	return t.searchStatus
		.replace("{folder}", activeFolderName)
		.replace("{count}", String(visibleItems.length))
		.replace("{unit}", entryWord(visibleItems.length))
		.replace("{terms}", queryTerms.join(common.listSeparator));
});

let listSummary = $derived.by(() => {
	if (normalizedQuery) {
		return t.searchResults
			.replace("{count}", String(visibleItems.length))
			.replace("{unit}", entryWord(visibleItems.length));
	}
	if (activeFolder === "all") {
		return t.allSummary
			.replace("{count}", String(items.length))
			.replace("{unit}", entryWord(items.length));
	}
	return t.folderSummary
		.replace("{count}", String(folderFilteredItems.length))
		.replace("{unit}", entryWord(folderFilteredItems.length));
});

let newEntryHref = $derived(
	activeFolder === "all" || activeFolder === "uncategorized"
		? "/studio/new"
		: `/studio/new?folder=${activeFolder}`,
);
let pendingDeleteFolder = $derived(
	folders.find((folder) => folder.id === pendingDeleteFolderId) ?? null,
);

onMount(() => {
	ready = true;
});

function folderName(folderId: number | null): string {
	if (folderId === null) return common.uncategorized;
	return folders.find((folder) => folder.id === folderId)?.name ?? common.uncategorized;
}

function viewFolderAria(name: string, count: number): string {
	return t.viewFolderAria
		.replace("{name}", name)
		.replace("{count}", String(count))
		.replace("{unit}", entryWord(count));
}

function viewUncategorizedAria(count: number): string {
	return t.viewUncategorizedAria
		.replace("{count}", String(count))
		.replace("{unit}", entryWord(count));
}

function deleteFolderConfirmText(folder: DeskFolder): string {
	const count = folderCounts.get(folder.id) ?? 0;
	return t.deleteFolderConfirm
		.replace("{name}", folder.name)
		.replace("{count}", String(count))
		.replace("{unit}", entryWord(count));
}

function selectFolder(filter: FolderFilter) {
	pendingDelete = null;
	if (filter !== "all" && activeFolder === filter) activeFolder = "all";
	else activeFolder = filter;
}

async function clearSearch() {
	searchQuery = "";
	await tick();
	searchInputEl?.focus();
}

async function openCreateFolder() {
	if (folderBusy) return;
	pendingDeleteFolderId = null;
	folderFormMode = "create";
	folderFormId = null;
	folderNameInput = "";
	await tick();
	folderInputEl?.focus();
}

async function openRenameFolder(folder: DeskFolder) {
	if (folderBusy) return;
	pendingDeleteFolderId = null;
	folderFormMode = "rename";
	folderFormId = folder.id;
	folderNameInput = folder.name;
	await tick();
	folderInputEl?.focus();
	folderInputEl?.select();
}

function closeFolderForm() {
	if (folderBusy) return;
	folderFormMode = null;
	folderFormId = null;
	folderNameInput = "";
}

async function submitFolderForm(event: SubmitEvent) {
	event.preventDefault();
	if (folderBusy || !folderFormMode) return;
	const name = folderNameInput.trim();
	if (!name) {
		message = { kind: "error", text: t.folderNameRequired };
		folderInputEl?.focus();
		return;
	}
	const isRename = folderFormMode === "rename" && folderFormId !== null;
	folderBusy = true;
	message = null;
	try {
		const response = await fetch(isRename ? `/api/folders/${folderFormId}` : "/api/folders", {
			method: isRename ? "PUT" : "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ name }),
		});
		const data = await response.json().catch(() => null);
		if (response.status === 401) {
			window.location.href = "/login?next=/studio";
			return;
		}
		if (!response.ok || !data?.ok) {
			throw new Error(data?.error ?? t.folderSaveError);
		}
		const saved = data.folder as DeskFolder;
		if (isRename) {
			folders = folders.map((folder) =>
				folder.id === saved.id ? { ...folder, name: saved.name } : folder,
			);
			message = { kind: "success", text: t.renameSuccess.replace("{name}", saved.name) };
		} else {
			folders = [...folders, { id: saved.id, name: saved.name }];
			activeFolder = saved.id;
			message = { kind: "success", text: t.createSuccess.replace("{name}", saved.name) };
		}
		folderFormMode = null;
		folderFormId = null;
		folderNameInput = "";
	} catch (error) {
		message = {
			kind: "error",
			text: error instanceof Error ? error.message : t.folderSaveError,
		};
	} finally {
		folderBusy = false;
	}
}

function requestDeleteFolder(folder: DeskFolder) {
	if (folderBusy) return;
	folderFormMode = null;
	folderFormId = null;
	folderNameInput = "";
	pendingDeleteFolderId = folder.id;
	message = null;
}

function cancelDeleteFolder() {
	if (folderBusy) return;
	pendingDeleteFolderId = null;
}

async function confirmDeleteFolder(folderId: number) {
	if (folderBusy) return;
	folderBusy = true;
	message = null;
	try {
		const response = await fetch(`/api/folders/${folderId}`, { method: "DELETE" });
		const data = await response.json().catch(() => null);
		if (response.status === 401) {
			window.location.href = "/login?next=/studio";
			return;
		}
		if (!response.ok || !data?.ok) {
			throw new Error(data?.error ?? t.deleteFolderError);
		}
		folders = folders.filter((folder) => folder.id !== folderId);
		items = items.map((entry) =>
			entry.folder_id === folderId ? { ...entry, folder_id: null } : entry,
		);
		if (activeFolder === folderId) activeFolder = "all";
		pendingDeleteFolderId = null;
		message = { kind: "success", text: t.deleteFolderSuccess };
	} catch (error) {
		message = {
			kind: "error",
			text: error instanceof Error ? error.message : t.deleteFolderError,
		};
	} finally {
		folderBusy = false;
	}
}

async function confirmDelete(publicId: string) {
	if (deletingId) return;
	deletingId = publicId;
	message = null;
	try {
		const response = await fetch(`/api/entries/${encodeURIComponent(publicId)}`, {
			method: "DELETE",
		});
		const data = await response.json().catch(() => null);
		if (response.status === 401) {
			window.location.href = "/login?next=/studio";
			return;
		}
		if (!response.ok || !data?.ok) {
			throw new Error(data?.error ?? t.deleteEntryError);
		}
		items = items.filter((entry) => entry.public_id !== publicId);
		pendingDelete = null;
		message = { kind: "success", text: t.deleteEntrySuccess };
	} catch (error) {
		message = {
			kind: "error",
			text: error instanceof Error ? error.message : t.deleteEntryError,
		};
	} finally {
		deletingId = null;
	}
}

async function logout() {
	if (loggingOut) return;
	loggingOut = true;
	try {
		await fetch("/api/auth/logout", { method: "POST" });
		window.location.href = "/";
	} catch {
		message = { kind: "error", text: t.logoutError };
		loggingOut = false;
	}
}
</script>

<div class="studio-shell" data-ready={ready}>
	<section class="studio-hero">
		<div class="studio-hero__copy">
			<span class="eyebrow"><span class="eyebrow__dot"></span> {t.eyebrow}</span>
			<h1>
				{t.greeting.replace("{name}", user.username)}<br />
				<span class="studio-hero__accent">{t.accent}</span>
			</h1>
			<p>{t.heroText}</p>
		</div>
		<div class="studio-hero__actions">
			<a class="btn btn--primary btn--big" href={newEntryHref}>
				<span class="btn__plus" aria-hidden="true">＋</span> {t.newEntry}
			</a>
			<a class="btn btn--ghost" href="/studio/account">{t.accountSettings} <span aria-hidden="true">⚿</span></a>
			<a class="btn btn--ghost" href="/" target="_blank" rel="noopener">{t.openDiary}</a>
			<button class="btn btn--ghost" type="button" onclick={logout} disabled={loggingOut}>
				{loggingOut ? t.loggingOut : t.logout}
			</button>
		</div>
	</section>

	<section class="studio-folders" aria-label={t.foldersAria}>
		<div class="studio-folders__head">
			<div>
				<h2>{t.foldersTitle}</h2>
				<p>{t.foldersDesc}</p>
			</div>
			<button
				type="button"
				class="folder-all-btn"
				class:folder-all-btn--active={activeFolder === "all"}
				aria-pressed={activeFolder === "all"}
				onclick={() => selectFolder("all")}
			>
				{t.allEntries} <strong>{items.length}</strong>
			</button>
		</div>

		<div class="folder-grid">
			{#each folders as folder, index (folder.id)}
				{@const count = folderCounts.get(folder.id) ?? 0}
				<article
					class={`folder-card folder-card--${FOLDER_TONES[index % FOLDER_TONES.length]}`}
					class:folder-card--active={activeFolder === folder.id}
				>
					<button
						type="button"
						class="folder-card__main"
						aria-pressed={activeFolder === folder.id}
						aria-label={viewFolderAria(folder.name, count)}
						onclick={() => selectFolder(folder.id)}
					>
						<span class="folder-card__icon" aria-hidden="true">
							<svg viewBox="0 0 24 20" width="27" height="23">
								<path d="M1 3.5h8.2l2.1 2.6H23v11.4H1z" fill="currentColor"></path>
								<path
									d="M1 3.5h8.2l2.1 2.6H23"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linejoin="round"></path>
							</svg>
						</span>
						<span class="folder-card__copy">
							<strong class="folder-card__name">{folder.name}</strong>
							<span class="folder-card__count">{count} {entryWord(count)}</span>
						</span>
					</button>
					<div class="folder-card__actions">
						<button
							type="button"
							class="folder-card__action"
							title={t.renameTitle}
							aria-label={t.renameAria.replace("{name}", folder.name)}
							onclick={() => openRenameFolder(folder)}>✎</button
						>
						<button
							type="button"
							class="folder-card__action"
							title={t.deleteTitle}
							aria-label={t.deleteAria.replace("{name}", folder.name)}
							onclick={() => requestDeleteFolder(folder)}>×</button
						>
					</div>
				</article>
			{/each}

			<article
				class="folder-card folder-card--uncategorized"
				class:folder-card--active={activeFolder === "uncategorized"}
			>
				<button
					type="button"
					class="folder-card__main"
					aria-pressed={activeFolder === "uncategorized"}
					aria-label={viewUncategorizedAria(uncategorizedCount)}
					onclick={() => selectFolder("uncategorized")}
				>
					<span class="folder-card__icon" aria-hidden="true">
						<svg viewBox="0 0 24 20" width="27" height="23">
							<path d="M1 3.5h8.2l2.1 2.6H23v11.4H1z" fill="currentColor"></path>
							<path
								d="M1 3.5h8.2l2.1 2.6H23"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linejoin="round"></path>
						</svg>
					</span>
					<span class="folder-card__copy">
						<strong class="folder-card__name">{common.uncategorized}</strong>
						<span class="folder-card__count">{uncategorizedCount} {entryWord(uncategorizedCount)}</span>
					</span>
				</button>
			</article>

			<button type="button" class="folder-card folder-card--add" onclick={openCreateFolder}>
				<span class="folder-card__add-icon" aria-hidden="true">＋</span>
				<span class="folder-card__copy">
					<strong class="folder-card__name">{t.newFolder}</strong>
					<span class="folder-card__count">{t.newFolderHint}</span>
				</span>
			</button>
		</div>

		{#if folderFormMode}
			<form class="folder-form" onsubmit={submitFolderForm}>
				<label class="folder-form__label" for="folder-name-input">
					{folderFormMode === "rename" ? t.folderFormRename : t.folderFormCreate}
				</label>
				<input
					id="folder-name-input"
					bind:this={folderInputEl}
					class="folder-form__input"
					type="text"
					maxlength="24"
					autocomplete="off"
					placeholder={t.folderPlaceholder}
					bind:value={folderNameInput}
					disabled={folderBusy}
				/>
				<div class="folder-form__actions">
					<button class="btn btn--small btn--primary" type="submit" disabled={folderBusy}>
						{folderBusy
							? common.saving
							: folderFormMode === "rename"
								? t.saveName
								: t.createFolder}
					</button>
					<button
						class="btn btn--small btn--ghost"
						type="button"
						onclick={closeFolderForm}
						disabled={folderBusy}>{common.cancel}</button
					>
				</div>
			</form>
		{/if}

		{#if pendingDeleteFolder}
			<div class="folder-delete-confirm" role="alertdialog" aria-label={t.deleteFolderConfirmAria}>
				<span>{deleteFolderConfirmText(pendingDeleteFolder)}</span>
				<div class="folder-delete-confirm__actions">
					<button
						class="btn btn--small btn--danger"
						type="button"
						disabled={folderBusy}
						onclick={() => confirmDeleteFolder(pendingDeleteFolder.id)}
					>
						{folderBusy ? common.deleting : t.confirmDeleteFolder}
					</button>
					<button
						class="btn btn--small btn--ghost"
						type="button"
						disabled={folderBusy}
						onclick={cancelDeleteFolder}>{t.cancel}</button
					>
				</div>
			</div>
		{/if}
	</section>

	<section class="diary-search-wrap" aria-label={t.searchAria}>
		<div class="diary-search">
			<span class="diary-search__icon" aria-hidden="true">
				<svg viewBox="0 0 20 20" width="18" height="18">
					<circle cx="8.5" cy="8.5" r="5.8" fill="none" stroke="currentColor" stroke-width="2.2"
					></circle>
					<path d="M13 13l5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"
					></path>
				</svg>
			</span>
			<input
				bind:this={searchInputEl}
				class="diary-search__input"
				type="search"
				placeholder={t.searchPlaceholder}
				aria-label={t.searchInputAria}
				autocomplete="off"
				spellcheck="false"
				bind:value={searchQuery}
			/>
			{#if searchQuery}
				<button
					type="button"
					class="diary-search__clear"
					aria-label={t.clearSearch}
					title={t.clearSearch}
					onclick={clearSearch}>×</button
				>
			{/if}
		</div>
		{#if normalizedQuery}
			<p class="diary-search__status" role="status">{searchStatusText}</p>
		{:else}
			<p class="diary-search__hint">
				{t.searchHintBefore}<code>{t.searchExample}</code>{t.searchHintAfter}
			</p>
		{/if}
	</section>

	{#if message}
		<p class="toast" class:toast--error={message.kind === "error"} role="status">{message.text}</p>
	{/if}

	<section class="studio-entries">
		<div class="studio-section-head">
			<h2>{activeFolder === "all" ? t.myEntries : activeFolderName}</h2>
			<span>{listSummary}</span>
		</div>

		{#if visibleItems.length === 0}
			<div class="empty-state">
				{#if normalizedQuery}
					<div class="empty-state__face" aria-hidden="true">:|</div>
					<h3>{t.noSearchTitle}</h3>
					<p>{t.noSearchText.replace("{folder}", activeFolderName)}</p>
					<button class="btn btn--primary" type="button" onclick={clearSearch}>{t.clearSearchButton}</button>
				{:else if items.length === 0 && activeFolder === "all"}
					<div class="empty-state__face" aria-hidden="true">:)</div>
					<h3>{t.emptyAllTitle}</h3>
					<p>{t.emptyAllText}</p>
					<a class="btn btn--primary" href="/studio/new">{t.emptyAllCta} <span aria-hidden="true">→</span></a>
				{:else}
					<div class="empty-state__face" aria-hidden="true">:|</div>
					<h3>{activeFolder === "uncategorized" ? t.emptyUncategorizedTitle : t.emptyFolderTitle}</h3>
					<p>{activeFolder === "uncategorized" ? t.emptyUncategorizedText : t.emptyFolderText}</p>
					<a class="btn btn--primary" href={newEntryHref}>
						{activeFolder === "uncategorized" ? t.emptyUncategorizedCta : t.emptyFolderCta}
						<span aria-hidden="true">→</span>
					</a>
				{/if}
			</div>
		{:else}
			<div class="desk-list">
				{#each visibleItems as entry, index (entry.public_id)}
					<article
						class="desk-item"
						style={`--paper:${entry.paper_color}; --paper-ink:${isDarkColor(entry.paper_color) ? "#fffdf5" : "#1b1b1b"};`}
					>
						<div
							class="desk-item__index"
							data-entry-label={t.entryLabel}
							aria-hidden="true">{String(index + 1).padStart(2, "0")}</div
						>
						<div class="desk-item__body">
							<div class="desk-item__top">
								<span class="status-pill" class:status-pill--private={entry.status === "private"}>
									{entry.status === "private" ? t.privatePill : t.publicPill}
								</span>
								<span class="desk-folder-tag">
									<svg viewBox="0 0 24 20" width="14" height="12" aria-hidden="true">
										<path d="M1 3.5h8.2l2.1 2.6H23v11.4H1z" fill="currentColor"></path>
									</svg>
									{folderName(entry.folder_id)}
								</span>
								{#if entry.diary_date || entry.weather}
									<span class="desk-item__date desk-item__date--diary">
										{entry.diary_date ? formatDiaryDate(entry.diary_date, locale) : ""}{entry.diary_date && entry.weather
											? " · "
											: ""}{entry.weather || ""}
									</span>
								{:else}
									<span class="desk-item__date">{t.writtenPrefix} {formatDate(entry.created_at, "short", locale)}</span>
								{/if}
								<span class="desk-item__date">{t.updatedPrefix} {formatDateTime(entry.updated_at, locale)}</span>
							</div>
							<h3>
								<a href={`/studio/edit/${entry.public_id}`}>{displayEntryTitle(entry.title, entry.excerpt, locale)}</a>
							</h3>
							<p>{entry.excerpt || t.untitledExcerpt}</p>
							<div class="desk-item__meta">
								<span>{entry.word_count} {wordWord(entry.word_count)}</span>
								<span class="meta-dot" aria-hidden="true">·</span>
								<span class="paper-dot" style={`background:${entry.paper_color}`} aria-hidden="true"></span>
								<span>{t.paperLabel} {entry.paper_color.toUpperCase()}</span>
							</div>
						</div>
						<div class="desk-item__actions">
							<a class="btn btn--small btn--primary" href={`/studio/edit/${entry.public_id}`}>{t.edit}</a>
							{#if entry.status === "published"}
								<a
									class="btn btn--small btn--ghost"
									href={`/diary/${entry.public_id}`}
									target="_blank"
									rel="noopener">{t.view}</a
								>
							{/if}
							{#if pendingDelete === entry.public_id}
								<div class="delete-confirm" role="alertdialog" aria-label={t.deleteConfirmAria}>
									<span>{t.deleteConfirmText}</span>
									<button
										class="btn btn--tiny btn--danger"
										type="button"
										disabled={deletingId === entry.public_id}
										onclick={() => confirmDelete(entry.public_id)}
									>
										{deletingId === entry.public_id ? t.deleting : t.delete}
									</button>
									<button
										class="btn btn--tiny btn--ghost"
										type="button"
										disabled={deletingId === entry.public_id}
										onclick={() => (pendingDelete = null)}>{t.cancel}</button
									>
								</div>
							{:else}
								<button
									class="btn btn--small btn--ghost btn--danger-ghost"
									type="button"
									onclick={() => (pendingDelete = entry.public_id)}>{t.delete}</button
								>
							{/if}
						</div>
					</article>
				{/each}
			</div>
		{/if}
	</section>
</div>
