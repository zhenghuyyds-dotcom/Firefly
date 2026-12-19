<script lang="ts">
let {
	next = "/studio",
	setupCodeRequired = false,
}: { next?: string; setupCodeRequired?: boolean } = $props();
let username = $state("");
let password = $state("");
let confirmPassword = $state("");
let setupCode = $state("");
let showPassword = $state(false);
let error = $state("");
let submitting = $state(false);

function safeTarget(value: string): string {
	return value === "/studio" ||
		value.startsWith("/studio/") ||
		value.startsWith("/studio?") ||
		value.startsWith("/diary/")
		? value
		: "/studio";
}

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
	if (password !== confirmPassword) {
		error = "两次输入的密码不一样，请再检查一下。";
		return;
	}
	if (setupCodeRequired && !setupCode) {
		error = "请输入部署时设置的初始化口令。";
		return;
	}
	submitting = true;
	try {
		const response = await fetch("/api/auth/setup", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ username: cleanName, password, setupCode }),
		});
		const data = await response.json().catch(() => null);
		if (!response.ok || !data?.ok) {
			error = data?.error ?? "初始化失败，请稍后再试。";
			return;
		}
		window.location.href = safeTarget(next);
	} catch {
		error = "网络开小差了，请检查连接后再试。";
	} finally {
		submitting = false;
	}
}
</script>

<form class="auth-form" onsubmit={handleSubmit} novalidate>
	<div class="field">
		<label class="field-label" for="setup-username">
			<span class="field-num">01</span>
			第一个账号（站长）
		</label>
		<input
			id="setup-username"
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
		<label class="field-label" for="setup-password">
			<span class="field-num">02</span>
			设置密码
		</label>
		<div class="password-row">
			<input
				id="setup-password"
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
		<label class="field-label" for="setup-confirm">
			<span class="field-num">03</span>
			再输一次密码
		</label>
		<input
			id="setup-confirm"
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

	{#if setupCodeRequired}
		<div class="field">
			<label class="field-label" for="setup-code">
				<span class="field-num">04</span>
				初始化口令
			</label>
			<input
				id="setup-code"
				class="text-input"
				type="password"
				name="setup-code"
				autocomplete="off"
				maxlength="128"
				placeholder="部署时设置的 SETUP_CODE"
				bind:value={setupCode}
				disabled={submitting}
			/>
		</div>
	{/if}

	{#if error}
		<p class="form-alert" role="alert">{error}</p>
	{/if}

	<button class="btn btn--primary btn--block btn--big" type="submit" disabled={submitting}>
		{#if submitting}
			正在初始化日记本…
		{:else}
			完成初始化，开始写日记 <span aria-hidden="true">→</span>
		{/if}
	</button>

	<p class="auth-form__foot">
		站长初始化只会进行一次。完成之后，其他访客也可以从注册页面创建自己的账号、写自己的日记。
	</p>
</form>
