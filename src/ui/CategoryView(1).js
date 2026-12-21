import { VIRTUAL_CATEGORIES } from "../domain/constants.js";

/**
 * Componente de visualização da barra lateral de categorias, Séries e Lista de Desejos.
 * Constrói nós DOM de forma segura (sem innerHTML com dados do usuário).
 */
export class CategoryView {
  constructor(container, handlers) {
    this.container = container;
    this.handlers = handlers;
  }

  render({ categories, counts, activeCategoryId }) {
    this.container.replaceChildren();

    const fragment = document.createDocumentFragment();

    fragment.appendChild(
      this.#createItem({
        id: VIRTUAL_CATEGORIES.ALL,
        name: "Todos os livros",
        color: "#2f5249",
        count: counts[VIRTUAL_CATEGORIES.ALL] || 0,
        isActive: activeCategoryId === VIRTUAL_CATEGORIES.ALL,
        isEditable: false,
      })
    );

    fragment.appendChild(
      this.#createItem({
        id: VIRTUAL_CATEGORIES.SERIES,
        name: "Séries e Coleções",
        color: "#3b6ea5",
        count: counts[VIRTUAL_CATEGORIES.SERIES] || 0,
        isActive: activeCategoryId === VIRTUAL_CATEGORIES.SERIES,
        isEditable: false,
      })
    );

    fragment.appendChild(
      this.#createItem({
        id: VIRTUAL_CATEGORIES.UNCATEGORIZED,
        name: "Sem categoria",
        color: "#9a9186",
        count: counts[VIRTUAL_CATEGORIES.UNCATEGORIZED] || 0,
        isActive: activeCategoryId === VIRTUAL_CATEGORIES.UNCATEGORIZED,
        isEditable: false,
      })
    );

    fragment.appendChild(
      this.#createItem({
        id: VIRTUAL_CATEGORIES.WISHLIST,
        name: "Lista de Desejos",
        color: "#b85d3b",
        count: counts[VIRTUAL_CATEGORIES.WISHLIST] || 0,
        isActive: activeCategoryId === VIRTUAL_CATEGORIES.WISHLIST,
        isEditable: false,
        extraClass: "category-item--wishlist",
      })
    );

    if (categories.length > 0) {
      const divider = document.createElement("hr");
      divider.className = "sidebar__divider";
      fragment.appendChild(divider);
    }

    for (const category of categories) {
      fragment.appendChild(
        this.#createItem({
          id: category.id,
          name: category.name,
          color: category.color,
          count: counts[category.id] || 0,
          isActive: activeCategoryId === category.id,
          isEditable: true,
        })
      );
    }

    this.container.appendChild(fragment);
  }

  #createItem({ id, name, color, count, isActive, isEditable, extraClass = "" }) {
    const row = document.createElement("div");
    row.className = ["category-item", extraClass, isActive ? "is-active" : ""]
      .filter(Boolean)
      .join(" ");

    const selectBtn = document.createElement("button");
    selectBtn.type = "button";
    selectBtn.className = "category-item__main";
    selectBtn.addEventListener("click", () => this.handlers.onSelect(id));

    const dot = document.createElement("span");
    dot.className = "category-item__dot";
    dot.style.backgroundColor = color;
    dot.setAttribute("aria-hidden", "true");

    const label = document.createElement("span");
    label.className = "category-item__name";
    label.textContent = name;

    selectBtn.append(dot, label);

    const meta = document.createElement("div");
    meta.className = "category-item__meta";

    if (isEditable) {
      const actions = document.createElement("div");
      actions.className = "category-item__actions";

      const renameBtn = document.createElement("button");
      renameBtn.type = "button";
      renameBtn.className = "icon-btn";
      renameBtn.title = "Renomear categoria";
      renameBtn.setAttribute("aria-label", `Renomear categoria ${name}`);
      renameBtn.textContent = "Editar";
      renameBtn.addEventListener("click", () => this.handlers.onRename(id));

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "icon-btn icon-btn--danger";
      deleteBtn.title = "Excluir categoria";
      deleteBtn.setAttribute("aria-label", `Excluir categoria ${name}`);
      deleteBtn.textContent = "Excluir";
      deleteBtn.addEventListener("click", () => this.handlers.onDelete(id));

      actions.append(renameBtn, deleteBtn);
      meta.appendChild(actions);
    }

    const badge = document.createElement("span");
    badge.className = "category-item__count";
    badge.textContent = String(count);

    meta.appendChild(badge);
    row.append(selectBtn, meta);

    return row;
  }
}
