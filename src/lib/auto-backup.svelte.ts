/**
 * auto-backup.svelte.ts
 *
 * Opt-in: downloads the same zip as "Download Backup" on a schedule, so the
 * documents also exist outside the browser profile.
 *
 * A backup is due when BOTH conditions hold:
 *   1. At least `intervalMinutes` have passed since the last backup.
 *   2. The documents differ from the ones in that backup.
 *
 * This is checked on startup too, so changes left over from a session that
 * ended before its next backup are picked up when the app is reopened.
 *
 * The browser never tells a page whether a download reached the disk, so
 * `lastBackupAt` only means that one was started.
 */

import { exportBackup } from './backup';
import { getDocuments } from './db';
import { docStore } from './doc-store.svelte';
import type { Document } from './types';

const SETTINGS_KEY = 'zenwrite-auto-backup';
const LAST_BACKUP_KEY = 'zenwrite-last-backup';
const CHECK_EVERY_MS = 60_000;

/** Choices offered in the Backup panel. Add or change intervals here. */
export const INTERVAL_OPTIONS = [
	{ minutes: 15, label: '15 minutes' },
	{ minutes: 30, label: '30 minutes' },
	{ minutes: 60, label: '1 hour' },
	{ minutes: 180, label: '3 hours' },
	{ minutes: 1440, label: '24 hours' },
];
const DEFAULT_INTERVAL_MINUTES = 60;

interface LastBackup {
	at: number;
	fingerprint: string;
}

/** Changes whenever a document is added, edited or deleted. Ignores blank ones. */
function fingerprintOf(docs: Document[]): string {
	return docs
		.filter((d) => d.metadata.title || d.content)
		.map((d) => `${d.id}:${d.metadata.updatedAt}`)
		.sort()
		.join(',');
}

function readJSON<T>(key: string): Partial<T> {
	try {
		return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
	} catch {
		return {};
	}
}

class AutoBackup {
	enabled = $state(false);
	intervalMinutes = $state(DEFAULT_INTERVAL_MINUTES);
	lastBackupAt: number | null = $state(null);
	failed = $state(false);

	init(): void {
		this.load();
		setInterval(this.runIfDue, CHECK_EVERY_MS);
		this.runIfDue();
	}

	/** Another tab changed the settings or made a backup — wired via <svelte:window>. */
	handleStorage = (e: StorageEvent) => {
		if (e.key === SETTINGS_KEY || e.key === LAST_BACKUP_KEY) this.load();
	};

	/** Persists the settings, then backs up right away if one is already due. */
	saveSettings = () => {
		const { enabled, intervalMinutes } = this;
		localStorage.setItem(
			SETTINGS_KEY,
			JSON.stringify({ enabled, intervalMinutes }),
		);
		this.runIfDue();
	};

	/** Call after any backup, including a manual one, to restart the interval. */
	recordBackup(docs: Document[]): void {
		const last: LastBackup = {
			at: Date.now(),
			fingerprint: fingerprintOf(docs),
		};
		localStorage.setItem(LAST_BACKUP_KEY, JSON.stringify(last));
		this.lastBackupAt = last.at;
		this.failed = false;
	}

	private load(): void {
		const settings = readJSON<{ enabled: boolean; intervalMinutes: number }>(
			SETTINGS_KEY,
		);
		this.enabled = settings.enabled === true;
		this.intervalMinutes =
			INTERVAL_OPTIONS.find((o) => o.minutes === settings.intervalMinutes)
				?.minutes ?? DEFAULT_INTERVAL_MINUTES;
		this.lastBackupAt = readJSON<LastBackup>(LAST_BACKUP_KEY).at ?? null;
	}

	private runIfDue = async (): Promise<void> => {
		if (!this.enabled) return;
		try {
			// Every open tab runs this check; the lock lets only one of them act.
			await navigator.locks.request(
				SETTINGS_KEY,
				{ ifAvailable: true },
				async (lock) => {
					if (!lock) return;

					// Read inside the lock: another tab may have just made a backup.
					const last = readJSON<LastBackup>(LAST_BACKUP_KEY);
					const elapsed = Date.now() - (last.at ?? 0);
					// A negative value means the clock was moved back; don't wait it out.
					if (elapsed >= 0 && elapsed < this.intervalMinutes * 60_000) return;

					// Use the database, not docStore: this tab's copy of a document
					// that is being edited in another tab can be stale.
					const docs = await getDocuments();
					const fingerprint = fingerprintOf(docs);
					if (!fingerprint || fingerprint === last.fingerprint) return;

					await exportBackup(docs, (doc) => docStore.getAstroExport(doc));
					this.recordBackup(docs);
				},
			);
		} catch (err) {
			console.error('[zenwrite] Automatic backup failed:', err);
			this.failed = true;
		}
	};
}

export const autoBackup = new AutoBackup();
