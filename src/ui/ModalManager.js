import {
  BOOK_FORMAT_LABELS,
  DEFAULT_CATEGORY_COLOR,
  READING_STATUS,
  READING_STATUS_LABELS,
} from "../domain/constants.js";
import { getTodayIsoDate } from "../utils/validators.js";
import { openBookDetailsModal } from "./BookDetailsModal.js";
import { openBookFormModal } from "./BookFormModal.js";
import { openMultiEditModalView } from "./MultiEditModal.js";

/**
 * Gerenciador centralizado de diálogos modais acessíveis (formulário completo de livro
 * com busca ISBN/título + scanner de câmera + detecção automática de série/volume,
 * detalhes interativos com progresso, empréstimos e citações, categorias, meta anual
 * e confirmações) e toasts com suporte a Desfazer (Undo).
 */
export class ModalManager {
  constructor() {
    this.backdrop = document.getElementById("modal-backdrop");
    this.titleEl = document.getElementById("modal-title");
    this.bodyEl = document.getElementById("modal-body");
    this.closeBtn = document.getElementById("modal-close");
    this.toastContainer = document.getElementById("toast-container");
    this.onCloseCleanup = null;

    this.#bindGlobalCloseEvents();
  }

  isOpen() {
    return !this.backdrop.hidden;
  }

  /**
   * Abre um modal genérico com conteúdo DOM construído por um módulo externo (OCP).
   * @param {{ title: string, content: HTMLElement, onClose?: () => void }} params
   */
  openCustom({ title, content, onClose }) {
    this.open(title);
    if (typeof onClose === "function") {
      this.onCloseCleanup = onClose;
    }
    this.bodyEl.appendChild(content);
  }

  close() {
    this.#runCleanup();
    this.backdrop.hidden = true;
    this.bodyEl.replaceChildren();
  }

  /**
   * Exibe notificação toast, com suporte opcional a botão de ação (ex.: "Desfazer").
   * @param {string} message
   * @param {string | { type?: string, actionLabel?: string, onAction?: () => void, durationMs?: number }} [typeOrOptions]
   */
  showToast(message, typeOrOptions = "info") {
    const options =
      typeof typeOrOptions === "string"
        ? { type: typeOrOptions }
        : typeOrOptions || {};

    const toast = document.createElement("div");
    toast.className = `toast${options.type === "error" ? " toast--error" : ""}`;

    const text = document.createElement("span");
    text.textContent = message;
    toast.appendChild(text);

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      toast.remove();
    };

    if (options.actionLabel && typeof options.onAction === "function") {
      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.className = "toast__action";
      actionBtn.textContent = options.actionLabel;
      actionBtn.addEventListener("click", () => {
        options.onAction();
        dismiss();
      });
      toast.appendChild(actionBtn);
    }

    this.toastContainer.appendChild(toast);
    const duration =
      options.durationMs === 0
        ? 0
        : options.durationMs || (options.actionLabel ? 6000 : 3400);
    if (duration > 0) {
      window.setTimeout(dismiss, duration);
    }
  }

  /* ------------------------------------------------------------------------
     Modal: Formulário de Livro (ISBN/Título Lookup + Scanner + Todos os Campos)
     ------------------------------------------------------------------------ */

  openBookForm(options) {
    openBookFormModal(this, options);
  }

  /* ------------------------------------------------------------------------
     Modal: Detalhes do Livro (Capa, Progresso Rápido, Empréstimo e Citações)
     ------------------------------------------------------------------------ */

  openBookDetails(options) {
    openBookDetailsModal(this, options);
  }

  /* ------------------------------------------------------------------------
     Modais: Categoria, Meta Anual e Confirmação
     ------------------------------------------------------------------------ */

  openCategoryForm({ category = null, onSubmit }) {
    const isEditing = Boolean(category);
    this.open(isEditing ? "Renomear categoria" : "Nova categoria");

    const form = document.createElement("form");
    form.className = "form-stack";

    const nameField = this.createInputField(
      "Nome da categoria *",
      "name",
      "text",
      category?.name || "",
      true
    );

    const colorField = document.createElement("div");
    colorField.className = "form-field";
    const colorLabel = document.createElement("label");
    colorLabel.className = "form-label";
    colorLabel.htmlFor = "field-color";
    colorLabel.textContent = "Cor da etiqueta";

    const colorInput = document.createElement("input");
    colorInput.id = "field-color";
    colorInput.name = "color";
    colorInput.type = "color";
    colorInput.className = "color-input";
    colorInput.value = category?.color || DEFAULT_CATEGORY_COLOR;

    colorField.append(colorLabel, colorInput);

    const actions = this.createFormActions(isEditing ? "Salvar categoria" : "Criar categoria");

    form.append(nameField, colorField, actions);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const formData = new FormData(form);
      onSubmit({
        name: formData.get("name"),
        color: formData.get("color"),
      });
    });

    this.bodyEl.appendChild(form);
  }

  openGoalForm({ currentGoal, year, onSubmit }) {
    this.open(`Meta de leitura ${year}`);

    const form = document.createElement("form");
    form.className = "form-stack";

    const goalField = this.createInputField(
      `Quantos livros você pretende ler em ${year}?`,
      "annualGoal",
      "number",
      currentGoal,
      true
    );
    const input = goalField.querySelector("input");
    input.min = "1";
    input.max = "1000";

    const actions = this.createFormActions("Salvar meta");
    form.append(goalField, actions);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const formData = new FormData(form);
      onSubmit(formData.get("annualGoal"));
    });

    this.bodyEl.appendChild(form);
  }

  openConfirmDialog({ title, message, confirmLabel = "Confirmar", onConfirm }) {
    this.open(title);

    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    const paragraph = document.createElement("p");
    paragraph.textContent = message;

    const actions = document.createElement("div");
    actions.className = "form-actions";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--ghost";
    cancelBtn.textContent = "Cancelar";
    cancelBtn.addEventListener("click", () => this.close());

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "btn btn--danger";
    confirmBtn.textContent = confirmLabel;
    confirmBtn.addEventListener("click", () => {
      onConfirm();
      this.close();
    });

    actions.append(cancelBtn, confirmBtn);
    wrapper.append(paragraph, actions);
    this.bodyEl.appendChild(wrapper);
  }

  openSmartShelfForm({ categories = [], tagSuggestions = [], onSubmit }) {
    this.open("Nova Estante Inteligente");

    const form = document.createElement("form");
    form.className = "form-stack";

    const intro = document.createElement("p");
    intro.className = "lookup-feedback";
    intro.textContent =
      "Combine critérios abaixo para criar um filtro salvo na barra lateral que se atualiza automaticamente.";

    const nameRow = document.createElement("div");
    nameRow.className = "form-row";
    const nameField = this.createInputField("Nome da estante *", "name", "text", "", true);
    nameField.querySelector("input").placeholder = "Ex.: Não lidos +400 págs.";

    const colorField = document.createElement("div");
    colorField.className = "form-field";
    const colorLabel = document.createElement("label");
    colorLabel.className = "form-label";
    colorLabel.textContent = "Cor do marcador";
    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.name = "color";
    colorInput.className = "color-input";
    colorInput.value = "#6b3fa0";
    colorField.append(colorLabel, colorInput);
    nameRow.append(nameField, colorField);

    const row1 = document.createElement("div");
    row1.className = "form-row";
    const statusField = document.createElement("div");
    statusField.className = "form-field";
    const sLabel = document.createElement("label");
    sLabel.className = "form-label";
    sLabel.textContent = "Status";
    const sSelect = document.createElement("select");
    sSelect.name = "status";
    sSelect.className = "input";
    for (const [val, lbl] of [
      ["all", "Qualquer status"],
      [READING_STATUS.SHELF, "Na estante (não lido)"],
      [READING_STATUS.READING, "Lendo"],
      [READING_STATUS.READ, "Lido"],
      [READING_STATUS.LENT, "Emprestado"],
    ]) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = lbl;
      sSelect.appendChild(opt);
    }
    statusField.append(sLabel, sSelect);

    const catField = this.createCategorySelect(categories, "");
    catField.querySelector("option").textContent = "Qualquer categoria";
    row1.append(statusField, catField);

    const row2 = document.createElement("div");
    row2.className = "form-row";
    const formatField = this.createFormatSelect("");
    const tagField = this.createInputField("Contém a tag (opcional)", "tag", "text", "");
    tagField.querySelector("input").placeholder = tagSuggestions[0] || "Ex.: favorito";
    row2.append(formatField, tagField);

    const row3 = document.createElement("div");
    row3.className = "form-row form-row--three";
    const minPagesField = this.createInputField("Mín. páginas", "minPages", "number", "");
    const maxPagesField = this.createInputField("Máx. páginas", "maxPages", "number", "");
    const minRatingField = this.createInputField("Nota mínima (1-5)", "minRating", "number", "");
    minRatingField.querySelector("input").min = "1";
    minRatingField.querySelector("input").max = "5";
    row3.append(minPagesField, maxPagesField, minRatingField);

    const wishLabel = document.createElement("label");
    wishLabel.className = "checkbox-field";
    const wishCheck = document.createElement("input");
    wishCheck.type = "checkbox";
    wishCheck.name = "isWishlist";
    const wishSpan = document.createElement("span");
    wishSpan.textContent = "Filtrar apenas livros da Lista de Desejos";
    wishLabel.append(wishCheck, wishSpan);

    const actions = this.createFormActions("Salvar Estante Inteligente");
    form.append(intro, nameRow, row1, row2, row3, wishLabel, actions);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      onSubmit({
        name: fd.get("name"),
        color: fd.get("color"),
        criteria: {
          status: fd.get("status") || "all",
          categoryId: fd.get("categoryId") || "",
          format: fd.get("format") || "",
          tag: fd.get("tag") || "",
          minPages: fd.get("minPages") || null,
          maxPages: fd.get("maxPages") || null,
          minRating: fd.get("minRating") || null,
          isWishlist: wishCheck.checked,
        },
      });
    });

    this.bodyEl.appendChild(form);
  }

  openBulkEditModal({
    selectedCount,
    categories = [],
    locationSuggestions = [],
    onSubmit,
  }) {
    this.open(`Editar ${selectedCount} ${selectedCount === 1 ? "livro" : "livros"} em massa`);

    const form = document.createElement("form");
    form.className = "form-stack";

    const intro = document.createElement("p");
    intro.className = "lookup-feedback";
    intro.textContent =
      "Preencha apenas os campos que deseja alterar. Campos deixados em branco permanecerão intactos.";

    const catField = document.createElement("div");
    catField.className = "form-field";
    const catLabel = document.createElement("label");
    catLabel.className = "form-label";
    catLabel.textContent = "Mover para categoria";
    const catSelect = document.createElement("select");
    catSelect.name = "categoryId";
    catSelect.className = "input";
    for (const [val, lbl] of [
      ["__KEEP__", "— Manter categoria atual —"],
      ["", "Sem categoria"],
      ...categories.map((c) => [c.id, c.name]),
    ]) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = lbl;
      catSelect.appendChild(opt);
    }
    catField.append(catLabel, catSelect);

    const locField = this.createInputField(
      "Atribuir localização física na estante (deixe vazio para manter)",
      "shelfLocation",
      "text",
      ""
    );
    locField.querySelector("input").placeholder = locationSuggestions[0] || "Ex.: Sala • Prateleira 2";

    const fmtField = document.createElement("div");
    fmtField.className = "form-field";
    const fmtLabel = document.createElement("label");
    fmtLabel.className = "form-label";
    fmtLabel.textContent = "Definir formato";
    const fmtSelect = document.createElement("select");
    fmtSelect.name = "format";
    fmtSelect.className = "input";
    for (const [val, lbl] of [
      ["__KEEP__", "— Manter formato atual —"],
      ...Object.entries(BOOK_FORMAT_LABELS),
    ]) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = lbl;
      fmtSelect.appendChild(opt);
    }
    fmtField.append(fmtLabel, fmtSelect);

    const tagsField = this.createInputField(
      "Adicionar tags (separadas por vírgula)",
      "addTags",
      "text",
      ""
    );
    tagsField.querySelector("input").placeholder = "Ex.: estante-sala, coleção";

    const actions = this.createFormActions("Aplicar alterações");
    form.append(intro, catField, locField, fmtField, tagsField, actions);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      const rawCat = fd.get("categoryId");
      const rawLoc = String(fd.get("shelfLocation") || "").trim();
      const rawFmt = fd.get("format");
      const rawTags = String(fd.get("addTags") || "").trim();

      onSubmit({
        categoryId: rawCat === "__KEEP__" ? undefined : rawCat,
        shelfLocation: rawLoc ? rawLoc : undefined,
        format: rawFmt === "__KEEP__" ? undefined : rawFmt,
        addTags: rawTags ? rawTags : [],
      });
    });

    this.bodyEl.appendChild(form);
  }

  createFormatSelect(selectedFormat) {
    const field = document.createElement("div");
    field.className = "form-field";

    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = "field-format";
    label.textContent = "Formato";

    const select = document.createElement("select");
    select.id = "field-format";
    select.name = "format";
    select.className = "input";

    const noneOpt = document.createElement("option");
    noneOpt.value = "";
    noneOpt.textContent = "Não informado";
    select.appendChild(noneOpt);

    for (const [val, lbl] of Object.entries(BOOK_FORMAT_LABELS)) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = lbl;
      opt.selected = val === selectedFormat;
      select.appendChild(opt);
    }

    field.append(label, select);
    return field;
  }

  /* ------------------------------------------------------------------------
     Auxiliares Internos
     ------------------------------------------------------------------------ */

  open(title) {
    this.#runCleanup();
    this.titleEl.textContent = title;
    this.bodyEl.replaceChildren();
    this.backdrop.hidden = false;
  }

  #runCleanup() {
    if (typeof this.onCloseCleanup === "function") {
      const fn = this.onCloseCleanup;
      this.onCloseCleanup = null;
      try {
        fn();
      } catch {
        // Ignora erro na rotina de limpeza
      }
    }
  }

  #bindGlobalCloseEvents() {
    this.closeBtn.addEventListener("click", () => this.close());
    this.backdrop.addEventListener("click", (event) => {
      if (event.target === this.backdrop) {
        this.close();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !this.backdrop.hidden) {
        this.close();
      }
    });
  }

  renderCoverPreview(container, coverUrl, title) {
    container.replaceChildren();

    const createPlaceholder = () => {
      const box = document.createElement("div");
      box.className = "book-cover__placeholder";
      box.style.setProperty("--cover-accent", DEFAULT_CATEGORY_COLOR);
      const initials = document.createElement("span");
      initials.className = "book-cover__initials";
      const words = String(title || "MB")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      initials.textContent =
        words.length >= 2
          ? `${words[0][0]}${words[1][0]}`.toUpperCase()
          : (words[0] || "MB").slice(0, 2).toUpperCase();
      box.appendChild(initials);
      return box;
    };

    if (!coverUrl) {
      container.appendChild(createPlaceholder());
      return;
    }

    const img = document.createElement("img");
    img.className = "book-cover__img";
    img.src = coverUrl;
    img.alt = title ? `Prévia da capa de ${title}` : "Prévia da capa";
    img.addEventListener(
      "error",
      () => {
        container.replaceChildren(createPlaceholder());
      },
      { once: true }
    );
    container.appendChild(img);
  }

  createRatingPicker(initialValue) {
    let selected = initialValue || null;

    const field = document.createElement("div");
    field.className = "form-field";

    const label = document.createElement("span");
    label.className = "form-label";
    label.textContent = "Avaliação (1 a 5 estrelas)";

    const picker = document.createElement("div");
    picker.className = "rating-picker";

    const starButtons = [];
    const renderStars = () => {
      starButtons.forEach((btn, idx) => {
        const starVal = idx + 1;
        const active = selected !== null && starVal <= selected;
        btn.classList.toggle("is-filled", active);
        btn.textContent = active ? "★" : "☆";
        btn.setAttribute("aria-pressed", String(selected === starVal));
      });
    };

    for (let i = 1; i <= 5; i += 1) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rating-picker__btn";
      btn.setAttribute("aria-label", `${i} ${i === 1 ? "estrela" : "estrelas"}`);
      btn.addEventListener("click", () => {
        selected = selected === i ? null : i;
        renderStars();
      });
      starButtons.push(btn);
      picker.appendChild(btn);
    }

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "btn btn--ghost btn--sm";
    clearBtn.textContent = "Sem nota";
    clearBtn.addEventListener("click", () => {
      selected = null;
      renderStars();
    });
    picker.appendChild(clearBtn);

    renderStars();
    field.append(label, picker);

    return {
      element: field,
      getValue: () => selected,
    };
  }

  createInputField(labelText, name, type, value, required = false) {
    const field = document.createElement("div");
    field.className = "form-field";

    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = `field-${name}`;
    label.textContent = labelText;

    const input = document.createElement("input");
    input.id = `field-${name}`;
    input.name = name;
    input.type = type;
    input.className = "input";
    input.value = value ?? "";
    input.required = required;

    field.append(label, input);
    return field;
  }

  createTextareaField(labelText, name, value) {
    const field = document.createElement("div");
    field.className = "form-field";

    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = `field-${name}`;
    label.textContent = labelText;

    const textarea = document.createElement("textarea");
    textarea.id = `field-${name}`;
    textarea.name = name;
    textarea.className = "textarea";
    textarea.value = value || "";

    field.append(label, textarea);
    return field;
  }

  createCategorySelect(categories, selectedId) {
    const field = document.createElement("div");
    field.className = "form-field";

    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = "field-categoryId";
    label.textContent = "Categoria";

    const select = document.createElement("select");
    select.id = "field-categoryId";
    select.name = "categoryId";
    select.className = "input";

    const noneOption = document.createElement("option");
    noneOption.value = "";
    noneOption.textContent = "Sem categoria";
    select.appendChild(noneOption);

    for (const category of categories) {
      const option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.name;
      option.selected = category.id === selectedId;
      select.appendChild(option);
    }

    field.append(label, select);
    return field;
  }

  createStatusSelect(selectedStatus) {
    const field = document.createElement("div");
    field.className = "form-field";

    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = "field-status";
    label.textContent = "Status de leitura";

    const select = document.createElement("select");
    select.id = "field-status";
    select.name = "status";
    select.className = "input";

    for (const [statusValue, statusLabel] of Object.entries(READING_STATUS_LABELS)) {
      const option = document.createElement("option");
      option.value = statusValue;
      option.textContent = statusLabel;
      option.selected = statusValue === selectedStatus;
      select.appendChild(option);
    }

    field.append(label, select);
    return field;
  }

  createFormActions(submitLabel) {
    const actions = document.createElement("div");
    actions.className = "form-actions";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--ghost";
    cancelBtn.textContent = "Cancelar";
    cancelBtn.addEventListener("click", () => this.close());

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn btn--primary";
    submitBtn.textContent = submitLabel;

    actions.append(cancelBtn, submitBtn);
    return actions;
  }

  openMultiEditModal(options) {
    openMultiEditModalView(this, options);
  }

  createSelectField(labelText, name, options = [], selectedValue = "") {
    const field = document.createElement("div");
    field.className = "form-field";

    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = `field-multi-${name}`;
    label.textContent = labelText;

    const select = document.createElement("select");
    select.id = `field-multi-${name}`;
    select.name = name;
    select.className = "input";

    for (const item of options) {
      const opt = document.createElement("option");
      opt.value = item.value;
      opt.textContent = item.label;
      opt.selected = item.value === selectedValue;
      select.appendChild(opt);
    }

    field.append(label, select);
    return field;
  }

  openReadingSessionModal({ books = [], onSubmit }) {
    this.open("Registrar sessão de leitura");

    const eligible = books.filter((b) => !b.isWishlist);
    if (eligible.length === 0) {
      const empty = document.createElement("p");
      empty.className = "lookup-feedback";
      empty.textContent = "Cadastre pelo menos um livro na estante para registrar sessões de leitura.";
      this.bodyEl.appendChild(empty);
      return;
    }

    const form = document.createElement("form");
    form.className = "form-stack";

    const sorted = [...eligible].sort((a, b) => {
      const aReading = a.status === READING_STATUS.READING ? 0 : 1;
      const bReading = b.status === READING_STATUS.READING ? 0 : 1;
      if (aReading !== bReading) return aReading - bReading;
      return a.title.localeCompare(b.title, "pt-BR");
    });

    const bookField = this.createSelectField(
      "Livro lido *",
      "bookId",
      sorted.map((b) => ({
        value: b.id,
        label: `${b.title}${b.pages ? ` (${b.currentPage || 0}/${b.pages} págs.)` : ""}`,
      })),
      sorted[0].id
    );

    const row = document.createElement("div");
    row.className = "form-row";
    const pagesField = this.createInputField("Páginas lidas *", "pagesDelta", "number", "20", true);
    pagesField.querySelector("input").min = "1";
    const dateField = this.createInputField("Data da leitura *", "date", "date", getTodayIsoDate(), true);
    row.append(pagesField, dateField);

    const actions = this.createFormActions("Salvar sessão");
    form.append(bookField, row, actions);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      onSubmit({
        bookId: fd.get("bookId"),
        pagesDelta: Number.parseInt(String(fd.get("pagesDelta") || "0"), 10),
        date: fd.get("date") || getTodayIsoDate(),
      });
    });

    this.bodyEl.appendChild(form);
  }

}
