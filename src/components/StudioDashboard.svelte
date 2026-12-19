<script lang="ts">
import { untrack } from "svelte";
import { displayEntryTitle, formatDate, formatDateTime, formatDiaryDate } from "@/lib/format";
import { isDarkColor } from "@/lib/palette";

type DeskEntry = {
	public_id: string;
	title: string;
	excerpt: string;
	diary_date: string;
	weather: string;
	word_count: number;
	paper_color: string;
	status: "published" | "private";
	created_at: string;
	updated_at: string;
};

type Props = {
	entries: DeskEntry[];
	user: { username: string };
};

let { entries: initialEntries = [], user }: Props = $props();
let items = $state<DeskEntry[]>(untrack(() => initialEntries.map((entry) => ({ ...entry }))));
let pendingDelete = $state<string | null>(null);
let deletingId = $state<string | null>(null);
let loggingOut = $state(false);
let message = $state<{ kind: "success" | "error"; text: string } | null>(null);

let counts = $derived.by(() => {
	const total = items.length;
	const published = items.filter((entry) => entry.status === "published").length;
	return { total, published, private: total - published };
});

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

<div class="studio-shell">
	<section class="studio-hero">
		<div class="studio-hero__copy">
			<span class="eyebrow"><span class="eyebrow__dot"></span> PRIVATE DIARY · 私密日记</span>
			<h1>
				你好，{user.username}。<br />
				<span class="studio-hero__accent">今天想写点什么？</span>
			</h1>
			<p>这里没有阅读量、没有评论、没有需要维护的栏目。只有你的日记，和一张可以随时换颜色的纸。</p>
		</div>
		<div class="studio-hero__actions">
			<a class="btn btn--primary btn--big" href="/studio/new">
				<span class="btn__plus" aria-hidden="true">＋</span> 写一篇新日记
			</a>
			<a class="btn btn--ghost" href="/studio/account">账号设置 <span aria-hidden="true">⚿</span></a>
			<a class="btn btn--ghost" href="/" target="_blank" rel="noopener">打开日记本 ↗</a>
			<button class="btn btn--ghost" type="button" onclick={logout} disabled={loggingOut}>
				{loggingOut ? "正在退出…" : "退出登录"}
			</button>
		</div>
	</section>

	<section class="studio-stats" aria-label="日记统计">
		<div class="stat-card stat-card--yellow">
			<span class="stat-card__label">全部日记</span>
			<div class="stat-card__value"><strong>{counts.total}</strong><span>篇</span></div>
			<span class="stat-card__deco" aria-hidden="true">✦</span>
		</div>
		<div class="stat-card stat-card--green">
			<span class="stat-card__label">日记本里看得见</span>
			<div class="stat-card__value"><strong>{counts.published}</strong><span>篇公开</span></div>
			<span class="stat-card__deco" aria-hidden="true">◎</span>
		</div>
		<div class="stat-card stat-card--pink">
			<span class="stat-card__label">只有自己知道</span>
			<div class="stat-card__value"><strong>{counts.private}</strong><span>篇私密</span></div>
			<span class="stat-card__deco" aria-hidden="true">♥</span>
		</div>
	</section>

	{#if message}
		<p class="toast" class:toast--error={message.kind === "error"} role="status">{message.text}</p>
	{/if}

	<section class="studio-entries">
		<div class="studio-section-head">
			<h2>我的日记</h2>
			<span>按最近修改排序</span>
		</div>

		{#if items.length === 0}
			<div class="empty-state">
				<div class="empty-state__face" aria-hidden="true">:)</div>
				<h3>这本日记本还是空白的</h3>
				<p>写下第一句话吧，哪怕只是「今天天气不错」也很好。</p>
				<a class="btn btn--primary" href="/studio/new">写第一篇日记 <span aria-hidden="true">→</span></a>
			</div>
		{:else}
			<div class="desk-list">
				{#each items as entry, index (entry.public_id)}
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
