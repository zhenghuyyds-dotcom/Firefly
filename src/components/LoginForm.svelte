<script lang="ts">
import { safeNextPath } from "@/lib/http";

let { next = "/studio" }: { next?: string } = $props();
let username = $state("");
let password = $state("");
let showPassword = $state(false);
let error = $state("");
let submitting = $state(false);

async function handleSubmit(event: SubmitEvent) {
	event.preventDefault();
	if (submitting) return;
	error = "";
	if (!username.trim() || !password) {
		error = "请输入账号和密码。";
		return;
	}
	submitting = true;
	try {
		const response = await fetch("/api/auth/login", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ username, password }),
		});
		const data = await response.json().catch(() => null);
		if (!response.ok || !data?.ok) {
			error = data?.error ?? "登录失败，请稍后再试。";
			return;
		}
		window.location.href = safeNextPath(next, "/studio");
	} catch {
		error = "网络开小差了，请检查连接后再试。";
	} finally {
		submitting = false;
	}
}
</script>

<form class="auth-form" onsubmit={handleSubmit} novalidate>
	<div class="field">
		<label class="field-label" for="login-username">
			<span class="field-num">01</span>
			账号
		</label>
		<input
			id="login-username"
			class="text-input"
			type="text"
			name="username"
			autocomplete="username"
			autocapitalize="none"
			spellcheck="false"
			maxlength="64"
			placeholder="你的站长账号"
			bind:value={username}
			disabled={submitting}
		/>
	</div>

	<div class="field">
		<label class="field-label" for="login-password">
			<span class="field-num">02</span>
			密码
		</label>
		<div class="password-row">
			<input
				id="login-password"
				class="text-input"
				type={showPassword ? "text" : "password"}
				name="password"
				autocomplete="current-password"
				maxlength="128"
				placeholder="输入你的密码"
				bind:value={password}
				disabled={submitting}
			/>
			<button
				class="btn btn--tiny btn--ghost"
				type="button"
				aria-label={showPassword ? "隐藏密码" : "显示密码"}
				aria-pressed={showPassword}
				onclick={() => (showPassword = !showPassword)}
			>
				{showPassword ? "隐藏" : "显示"}
			</button>
		</div>
	</div>

	{#if error}
		<p class="form-alert" role="alert">{error}</p>
	{/if}

	<button class="btn btn--primary btn--block btn--big" type="submit" disabled={submitting}>
		{#if submitting}
			正在翻开日记本…
		{:else}
			进入我的书桌 <span aria-hidden="true">→</span>
		{/if}
	</button>

	<p class="auth-form__foot">
		这是只属于一个人的日记本，登录后可以写日记、改颜色、换纸张，也可以把某一篇设为私密。
	</p>
</form>
