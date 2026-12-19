<script lang="ts">
import { safeNextPath } from "@/lib/http";

let { next = "/studio" }: { next?: string } = $props();
let username = $state("");
let password = $state("");
let confirmPassword = $state("");
let showPassword = $state(false);
let error = $state("");
let submitting = $state(false);

async function handleSubmit(event: SubmitEvent) {
	event.preventDefault();
	if (submitting) return;
	error = "";
	const cleanName = username.trim();
	if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{2,24}$/.test(cleanName)) {
		error = "账号需为 2–24 位中英文、数字或下划线。";
		return;
	}
	if (password.length < 8) {
		error = "密码至少需要 8 位。";
		return;
	}
	if (password.length > 128) {
		error = "密码最多 128 位。";
		return;
	}
	if (password !== confirmPassword) {
		error = "两次输入的密码不一样，请再检查一下。";
		return;
	}
	submitting = true;
	try {
		const response = await fetch("/api/auth/register", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ username: cleanName, password }),
		});
		const data = await response.json().catch(() => null);
		if (!response.ok || !data?.ok) {
			error = data?.error ?? "注册失败，请稍后再试。";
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
		<label class="field-label" for="register-username">
			<span class="field-num">01</span>
			账号
		</label>
		<input
			id="register-username"
			class="text-input"
			type="text"
			name="username"
			autocomplete="username"
			autocapitalize="none"
			spellcheck="false"
			maxlength="24"
			placeholder="2–24 位中英文、数字或下划线"
			bind:value={username}
			disabled={submitting}
		/>
	</div>

	<div class="field">
		<label class="field-label" for="register-password">
			<span class="field-num">02</span>
			设置密码
		</label>
		<div class="password-row">
			<input
				id="register-password"
				class="text-input"
				type={showPassword ? "text" : "password"}
				name="new-password"
				autocomplete="new-password"
				maxlength="128"
				placeholder="至少 8 位，只有你自己知道"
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

	<div class="field">
		<label class="field-label" for="register-confirm">
			<span class="field-num">03</span>
			再输一次密码
		</label>
		<input
			id="register-confirm"
			class="text-input"
			type={showPassword ? "text" : "password"}
			name="confirm-password"
			autocomplete="new-password"
			maxlength="128"
			placeholder="确认刚才的密码"
			bind:value={confirmPassword}
			disabled={submitting}
		/>
	</div>

	{#if error}
		<p class="form-alert" role="alert">{error}</p>
	{/if}

	<button class="btn btn--primary btn--block btn--big" type="submit" disabled={submitting}>
		{#if submitting}
			正在创建你的账号…
		{:else}
			创建账号，开始写日记 <span aria-hidden="true">→</span>
		{/if}
	</button>

	<p class="auth-form__foot">
		注册成功后会直接进入你的私密日记。每人都有独立的日记本，公开的日记会出现在公共日记本里，私密日记只有自己可见。
	</p>
</form>
