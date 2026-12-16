import type { Plugin } from 'obsidian';
import { PluginDataPersistence } from './persistence';
import type { SideCommentsSettings } from './settings';
import type { CommentsStore, SideComment } from './types';

export interface CommentMove {
	oldPath: string;
	newPath: string;
}

/**
 * Обёртка над loadData/saveData для управления комментариями.
 * Хранит данные в data.json, ключ — путь к файлу.
 */
export class CommentStore {
	private plugin: Plugin;
	private persistence: PluginDataPersistence;
	private cache: CommentsStore = {};

	constructor(plugin: Plugin) {
		this.plugin = plugin;
		this.persistence = new PluginDataPersistence(plugin);
	}

	/** Загрузить все комментарии из data.json. */
	async load(): Promise<void> {
		const data = (await this.plugin.loadData()) as Partial<{
			comments: CommentsStore;
		}>;
		this.cache = data?.comments ?? {};
	}

	/** Сохранить все комментарии в data.json. */
	async save(): Promise<void> {
		await this.persistence.saveComments(this.cache);
	}

	/** Сохранить настройки через ту же очередь, что и комментарии. */
	async saveSettings(settings: SideCommentsSettings): Promise<void> {
		await this.persistence.saveSettings(settings);
	}

	/** Получить все комментарии для указанного файла. */
	getComments(filePath: string): SideComment[] {
		return this.cache[filePath] ?? [];
	}

	/** Получить пути файлов, для которых есть комментарии. */
	getCommentPaths(): string[] {
		return Object.keys(this.cache);
	}

	/** Перенести комментарии на новый путь файла. */
	async moveComments(oldPath: string, newPath: string): Promise<void> {
		await this.moveCommentsBatch([{ oldPath, newPath }]);
	}

	/**
	 * Перенести несколько путей одной операцией и одним сохранением.
	 * При коллизии записи назначения сохраняют приоритет по ID, а уникальные
	 * переносимые записи добавляются после них в исходном порядке.
	 */
	async moveCommentsBatch(moves: readonly CommentMove[]): Promise<void> {
		let changed = false;

		// Не делаем await до конца: весь batch сначала применяется к cache.
		for (const { oldPath, newPath } of moves) {
			if (oldPath === newPath) continue;

			const sourceComments = this.cache[oldPath];
			if (!sourceComments) continue;

			const destinationComments = this.cache[newPath] ?? [];
			const mergedComments = new Map<string, SideComment>();
			for (const comment of [...destinationComments, ...sourceComments]) {
				if (!mergedComments.has(comment.id)) {
					mergedComments.set(comment.id, { ...comment, file: newPath });
				}
			}

			this.cache[newPath] = Array.from(mergedComments.values());
			delete this.cache[oldPath];
			changed = true;
		}

		if (changed) {
			await this.save();
		}
	}

	/** Добавить новый комментарий. */
	async addComment(comment: SideComment): Promise<void> {
		const list = this.cache[comment.file] ?? [];
		list.push(comment);
		this.cache[comment.file] = list;
		await this.save();
	}

	/** Обновить существующий комментарий по ID. */
	async updateComment(
		filePath: string,
		id: string,
		updates: Partial<SideComment>,
	): Promise<void> {
		const list = this.cache[filePath];
		if (!list) return;
		const idx = list.findIndex((c) => c.id === id);
		if (idx === -1) return;
		list[idx] = { ...list[idx], ...updates, updatedAt: Date.now() } as SideComment;
		await this.save();
	}

	/** Удалить комментарий по ID. */
	async deleteComment(filePath: string, id: string): Promise<void> {
		const list = this.cache[filePath];
		if (!list) return;
		this.cache[filePath] = list.filter((c) => c.id !== id);
		if (this.cache[filePath].length === 0) {
			delete this.cache[filePath];
		}
		await this.save();
	}

	/** Получить комментарий по ID для указанного файла. */
	getComment(filePath: string, id: string): SideComment | undefined {
		return this.cache[filePath]?.find((c) => c.id === id);
	}
}
