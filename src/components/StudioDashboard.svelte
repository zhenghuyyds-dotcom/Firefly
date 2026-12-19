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
};

type FolderFilter = "all" | "uncategorized" | number;
type FolderFormMode = "create" | "rename";
const FOLDER_TONES = ["yellow", "green", "pink", "sky", "violet", "orange"];

let { entries: initialEntries = [], folders: initialFolders = [], user }: Props = $props();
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
	if (activeFolder === "all") return "全部日记";
	if (activeFolder === "uncategorized") return "未分类";
	return folders.find((folder) => folder.id === activeFolder)?.name ?? "全部日记";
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
	if (folderId === null) return "未分类";
	return folders.find((folder) => folder.id === folderId)?.name ?? "未分类";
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
		message = { kind: "error", text: "请先填写文件夹名称。" };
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
			throw new Error(data?.error ?? "文件夹保存失败，请稍后再试。");
		}
		const saved = data.folder as DeskFolder;
		if (isRename) {
			folders = folders.map((folder) =>
				folder.id === saved.id ? { ...folder, name: saved.name } : folder,
			);
			message = { kind: "success", text: `文件夹已改名为「${saved.name}」。` };
		} else {
			folders = [...folders, { id: saved.id, name: saved.name }];
			activeFolder = saved.id;
			message = { kind: "success", text: `已创建文件夹「${saved.name}」。` };
		}
		folderFormMode = null;
		folderFormId = null;
		folderNameInput = "";
	} catch (error) {
		message = {
			kind: "error",
			text: error instanceof Error ? error.message : "文件夹保存失败，请稍后再试。",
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
			throw new Error(data?.error ?? "文件夹删除失败，请稍后再试。");
		}
		folders = folders.filter((folder) => folder.id !== folderId);
		items = items.map((entry) =>
			entry.folder_id === folderId ? { ...entry, folder_id: null } : entry,
		);
		if (activeFolder === folderId) activeFolder = "all";
		pendingDeleteFolderId = null;
		message = { kind: "success", text: "文件夹已删除，里面的日记已移到「未分类」。" };
	} catch (error) {
		message = {
			kind: "error",
			text: error instanceof Error ? error.message : "文件夹删除失败，请稍后再试。",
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
			throw new Error(data?.error ?? "删除失败，请稍后再试。");
		}
		items = items.filter((entry) => entry.public_id !== publicId);
		pendingDelete = null;
		message = { kind: "success", text: "这篇日记已经删除了。" };
	} catch (error) {
		message = {
			kind: "error",
			text: error instanceof Error ? error.message : "删除失败，请稍后再试。",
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
		message = { kind: "error", text: "退出登录失败，请检查网络后再试。" };
		loggingOut = false;
	}
}
</script>

<div class="studio-shell" data-ready={ready}>
	<section class="studio-hero">
		<div class="studio-hero__copy">
			<span class="eyebrow"><span class="eyebrow__dot"></span> PRIVATE DIARY · 私密日记</span>
			<h1>
				你好，{user.username}。<br />
				<span class="studio-hero__accent">今天想写点什么？</span>
			</h1>
			<p>这里没有阅读量、没有评论。只有你的日记、可以随意命名的文件夹，还有用 #标签 找回每一页的搜索框。</p>
		</div>
		<div class="studio-hero__actions">
			<a class="btn btn--primary btn--big" href={newEntryHref}>
				<span class="btn__plus" aria-hidden="true">＋</span> 写一篇新日记
			</a>
			<a class="btn btn--ghost" href="/studio/account">账号设置 <span aria-hidden="true">⚿</span></a>
			<a class="btn btn--ghost" href="/" target="_blank" rel="noopener">打开日记本 ↗</a>
			<button class="btn btn--ghost" type="button" onclick={logout} disabled={loggingOut}>
				{loggingOut ? "正在退出…" : "退出登录"}
			</button>
		</div>
	</section>

	<section class="studio-folders" aria-label="我的文件夹">
		<div class="studio-folders__head">
			<div>
				<h2>我的文件夹</h2>
				<p>点文件夹只看里面的日记，也可以新建、改名或删除。</p>
			</div>
			<button
				type="button"
				class="folder-all-btn"
				class:folder-all-btn--active={activeFolder === "all"}
				aria-pressed={activeFolder === "all"}
				onclick={() => selectFolder("all")}
			>
				全部日记 <strong>{items.length}</strong>
			</button>
		</div>

		<div class="folder-grid">
			{#each folders as folder, index (folder.id)}
				<article
					class={`folder-card folder-card--${FOLDER_TONES[index % FOLDER_TONES.length]}`}
					class:folder-card--active={activeFolder === folder.id}
				>
					<button
						type="button"
						class="folder-card__main"
						aria-pressed={activeFolder === folder.id}
						aria-label={`查看文件夹 ${folder.name}，${folderCounts.get(folder.id) ?? 0} 篇日记`}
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
							<span class="folder-card__count">{folderCounts.get(folder.id) ?? 0} 篇日记</span>
						</span>
					</button>
					<div class="folder-card__actions">
						<button
							type="button"
							class="folder-card__action"
							title="重命名文件夹"
							aria-label={`重命名文件夹 ${folder.name}`}
							onclick={() => openRenameFolder(folder)}>改</button
						>
						<button
							type="button"
							class="folder-card__action"
							title="删除文件夹"
							aria-label={`删除文件夹 ${folder.name}`}
							onclick={() => requestDeleteFolder(folder)}>删</button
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
					aria-label={`查看未分类，${uncategorizedCount} 篇日记`}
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
						<strong class="folder-card__name">未分类</strong>
						<span class="folder-card__count">{uncategorizedCount} 篇日记</span>
					</span>
				</button>
			</article>

			<button type="button" class="folder-card folder-card--add" onclick={openCreateFolder}>
				<span class="folder-card__add-icon" aria-hidden="true">＋</span>
				<span class="folder-card__copy">
					<strong class="folder-card__name">新建文件夹</strong>
					<span class="folder-card__count">给日记分分类</span>
				</span>
			</button>
		</div>

		{#if folderFormMode}
			<form class="folder-form" onsubmit={submitFolderForm}>
				<label class="folder-form__label" for="folder-name-input">
					{folderFormMode === "rename" ? "重命名文件夹" : "新文件夹名称"}
				</label>
				<input
					id="folder-name-input"
					bind:this={folderInputEl}
					class="folder-form__input"
					type="text"
					maxlength="24"
					autocomplete="off"
					placeholder="例如：游戏、工作、旅行"
					bind:value={folderNameInput}
					disabled={folderBusy}
				/>
				<div class="folder-form__actions">
					<button class="btn btn--small btn--primary" type="submit" disabled={folderBusy}>
						{folderBusy ? "保存中…" : folderFormMode === "rename" ? "保存名称" : "创建文件夹"}
					</button>
					<button
						class="btn btn--small btn--ghost"
						type="button"
						onclick={closeFolderForm}
						disabled={folderBusy}>取消</button
					>
				</div>
			</form>
		{/if}

		{#if pendingDeleteFolder}
			<div class="folder-delete-confirm" role="alertdialog" aria-label="确认删除文件夹">
				<span>
					删除文件夹「{pendingDeleteFolder.name}」？里面的 {folderCounts.get(pendingDeleteFolder.id) ?? 0}
					篇日记会移到「未分类」，日记内容不会丢失。
				</span>
				<div class="folder-delete-confirm__actions">
					<button
						class="btn btn--small btn--danger"
						type="button"
						disabled={folderBusy}
						onclick={() => confirmDeleteFolder(pendingDeleteFolder.id)}
					>
						{folderBusy ? "删除中…" : "确认删除"}
					</button>
					<button
						class="btn btn--small btn--ghost"
						type="button"
						disabled={folderBusy}
						onclick={cancelDeleteFolder}>取消</button
					>
				</div>
			</div>
		{/if}
	</section>

	<section class="diary-search-wrap" aria-label="搜索日记">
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
				placeholder="搜索日记或 #标签，例如 #游戏"
				aria-label="搜索日记，例如输入 #游戏"
				autocomplete="off"
				spellcheck="false"
				bind:value={searchQuery}
			/>
			{#if searchQuery}
				<button
					type="button"
					class="diary-search__clear"
					aria-label="清空搜索"
					title="清空搜索"
					onclick={clearSearch}>×</button
				>
			{/if}
		</div>
		{#if normalizedQuery}
			<p class="diary-search__status" role="status">
				在「{activeFolderName}」中找到 <strong>{visibleItems.length}</strong> 篇包含 {#each queryTerms as term, index (index)}{#if index > 0}、{/if}<code>{term}</code>{/each} 的日记
			</p>
		{:else}
			<p class="diary-search__hint">
				搜标题和正文都可以；在正文里写 <code>#游戏</code>，直接搜 <code>#游戏</code> 就能找到它。
			</p>
		{/if}
	</section>

	{#if message}
		<p class="toast" class:toast--error={message.kind === "error"} role="status">{message.text}</p>
	{/if}

	<section class="studio-entries">
		<div class="studio-section-head">
			<h2>{activeFolder === "all" ? "我的日记" : activeFolderName}</h2>
			<span>
				{normalizedQuery
					? `搜索结果 · ${visibleItems.length} 篇`
					: activeFolder === "all"
						? `共 ${items.length} 篇 · 按最近修改排序`
						: `共 ${folderFilteredItems.length} 篇`}
			</span>
		</div>

		{#if visibleItems.length === 0}
			<div class="empty-state">
				{#if normalizedQuery}
					<div class="empty-state__face" aria-hidden="true">:|</div>
					<h3>没有找到匹配的日记</h3>
					<p>换个关键词试试，或者清除搜索看看「{activeFolderName}」里的全部日记。</p>
					<button class="btn btn--primary" type="button" onclick={clearSearch}>清除搜索</button>
				{:else if items.length === 0 && activeFolder === "all"}
					<div class="empty-state__face" aria-hidden="true">:)</div>
					<h3>这本日记本还是空白的</h3>
					<p>写下第一句话吧，哪怕只是「今天天气不错」也很好。</p>
					<a class="btn btn--primary" href="/studio/new">写第一篇日记 <span aria-hidden="true">→</span></a>
				{:else}
					<div class="empty-state__face" aria-hidden="true">:|</div>
					<h3>{activeFolder === "uncategorized" ? "未分类里还没有日记" : "这个文件夹还是空的"}</h3>
					<p>
						{activeFolder === "uncategorized"
							? "把其他文件夹里的日记移过来，或者直接写一篇新的。"
							: "写下第一篇，或者到别的文件夹里把日记移进来。"}
					</p>
					<a class="btn btn--primary" href={newEntryHref}>
						{activeFolder === "uncategorized" ? "写一篇新日记" : "在这个文件夹里写一篇"}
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
						<div class="desk-item__index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</div>
						<div class="desk-item__body">
							<div class="desk-item__top">
								<span class="status-pill" class:status-pill--private={entry.status === "private"}>
									{entry.status === "private" ? "仅自己可见" : "日记本里可见"}
								</span>
								<span class="desk-folder-tag">
									<svg viewBox="0 0 24 20" width="14" height="12" aria-hidden="true">
										<path d="M1 3.5h8.2l2.1 2.6H23v11.4H1z" fill="currentColor"></path>
									</svg>
									{folderName(entry.folder_id)}
								</span>
								{#if entry.diary_date || entry.weather}
									<span class="desk-item__date desk-item__date--diary">
										{entry.diary_date ? formatDiaryDate(entry.diary_date) : ""}{entry.diary_date && entry.weather
											? " · "
											: ""}{entry.weather || ""}
									</span>
								{:else}
									<span class="desk-item__date">写于 {formatDate(entry.created_at, "short")}</span>
								{/if}
								<span class="desk-item__date">更新于 {formatDateTime(entry.updated_at)}</span>
							</div>
							<h3>
								<a href={`/studio/edit/${entry.public_id}`}>{displayEntryTitle(entry.title, entry.excerpt)}</a>
							</h3>
							<p>{entry.excerpt || "（这篇日记还没有正文）"}</p>
							<div class="desk-item__meta">
								<span>{entry.word_count} 字</span>
								<span class="meta-dot" aria-hidden="true">·</span>
								<span class="paper-dot" style={`background:${entry.paper_color}`} aria-hidden="true"></span>
								<span>纸张 {entry.paper_color.toUpperCase()}</span>
							</div>
						</div>
						<div class="desk-item__actions">
							<a class="btn btn--small btn--primary" href={`/studio/edit/${entry.public_id}`}>编辑</a>
							{#if entry.status === "published"}
								<a
									class="btn btn--small btn--ghost"
									href={`/diary/${entry.public_id}`}
									target="_blank"
									rel="noopener">查看</a
								>
							{/if}
							{#if pendingDelete === entry.public_id}
								<div class="delete-confirm" role="alertdialog" aria-label="确认删除这篇日记">
									<span>真的删除？</span>
									<button
										class="btn btn--tiny btn--danger"
										type="button"
										disabled={deletingId === entry.public_id}
										onclick={() => confirmDelete(entry.public_id)}
									>
										{deletingId === entry.public_id ? "删除中…" : "删除"}
									</button>
									<button
										class="btn btn--tiny btn--ghost"
										type="button"
										disabled={deletingId === entry.public_id}
										onclick={() => (pendingDelete = null)}>取消</button
									>
								</div>
							{:else}
								<button
									class="btn btn--small btn--ghost btn--danger-ghost"
									type="button"
									onclick={() => (pendingDelete = entry.public_id)}>删除</button
								>
							{/if}
						</div>
					</article>
				{/each}
			</div>
		{/if}
	</section>
</div>
