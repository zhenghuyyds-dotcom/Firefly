<script lang="ts">
	import { untrack } from "svelte";

	let { username = "", justUpdated = false }: { username?: string; justUpdated?: boolean } = $props();

	const originalUsername = untrack(() => username);
	let newUsername = $state(originalUsername);
	let currentPassword = $state("");
	let newPassword = $state("");
	let confirmPassword = $state("");
	let showCurrentPassword = $state(false);
	let showNewPassword = $state(false);
	let submitting = $state(false);
	let error = $state("");
	let notice = $state(
		untrack(() => (justUpdated ? "已保存 ✓ 下次登录请使用新的账号或密码。" : "")),
	);

	const USERNAME_PATTERN = /^[A-Za-z0-9_\u4e00-\u9fa5]{2,24}$/;

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (submitting) return;
		error = "";
		notice = "";

		const cleanUsername = newUsername.trim();
		if (!USERNAME_PATTERN.test(cleanUsername)) {
			error = "账号需为 2–24 位中英文、数字或下划线。";
			return;
		}
		if (!currentPassword) {
			error = "请输入当前密码以确认是你本人。";
			return;
		}
		if (currentPassword.length > 128) {
			error = "当前密码格式不正确。";
			return;
		}
		if (newPassword.length > 0) {
			if (newPassword.length < 8) {
				error = "新密码至少需要 8 位。";
				return;
			}
			if (newPassword.length > 128) {
				error = "新密码最多 128 位。";
				return;
			}
			if (newPassword === currentPassword) {
				error = "新密码不能与当前密码相同。";
				return;
			}
			if (newPassword !== confirmPassword) {
				error = "两次输入的新密码不一样，请再检查一下。";
				return;
			}
		} else if (confirmPassword) {
			error = "没有填写新密码时，不需要填写确认密码。";
			return;
		}

		const usernameChanged = cleanUsername !== originalUsername;
		if (!usernameChanged && !newPassword) {
			error = "账号和密码都没有修改，至少改动其中一项。";
			return;
		}

		submitting = true;
		try {
			const response = await fetch("/api/auth/account", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					username: cleanUsername,
					currentPassword,
					newPassword,
				}),
			});
			const data = await response.json().catch(() => null);
			if (response.status === 401) {
				window.location.href = "/login?next=%2Fstudio%2Faccount";
				return;
			}
			if (!response.ok || !data?.ok) {
				error = data?.error ?? "保存失败，请稍后再试。";
				return;
			}
			window.location.href = "/studio/account?updated=1";
		} catch {
			error = "网络开小差了，请检查连接后再试。";
		} finally {
			submitting = false;
		}
	}
</script>

<form class="auth-form" onsubmit={handleSubmit} novalidate>
	{#if notice}
		<p class="account-notice" role="status">{notice}</p>
	{/if}
	{#if error}
		<p class="form-alert" role="alert">{error}</p>
	{/if}

	<div class="field">
		<label class="field-label" for="account-current-password">
			<span class="field-num">01</span>
			当前密码（必填）
		</label>
		<div class="password-row">
			<input
				id="account-current-password"
				class="text-input"
				type={showCurrentPassword ? "text" : "password"}
				name="current-password"
				autocomplete="current-password"
				maxlength="128"
				placeholder="先输入正在使用的密码"
				bind:value={currentPassword}
				disabled={submitting}
			/>
			<button
				class="btn btn--tiny btn--ghost"
				type="button"
				aria-label={showCurrentPassword ? "隐藏当前密码" : "显示当前密码"}
				aria-pressed={showCurrentPassword}
				onclick={() => (showCurrentPassword = !showCurrentPassword)}
			>
				{showCurrentPassword ? "隐藏" : "显示"}
			</button>
		</div>
		<p class="account-hint">改账号或改密码都要先用当前密码确认是你本人。</p>
	</div>

	<p class="account-section-title">修改账号</p>
	<div class="field">
		<label class="field-label" for="account-new-username">
			<span class="field-num">02</span>
			新账号
		</label>
		<input
			id="account-new-username"
			class="text-input"
			type="text"
			name="new-username"
			autocomplete="username"
			autocapitalize="none"
			spellcheck="false"
			maxlength="24"
			placeholder="2–24 位中英文、数字或下划线"
			bind:value={newUsername}
			disabled={submitting}
		/>
		<p class="account-hint">只想改密码的话，这里保持原来的账号即可。</p>
	</div>

	<p class="account-section-title">修改密码 <span>可选 · 留空不改</span></p>
	<div class="field">
		<label class="field-label" for="account-new-password">
			<span class="field-num">03</span>
			新密码
		</label>
		<div class="password-row">
			<input
				id="account-new-password"
				class="text-input"
				type={showNewPassword ? "text" : "password"}
				name="new-password"
				autocomplete="new-password"
				maxlength="128"
				placeholder="至少 8 位；不想改就留空"
				bind:value={newPassword}
				disabled={submitting}
			/>
			<button
				class="btn btn--tiny btn--ghost"
				type="button"
				aria-label={showNewPassword ? "隐藏新密码" : "显示新密码"}
				aria-pressed={showNewPassword}
				onclick={() => (showNewPassword = !showNewPassword)}
			>
				{showNewPassword ? "隐藏" : "显示"}
			</button>
		</div>
	</div>

	<div class="field">
		<label class="field-label" for="account-confirm-password">
			<span class="field-num">04</span>
			再输一次新密码
		</label>
		<input
			id="account-confirm-password"
			class="text-input"
			type={showNewPassword ? "text" : "password"}
			name="confirm-password"
			autocomplete="new-password"
			maxlength="128"
			placeholder="填了新密码时，请再确认一次"
			bind:value={confirmPassword}
			disabled={submitting}
		/>
	</div>

	<div class="account-actions">
		<button class="btn btn--primary btn--big" type="submit" disabled={submitting}>
			{#if submitting}
				正在保存…
			{:else}
				保存修改 <span aria-hidden="true">→</span>
			{/if}
		</button>
		<a class="btn btn--ghost btn--big" href="/studio">回到私密日记</a>
	</div>

	<p class="auth-form__foot">
		保存成功后，这台设备会自动保持登录，其他设备上的旧登录会全部失效；下次登录请使用新的账号或密码。
	</p>
</form>
