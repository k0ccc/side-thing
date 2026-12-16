import type { Plugin } from 'obsidian';
import type { SideCommentsSettings } from './settings';
import type { CommentsStore } from './types';

type PluginData = Record<string, unknown>;
type DataUpdate = (data: PluginData) => PluginData;

/**
 * Последовательно сохраняет данные плагина, не затирая поля других операций.
 */
export class PluginDataPersistence {
	private plugin: Plugin;
	private queue: Promise<void> = Promise.resolve();

	constructor(plugin: Plugin) {
		this.plugin = plugin;
	}

	/** Поставить snapshot комментариев в общую очередь записи. */
	saveComments(comments: CommentsStore): Promise<void> {
		const snapshot = cloneComments(comments);
		return this.enqueue((data) => ({ ...data, comments: snapshot }));
	}

	/** Поставить snapshot настроек в общую очередь записи. */
	saveSettings(settings: SideCommentsSettings): Promise<void> {
		// loadSettings historically receives the whole data object. Pick only
		// settings keys so a runtime `comments` property cannot be written back.
		const snapshot: SideCommentsSettings = {
			highlightColor: settings.highlightColor,
			sidebarDefaultOpen: settings.sidebarDefaultOpen,
			showMarker: settings.showMarker,
			selectOnNavigate: settings.selectOnNavigate,
		};
		return this.enqueue((data) => ({ ...data, ...snapshot }));
	}

	private enqueue(update: DataUpdate): Promise<void> {
		const operation = this.queue.then(async () => {
			const data = (await this.plugin.loadData()) as
				| PluginData
				| null
				| undefined;
			await this.plugin.saveData(update({ ...(data ?? {}) }));
		});

		// A failed operation must not reject the queue for subsequent writes.
		this.queue = operation.then(
			() => undefined,
			() => undefined,
		);
		return operation;
	}
}

function cloneComments(comments: CommentsStore): CommentsStore {
	return Object.fromEntries(
		Object.entries(comments).map(([filePath, fileComments]) => [
			filePath,
			fileComments.map((comment) => ({ ...comment })),
		]),
	);
}
