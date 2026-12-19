<script lang="ts">
	import { untrack } from "svelte";
	import { getDictionary, type Locale } from "@/lib/i18n";

	let {
		username = "",
		justUpdated = false,
		locale = "zh",
	}: { username?: string; justUpdated?: boolean; locale?: Locale } = $props();

	const dict = $derived(getDictionary(locale));
	const tr = $derived(dict.forms.account);
	const common = $derived(dict.common);

	const originalUsername = untrack(() => username);
	let newUsername = $state(originalUsername);
	let currentPassword = $state("");
	let newPassword = $state("");
	let confirmPassword = $state("");
	let showCurrentPassword = $state(false);
	let showNewPassword = $state(false);
	let submitting = $state(false);
	let error = $state("");
	let notice = $state(untrack(() => (justUpdated ? tr.noticeSaved : "")));

	const USERNAME_PATTERN = /^[A-Za-z0-9_\u4e00-\u9fa5]{2,24}$/;

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (submitting) return;
		error = "";
		notice = "";

		const cleanUsername = newUsername.trim();
		if (!USERNAME_PATTERN.test(cleanUsername)) {
			error = tr.usernameRule;
			return;
		}
		if (!currentPassword) {
			error = tr.currentRequired;
			return;
		}
		if (currentPassword.length > 128) {
			error = tr.currentLong;
			return;
		}
		if (newPassword.length > 0) {
			if (newPassword.length < 8) {
				error = tr.newShort;
				return;
			}
			if (newPassword.length > 128) {
				error = tr.newLong;
				return;
			}
			if (newPassword === currentPassword) {
				error = tr.newSame;
				return;
			}
			if (newPassword !== confirmPassword) {
				error = tr.newMismatch;
				return;
			}
		} else if (confirmPassword) {
			error = tr.confirmWithoutNew;
			return;
		}

		const usernameChanged = cleanUsername !== originalUsername;
		if (!usernameChanged && !newPassword) {
			error = tr.unchanged;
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
				error = data?.error ?? tr.failed;
				return;
			}
			window.location.href = "/studio/account?updated=1";
		} catch {
			error = tr.network;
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
			{tr.currentLabel}
		</label>
		<div class="password-row">
			<input
				id="account-current-password"
				class="text-input"
				type={showCurrentPassword ? "text" : "password"}
				name="current-password"
				autocomplete="current-password"
				maxlength="128"
				placeholder={tr.currentPlaceholder}
				bind:value={currentPassword}
				disabled={submitting}
			/>
			<button
				class="btn btn--tiny btn--ghost"
				type="button"
				aria-label={showCurrentPassword ? tr.hideCurrent : tr.showCurrent}
				aria-pressed={showCurrentPassword}
				onclick={() => (showCurrentPassword = !showCurrentPassword)}
			>
				{showCurrentPassword ? common.hide : common.show}
			</button>
		</div>
		<p class="account-hint">{tr.currentHint}</p>
	</div>

	<p class="account-section-title">{tr.sectionAccount}</p>
	<div class="field">
		<label class="field-label" for="account-new-username">
			<span class="field-num">02</span>
			{tr.newUsernameLabel}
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
			placeholder={tr.newUsernamePlaceholder}
			bind:value={newUsername}
			disabled={submitting}
		/>
		<p class="account-hint">{tr.newUsernameHint}</p>
	</div>

	<p class="account-section-title">{tr.sectionPassword} <span>{tr.sectionPasswordOptional}</span></p>
	<div class="field">
		<label class="field-label" for="account-new-password">
			<span class="field-num">03</span>
			{tr.newPasswordLabel}
		</label>
		<div class="password-row">
			<input
				id="account-new-password"
				class="text-input"
				type={showNewPassword ? "text" : "password"}
				name="new-password"
				autocomplete="new-password"
				maxlength="128"
				placeholder={tr.newPasswordPlaceholder}
				bind:value={newPassword}
				disabled={submitting}
			/>
			<button
				class="btn btn--tiny btn--ghost"
				type="button"
				aria-label={showNewPassword ? tr.hideNew : tr.showNew}
				aria-pressed={showNewPassword}
				onclick={() => (showNewPassword = !showNewPassword)}
			>
				{showNewPassword ? common.hide : common.show}
			</button>
		</div>
	</div>

	<div class="field">
		<label class="field-label" for="account-confirm-password">
			<span class="field-num">04</span>
			{tr.confirmLabel}
		</label>
		<input
			id="account-confirm-password"
			class="text-input"
			type={showNewPassword ? "text" : "password"}
			name="confirm-password"
			autocomplete="new-password"
			maxlength="128"
			placeholder={tr.confirmPlaceholder}
			bind:value={confirmPassword}
			disabled={submitting}
		/>
	</div>

	<div class="account-actions">
		<button class="btn btn--primary btn--big" type="submit" disabled={submitting}>
			{#if submitting}
				{tr.submitting}
			{:else}
				{tr.submit} <span aria-hidden="true">→</span>
			{/if}
		</button>
		<a class="btn btn--ghost btn--big" href="/studio">{common.backPrivate}</a>
	</div>

	<p class="auth-form__foot">{tr.foot}</p>
</form>
