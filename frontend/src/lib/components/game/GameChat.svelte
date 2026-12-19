<script lang="ts">
	import { multiplayer } from '#lib/api/multiplayer.svelte.js';
	import { gameStore } from '#lib/stores/gameStore.svelte.js';

	let open = $state(true);
	let text = $state('');
	let seen = $state(0);
	let list = $state<HTMLUListElement>();

	const unread = $derived(open ? 0 : Math.max(0, multiplayer.chat.length - seen));

	$effect(() => {
		multiplayer.chat.length;
		if (open) {
			seen = multiplayer.chat.length;
			if (list) list.scrollTop = list.scrollHeight;
		}
	});

	function send(event: SubmitEvent) {
		event.preventDefault();
		if (multiplayer.sendChat(text)) text = '';
	}
</script>

{#if multiplayer.sessionId}
	<section class="chat" class:beside={!!gameStore.selected} aria-label="Park chat">
		<header>
			<h2>Chat</h2>
			<button type="button" class="toggle" aria-expanded={open} onclick={() => (open = !open)}>
				{#if unread}<span class="count">{unread}</span>{/if}
				{open ? '▾' : '▴'}
			</button>
		</header>

		{#if open}
			<ul bind:this={list}>
				{#each multiplayer.chat as message (message.id)}
					<li class:mine={message.sender_member_id === multiplayer.memberId}>
						<b>{multiplayer.nameOf(message.sender_member_id)}</b>
						{message.message}
					</li>
				{:else}
					<li class="empty">Say hi to your friends!</li>
				{/each}
			</ul>
			<form onsubmit={send}>
				<input
					placeholder="Message"
					maxlength="50"
					bind:value={text}
					onkeydown={(event) => event.stopPropagation()}
					onkeyup={(event) => event.stopPropagation()}
				/>
				<button type="submit" class="go" disabled={!text.trim()}>Send</button>
			</form>
			{#if multiplayer.chatError}
				<p class="error">{multiplayer.chatError}</p>
			{/if}
		{/if}
	</section>
{/if}

<style>
	.chat {
		position: absolute;
		right: 16px;
		bottom: 16px;
		width: 280px;
		box-sizing: border-box;
		display: grid;
		gap: 8px;
		padding: 12px;
		background: #fff8e7;
		border: 4px solid #e2c48f;
		border-radius: 20px;
		box-shadow: 0 8px 24px rgba(40, 60, 80, 0.35);
		color: #4b3a26;
		font-size: 14px;
		line-height: 1.35;
		z-index: 4;
		user-select: text;
	}

	/* the selected attraction's card takes the corner, sit beside it */
	.chat.beside {
		right: 352px;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	h2 {
		margin: 0;
		font-size: 17px;
		color: #1c6a7b;
	}

	.toggle {
		display: flex;
		align-items: center;
		gap: 6px;
		background: none;
		box-shadow: none;
		padding: 2px 4px;
		color: #1c6a7b;
		font-size: 16px;
	}

	.count {
		min-width: 18px;
		padding: 0 5px;
		border-radius: 9px;
		background: #e5533d;
		color: #fff;
		font-size: 12px;
		font-weight: 700;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		max-height: 200px;
		overflow-y: auto;
		display: grid;
		gap: 4px;
	}

	li {
		padding: 4px 8px;
		border-radius: 10px;
		background: #f1e2c2;
		overflow-wrap: anywhere;
	}

	li.mine {
		background: #d9efcf;
	}

	li.empty {
		background: none;
		color: #8a7354;
		font-size: 13px;
	}

	b {
		color: #1c6a7b;
	}

	form {
		display: flex;
		gap: 6px;
	}

	input {
		min-width: 0;
		flex: 1;
		padding: 7px 10px;
		border-radius: 11px;
		border: 2px solid #e2c48f;
		background: #fff;
		font: inherit;
		color: inherit;
	}

	button {
		padding: 7px 12px;
		border-radius: 13px;
		font-size: 14px;
		font-weight: 600;
		background: #ecd9b0;
		box-shadow: 0 3px 0 #c9ab72;
	}

	.go {
		background: #5cbf3a;
		box-shadow: 0 3px 0 #3c8a22;
		color: #fff;
	}

	button:disabled {
		opacity: 0.55;
	}

	.error {
		margin: 0;
		color: #b8321f;
		font-size: 13px;
	}
</style>
