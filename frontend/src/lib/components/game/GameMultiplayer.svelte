<script lang="ts">
	import { multiplayer, type Member, type Role } from '#lib/api/multiplayer.svelte.js';
	import { copyText } from '#lib/utils/browser.js';

	let { onclose }: { onclose: () => void } = $props();

	let signingUp = $state(false);
	let username = $state('');
	let email = $state('');
	let password = $state('');
	let parkName = $state('');
	let joinId = $state('');
	let copied = $state<'link' | 'code' | null>(null);
	let showLink = $state(false);

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (signingUp) multiplayer.signUp(username, email, password);
		else multiplayer.logIn(email, password);
	}

	async function copy(what: 'link' | 'code') {
		if (await copyText(what === 'link' ? multiplayer.inviteLink : (multiplayer.sessionId ?? ''))) {
			copied = what;
			setTimeout(() => (copied = null), 1500);
		} else if (what === 'link') {
			// couldn't copy: the code is already on screen, so show the link too
			showLink = true;
		}
	}

	const roleOf = (member: Member, role: string) => multiplayer.setRole(member, role as Role);
</script>

<div class="panel" role="dialog" aria-label="Play together">
	<header>
		<h2>Play together</h2>
		<button type="button" class="close" aria-label="Close" onclick={onclose}>✕</button>
	</header>

	{#if !multiplayer.login}
		{#if multiplayer.invite}
			<p>You’re invited to a park. Log in to join.</p>
		{/if}
		<form onsubmit={submit}>
			{#if signingUp}
				<input placeholder="Username" autocomplete="username" bind:value={username} required minlength="3" />
			{/if}
			<input type="email" placeholder="Email" autocomplete="email" bind:value={email} required />
			<input type="password" placeholder="Password" autocomplete={signingUp ? 'new-password' : 'current-password'} bind:value={password} required />
			<button type="submit" class="go" disabled={multiplayer.busy}>{signingUp ? 'Create account' : 'Log in'}</button>
			<button type="button" class="link" onclick={() => (signingUp = !signingUp)}>
				{signingUp ? 'I already have an account' : 'New here? Create an account'}
			</button>
		</form>
	{:else if !multiplayer.sessionId && multiplayer.invite}
		{@const invite = multiplayer.invite}
		<p>Hi <b>{multiplayer.login.username}</b>! Join <b>{invite.name ?? 'this park'}</b>?</p>
		<div class="row">
			<button type="button" class="go" disabled={multiplayer.busy} onclick={() => multiplayer.join(invite.id)}>Join</button>
			<button type="button" disabled={multiplayer.busy} onclick={() => multiplayer.dismissInvite()}>Not now</button>
		</div>
		<button type="button" class="link" onclick={() => multiplayer.logOut()}>Log out</button>
	{:else if !multiplayer.sessionId}
		<p>Hi <b>{multiplayer.login.username}</b>! Build a park with friends.</p>
		<div class="row">
			<input placeholder="Park name" bind:value={parkName} />
			<button type="button" class="go" disabled={multiplayer.busy} onclick={() => multiplayer.create(parkName)}>Open my park</button>
		</div>
		<p class="small">Your current park becomes the shared one. You keep the coins.</p>
		<div class="row">
			<input placeholder="Paste a park code or link" bind:value={joinId} />
			<button type="button" class="go" disabled={multiplayer.busy || !joinId.trim()} onclick={() => multiplayer.join(joinId)}>Join</button>
		</div>
		<button type="button" class="link" onclick={() => multiplayer.logOut()}>Log out</button>
	{:else}
		{#if multiplayer.invite && multiplayer.invite.id !== multiplayer.sessionId}
			<p class="small">
				You’re invited to <b>{multiplayer.invite.name ?? 'another park'}</b>. {multiplayer.isOwner ? 'End' : 'Leave'} this park first to join it.
				<button type="button" class="link" onclick={() => multiplayer.dismissInvite()}>Not now</button>
			</p>
		{/if}
		<p><b>{multiplayer.name}</b> · {multiplayer.isOwner ? 'you own it' : `you are ${multiplayer.me?.role === 'Viewer' ? 'watching' : 'building'}`}</p>
		<button type="button" class="go" onclick={() => copy('link')}>{copied === 'link' ? 'Link copied' : 'Copy invite link'}</button>
		{#if showLink}
			<code class="full">{multiplayer.inviteLink}</code>
		{/if}
		<div class="row">
			<code title="Friends join with this code">{multiplayer.sessionId}</code>
			<button type="button" onclick={() => copy('code')}>{copied === 'code' ? 'Copied' : 'Copy code'}</button>
		</div>
		<ul>
			{#each multiplayer.members as member (member.member_id)}
				<li>
					<i class="dot" class:on={multiplayer.online.includes(member.member_id) || member.member_id === multiplayer.memberId}></i>
					<span class="who">{member.member_id === multiplayer.memberId ? `${member.username || 'You'} (you)` : member.username || `Player ${member.user_id.slice(-4)}`}</span>
					{#if multiplayer.isOwner && member.role !== 'Owner'}
						<select value={member.role} onchange={(event) => roleOf(member, event.currentTarget.value)} aria-label="Role">
							<option>Editor</option>
							<option>Viewer</option>
						</select>
						<button type="button" class="kick" aria-label="Remove from the park" onclick={() => multiplayer.kick(member)}>✕</button>
					{:else}
						<span class="role">{member.role}</span>
					{/if}
				</li>
			{/each}
		</ul>
		{#if multiplayer.status === 'Waiting' && multiplayer.isOwner}
			<button type="button" class="go" disabled={multiplayer.busy} onclick={() => multiplayer.start()}>Start</button>
		{:else if multiplayer.status === 'Waiting'}
			<p class="small">Waiting for the owner to start.</p>
		{/if}
		{#if multiplayer.isOwner}
			<button type="button" class="danger" disabled={multiplayer.busy} onclick={() => multiplayer.end()}>End for everyone</button>
		{:else}
			<button type="button" disabled={multiplayer.busy} onclick={() => multiplayer.leave()}>Leave</button>
		{/if}
	{/if}

	{#if multiplayer.error}
		<p class="error">{multiplayer.error}</p>
	{/if}
</div>

<style>
	.panel {
		position: absolute;
		top: 68px;
		right: 14px;
		width: 300px;
		box-sizing: border-box;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
		padding: 16px;
		background: #fff8e7;
		border: 4px solid #e2c48f;
		border-radius: 20px;
		box-shadow: 0 8px 24px rgba(40, 60, 80, 0.35);
		color: #4b3a26;
		font-size: 15px;
		line-height: 1.4;
		z-index: 5;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	h2 {
		margin: 0;
		font-size: 20px;
		color: #1c6a7b;
	}

	p {
		margin: 0;
	}

	.small {
		font-size: 13px;
		color: #8a7354;
	}

	form {
		display: grid;
		gap: 8px;
	}

	.row {
		display: flex;
		gap: 8px;
		align-items: center;
	}

	input,
	select {
		min-width: 0;
		flex: 1;
		padding: 8px 10px;
		border-radius: 11px;
		border: 2px solid #e2c48f;
		background: #fff;
		font: inherit;
		color: inherit;
	}

	select {
		flex: 0 0 auto;
		padding: 4px 6px;
	}

	button {
		padding: 8px 12px;
		border-radius: 13px;
		font-size: 15px;
		font-weight: 600;
		background: #ecd9b0;
		box-shadow: 0 3px 0 #c9ab72;
		white-space: nowrap;
	}

	button:disabled {
		opacity: 0.55;
	}

	.go {
		background: #5cbf3a;
		box-shadow: 0 3px 0 #3c8a22;
		color: #fff;
	}

	.danger {
		background: #e5533d;
		box-shadow: 0 3px 0 #a5321f;
		color: #fff;
	}

	.link,
	.close {
		background: none;
		box-shadow: none;
		padding: 2px;
		color: #1c6a7b;
		font-weight: 500;
	}

	.close {
		font-size: 18px;
	}

	code {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		padding: 7px 9px;
		border-radius: 10px;
		background: #f1e2c2;
		font-size: 12px;
		user-select: all;
	}

	.full {
		overflow-wrap: anywhere;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 6px;
	}

	li {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.who {
		flex: 1;
	}

	.role {
		font-size: 13px;
		color: #8a7354;
	}

	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: #c9b48e;
	}

	.dot.on {
		background: #5cbf3a;
	}

	.kick {
		padding: 3px 8px;
	}

	.error {
		color: #b8321f;
		font-size: 14px;
	}
</style>
