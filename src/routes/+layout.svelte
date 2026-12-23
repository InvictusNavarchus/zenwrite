<script lang="ts">
import '../app.css';
import { onMount } from 'svelte';
import { autoBackup } from '#lib/auto-backup.svelte.ts';
import { toggleFrontmatter } from '#lib/components/Frontmatter.svelte';
import { docStore } from '#lib/doc-store.svelte.ts';
import { tabPresence } from '#lib/tab-presence.svelte.ts';
import { uiState } from '#lib/ui-state.svelte.ts';
import { versionStore } from '#lib/version-store.svelte.ts';

let { children } = $props();

function handleGlobalShortcut(event: KeyboardEvent) {
	const mod1 = event.ctrlKey || event.metaKey;
	const mod2 = event.shiftKey;
	const key = event.key.toLowerCase();
	const code = event.code.toLowerCase();

	// create new document: Ctrl+Shift+E or Cmd+Shift+E
	if (mod1 && mod2 && key === 'e') {
		event.preventDefault();
		docStore.createNew();
	}

	// toggle zen mode: Ctrl+Space or Cmd+Shift+Space
	if (mod1 && code === 'space') {
		event.preventDefault();
		uiState.toggleZenMode();
	}

	// toggle frontmatter: Ctrl+Shift+F or Cmd+Shift+F
	if (mod1 && mod2 && key === 'f') {
		event.preventDefault();
		toggleFrontmatter(true);
	}
}

onMount(async () => {
	uiState.initTheme();
	initApp();
});

function initApp() {
	docStore.init();
	tabPresence.init();
	versionStore.init();
	autoBackup.init();
}

// Keep tabPresence in sync whenever the active document changes.
// This runs after init() sets currentDocId and on every subsequent switch.
$effect(() => {
	tabPresence.setCurrentDoc(docStore.currentDocId);
});
</script>

<svelte:window
	onkeydown={handleGlobalShortcut}
	onbeforeunload={tabPresence.handleBeforeUnload}
	onstorage={autoBackup.handleStorage}
/>
<svelte:document
	onfullscreenchange={uiState.handleFullscreenChange}
	onvisibilitychange={docStore.handleVisibilityChange}
/>

{#if docStore.documents.length > 0}
	<div class="app-layout">
		{@render children()}
	</div>
{:else}
	<div class="loading">Loading ZenWrite...</div>
{/if}

<style>
	.app-layout {
		display: flex;
		height: 100vh;
		width: 100vw;
		overflow: hidden;
		transition: all 0.3s ease;
	}

	.loading {
		height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-ui);
		font-weight: 500;
		color: var(--text-muted);
		background-color: var(--bg);
	}
</style>
