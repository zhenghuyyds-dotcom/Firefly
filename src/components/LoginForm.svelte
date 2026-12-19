<script lang="ts">
import { safeNextPath } from "@/lib/http";
import { getDictionary, type Locale } from "@/lib/i18n";

let { next = "/studio", locale = "zh" }: { next?: string; locale?: Locale } = $props();
const dict = $derived(getDictionary(locale));
const tr = $derived(dict.forms.login);
const common = $derived(dict.common);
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
		error = tr.empty;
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
			error = data?.error ?? tr.failed;
			return;
		}
		window.location.href = safeNextPath(next, "/studio");
	} catch {
		error = tr.network;
	} finally {
		submitting = false;
	}
}
</script>

<form class="auth-form" onsubmit={handleSubmit} novalidate>
	<div class="field">
		<label class="field-label" for="login-username">
			<span class="field-num">01</span>
			{tr.usernameLabel}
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
			placeholder={tr.usernamePlaceholder}
			bind:value={username}
			disabled={submitting}
		/>
	</div>

	<div class="field">
		<label class="field-label" for="login-password">
			<span class="field-num">02</span>
			{tr.passwordLabel}
		</label>
		<div class="password-row">
			<input
				id="login-password"
				class="text-input"
				type={showPassword ? "text" : "password"}
				name="password"
				autocomplete="current-password"
				maxlength="128"
				placeholder={tr.passwordPlaceholder}
				bind:value={password}
				disabled={submitting}
			/>
			<button
				class="btn btn--tiny btn--ghost"
				type="button"
				aria-label={showPassword ? tr.hideAria : tr.showAria}
				aria-pressed={showPassword}
				onclick={() => (showPassword = !showPassword)}
			>
				{showPassword ? common.hide : common.show}
			</button>
		</div>
	</div>

	{#if error}
		<p class="form-alert" role="alert">{error}</p>
	{/if}

	<button class="btn btn--primary btn--block btn--big" type="submit" disabled={submitting}>
		{#if submitting}
			{tr.submitting}
		{:else}
			{tr.submit} <span aria-hidden="true">→</span>
		{/if}
	</button>

	<p class="auth-form__foot">{tr.foot}</p>
</form>
