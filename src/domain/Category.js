import { DEFAULT_CATEGORY_COLOR } from "./constants.js";
import {
  generateId,
  isNonEmptyText,
  isValidHexColor,
  sanitizeText,
} from "../utils/validators.js";

/**
 * Entidade de domínio que representa uma categoria (estante) personalizável.
 */
export class Category {
  /**
   * @param {{ id?: string, name: string, color?: string, createdAt?: string, updatedAt?: string }} params
   */
  constructor({ id, name, color = DEFAULT_CATEGORY_COLOR, createdAt, updatedAt }) {
    if (!isNonEmptyText(name)) {
      throw new Error("O nome da categoria é obrigatório.");
    }

    const now = new Date().toISOString();

    this.id = id || generateId("cat");
    this.name = sanitizeText(name);
    this.color = isValidHexColor(color) ? color.trim() : DEFAULT_CATEGORY_COLOR;
    this.createdAt = createdAt || now;
    this.updatedAt = updatedAt || this.createdAt;
  }

  /**
   * Retorna uma nova instância atualizada preservando imutabilidade e atualizando `updatedAt`.
   * @param {{ name?: string, color?: string }} changes
   * @returns {Category}
   */
  withUpdates(changes) {
    return new Category({
      id: this.id,
      name: changes.name ?? this.name,
      color: changes.color ?? this.color,
      createdAt: this.createdAt,
      updatedAt: new Date().toISOString(),
    });
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      color: this.color,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}
