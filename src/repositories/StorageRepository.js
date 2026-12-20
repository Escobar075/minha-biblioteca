import { DEFAULT_ANNUAL_GOAL, STORAGE_KEYS } from "../domain/constants.js";
import { stripDangerousKeys } from "../utils/validators.js";

/**
 * Repositório responsável exclusivamente pela persistência local (books, categories, settings)
 * e serialização/desserialização segura de backup JSON (v2 retrocompatível com v1).
 */
export class StorageRepository {
  /**
   * @param {Storage} storageEngine
   */
  constructor(storageEngine = window.localStorage) {
    this.storage = storageEngine;
  }

  loadBooks() {
    return this.#readArray(STORAGE_KEYS.BOOKS);
  }

  saveBooks(books) {
    this.#writeJson(STORAGE_KEYS.BOOKS, books);
  }

  loadCategories() {
    return this.#readArray(STORAGE_KEYS.CATEGORIES);
  }

  saveCategories(categories) {
    this.#writeJson(STORAGE_KEYS.CATEGORIES, categories);
  }

  loadSettings() {
    const defaults = {
      annualGoal: DEFAULT_ANNUAL_GOAL,
      theme: null,
    };

    try {
      const raw = this.storage.getItem(STORAGE_KEYS.SETTINGS);
      if (!raw) {
        return defaults;
      }
      const parsed = stripDangerousKeys(JSON.parse(raw));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return defaults;
      }
      return {
        ...defaults,
        ...parsed,
      };
    } catch {
      return defaults;
    }
  }

  saveSettings(settings) {
    this.#writeJson(STORAGE_KEYS.SETTINGS, settings);
  }

  exportSnapshot() {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 2,
      settings: this.loadSettings(),
      categories: this.loadCategories(),
      books: this.loadBooks(),
    };
    return JSON.stringify(payload, null, 2);
  }

  parseSnapshot(rawJson) {
    let parsed;
    try {
      parsed = stripDangerousKeys(JSON.parse(rawJson));
    } catch {
      throw new Error("O arquivo selecionado não contém um JSON válido.");
    }

    if (!parsed || !Array.isArray(parsed.books) || !Array.isArray(parsed.categories)) {
      throw new Error("Estrutura de backup inválida: listas de livros e categorias ausentes.");
    }

    const settings =
      parsed.settings && typeof parsed.settings === "object" && !Array.isArray(parsed.settings)
        ? parsed.settings
        : null;

    return {
      categories: parsed.categories,
      books: parsed.books,
      settings,
    };
  }

  #readArray(key) {
    try {
      const raw = this.storage.getItem(key);
      if (!raw) {
        return [];
      }
      const parsed = stripDangerousKeys(JSON.parse(raw));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  #writeJson(key, data) {
    this.storage.setItem(key, JSON.stringify(data));
  }
}
