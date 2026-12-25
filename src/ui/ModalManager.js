import {
  BOOK_FORMAT_LABELS,
  DEFAULT_CATEGORY_COLOR,
  READING_STATUS,
  READING_STATUS_LABELS,
} from "../domain/constants.js";
import { resolveSeriesAgainstLibrary } from "../services/BookLookupService.js";
import {
  formatCurrencyBrl,
  formatDatePtBr,
  getIdentifierLabel,
  getTodayIsoDate,
  parsePublicationCode,
} from "../utils/validators.js";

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
    this.#open(title);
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
    const duration = options.durationMs || (options.actionLabel ? 6000 : 3400);
    window.setTimeout(dismiss, duration);
  }

  /* ------------------------------------------------------------------------
     Modal: Formulário de Livro (ISBN/Título Lookup + Scanner + Todos os Campos)
     ------------------------------------------------------------------------ */

  openBookForm({
    book = null,
    categories = [],
    defaultWishlist = false,
    defaultSeriesName = "",
    defaultSeriesVolume = "",
    tagSuggestions = [],
    seriesSuggestions = [],
    existingSeriesSummary = [],
    locationSuggestions = [],
    canUploadCover = false,
    onUploadCover = null,
    onLookup,
    onLookupManga = null,
    onStartScan,
    onStopScan,
    onSubmit,
  }) {
    const isEditing = Boolean(book);
    this.#open(isEditing ? "Editar livro" : "Adicionar novo livro");

    if (typeof onStopScan === "function") {
      this.onCloseCleanup = () => onStopScan();
    }

    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    // --- Painel de Busca Automática (ISBN/Título) e Scanner de Câmera ---
    const lookupPanel = document.createElement("div");
    lookupPanel.className = "lookup-panel";

    const lookupHeader = document.createElement("div");
    lookupHeader.className = "lookup-panel__header";

    const lookupTitle = document.createElement("span");
    lookupTitle.className = "form-label";
    lookupTitle.textContent = "Preenchimento automático (ISBN, ISSN ou título)";

    const scanBtn = document.createElement("button");
    scanBtn.type = "button";
    scanBtn.className = "btn btn--secondary btn--sm";
    scanBtn.textContent = "Escanear código de barras";
    lookupHeader.append(lookupTitle, scanBtn);

    const lookupBar = document.createElement("div");
    lookupBar.className = "lookup-bar";

    const lookupInput = document.createElement("input");
    lookupInput.type = "search";
    lookupInput.className = "input";
    lookupInput.placeholder = "Ex.: 9788576082675, 9771519413001 00002 ou título";
    lookupInput.value = book?.isbn || "";

    const lookupBtn = document.createElement("button");
    lookupBtn.type = "button";
    lookupBtn.className = "btn btn--primary btn--sm";
    lookupBtn.textContent = "Buscar";

    const mangaLookupBtn = document.createElement("button");
    mangaLookupBtn.type = "button";
    mangaLookupBtn.className = "btn btn--secondary btn--sm";
    mangaLookupBtn.textContent = "Mangá (MAL)";
    mangaLookupBtn.title = "Buscar mangá/HQ no MyAnimeList (Jikan) com capa HD e total de volumes";
    mangaLookupBtn.hidden = typeof onLookupManga !== "function";

    lookupBar.append(lookupInput, lookupBtn, mangaLookupBtn);

    const lookupFeedback = document.createElement("p");
    lookupFeedback.className = "lookup-feedback";
    lookupFeedback.hidden = true;

    const lookupResults = document.createElement("div");
    lookupResults.className = "lookup-results";
    lookupResults.hidden = true;

    // Container do Scanner de Câmera
    const scannerBox = document.createElement("div");
    scannerBox.className = "scanner-box";
    scannerBox.hidden = true;

    const scannerViewport = document.createElement("div");
    scannerViewport.className = "scanner-viewport";

    const scannerControls = document.createElement("div");
    scannerControls.className = "scanner-controls";
    const scannerHint = document.createElement("span");
    scannerHint.className = "lookup-feedback";
    scannerHint.textContent = "Aponte a câmera para o código de barras ISBN na contracapa.";
    const stopScanBtn = document.createElement("button");
    stopScanBtn.type = "button";
    stopScanBtn.className = "btn btn--ghost btn--sm";
    stopScanBtn.textContent = "Fechar câmera";
    scannerControls.append(scannerHint, stopScanBtn);

    scannerBox.append(scannerViewport, scannerControls);
    lookupPanel.append(lookupHeader, lookupBar, scannerBox, lookupFeedback, lookupResults);

    // --- Formulário Principal ---
    const form = document.createElement("form");
    form.className = "form-stack";

    // Pré-visualização de capa + Título & Autor
    const identityRow = document.createElement("div");
    identityRow.className = "form-identity-row";

    const coverPreview = document.createElement("div");
    coverPreview.className = "cover-preview";

    const identityFields = document.createElement("div");
    identityFields.className = "form-stack";
    identityFields.style.gap = "0.75rem";

    const titleField = this.#createInputField("Título *", "title", "text", book?.title || "", true);
    const authorField = this.#createInputField("Autor *", "author", "text", book?.author || "", true);
    identityFields.append(titleField, authorField);
    identityRow.append(coverPreview, identityFields);

    // Toggle Lista de Desejos
    const wishlistRow = document.createElement("label");
    wishlistRow.className = "checkbox-field";
    const wishlistCheckbox = document.createElement("input");
    wishlistCheckbox.type = "checkbox";
    wishlistCheckbox.name = "isWishlist";
    wishlistCheckbox.checked = isEditing ? Boolean(book.isWishlist) : Boolean(defaultWishlist);
    const wishlistText = document.createElement("span");
    wishlistText.textContent = "Salvar na Lista de Desejos (ainda quero comprar)";
    wishlistRow.append(wishlistCheckbox, wishlistText);

    // Categoria & Status
    const rowCatStatus = document.createElement("div");
    rowCatStatus.className = "form-row";
    const categoryField = this.#createCategorySelect(categories, book?.categoryId || "");
    const statusField = this.#createStatusSelect(book?.status || READING_STATUS.SHELF);
    const statusSelect = statusField.querySelector("select");
    rowCatStatus.append(categoryField, statusField);

    // Localização Física na Estante (ex.: Sala — Prateleira 2)
    const locationField = this.#createInputField(
      "Localização física na estante (opcional)",
      "shelfLocation",
      "text",
      book?.shelfLocation || ""
    );
    const locationInput = locationField.querySelector("input");
    locationInput.placeholder = "Ex.: Sala • Estante A (Prateleira 2)";

    if (locationSuggestions.length > 0) {
      const locListId = "shelf-locations-suggestions";
      const datalist = document.createElement("datalist");
      datalist.id = locListId;
      for (const loc of locationSuggestions) {
        const opt = document.createElement("option");
        opt.value = loc;
        datalist.appendChild(opt);
      }
      locationInput.setAttribute("list", locListId);
      locationField.appendChild(datalist);
    }

    // Seção: Série / Coleção (opcional)
    const seriesSection = document.createElement("div");
    seriesSection.className = "form-subsection";

    const seriesTitle = document.createElement("div");
    seriesTitle.className = "form-subsection__title";
    seriesTitle.textContent = "Série ou Coleção (opcional)";

    const seriesRow = document.createElement("div");
    seriesRow.className = "form-row form-row--series";

    const seriesNameField = this.#createInputField(
      "Nome da série",
      "seriesName",
      "text",
      book?.seriesName || defaultSeriesName || ""
    );
    const seriesNameInput = seriesNameField.querySelector("input");
    seriesNameInput.placeholder = "Ex.: Crônicas de Duna";

    if (seriesSuggestions.length > 0) {
      const datalistId = "series-suggestions-list";
      const datalist = document.createElement("datalist");
      datalist.id = datalistId;
      for (const sName of seriesSuggestions) {
        const opt = document.createElement("option");
        opt.value = sName;
        datalist.appendChild(opt);
      }
      seriesNameInput.setAttribute("list", datalistId);
      seriesNameField.appendChild(datalist);
    }

    const seriesVolField = this.#createInputField(
      "Volume (#)",
      "seriesVolume",
      "number",
      book?.seriesVolume ?? defaultSeriesVolume ?? ""
    );
    const seriesVolInput = seriesVolField.querySelector("input");
    seriesVolInput.min = "0.1";
    seriesVolInput.step = "any";
    seriesVolInput.placeholder = "1";

    const seriesTotalField = this.#createInputField(
      "Total vols.",
      "seriesTotalVolumes",
      "number",
      book?.seriesTotalVolumes ?? ""
    );
    const seriesTotalInput = seriesTotalField.querySelector("input");
    seriesTotalInput.min = "1";
    seriesTotalInput.placeholder = "3";

    const syncSeriesTotalFromExisting = () => {
    const typed = seriesNameInput.value.trim().toLowerCase();
    if (!typed) {
      if (seriesTotalInput.dataset.autoFilled === "true") {
        seriesTotalInput.value = "";
        delete seriesTotalInput.dataset.autoFilled;
      }
      return;
    }

    const match = (existingSeriesSummary || []).find(
      (entry) => String(entry?.name || "").trim().toLowerCase() === typed
    );
    if (!match) return;

    const knownTotal = match.declaredTotal ?? match.totalExpected ?? match.books?.length ?? null;
    const canOverwrite =
      !seriesTotalInput.value.trim() || seriesTotalInput.dataset.autoFilled === "true";

    if (knownTotal !== null && canOverwrite) {
      seriesTotalInput.value = String(knownTotal);
      seriesTotalInput.dataset.autoFilled = "true";
    }
  };

  seriesTotalInput.addEventListener("input", () => {
    delete seriesTotalInput.dataset.autoFilled;
  });
  seriesNameInput.addEventListener("input", syncSeriesTotalFromExisting);
  seriesNameInput.addEventListener("change", syncSeriesTotalFromExisting);

  if (!isEditing && seriesNameInput.value.trim() && !seriesTotalInput.value.trim()) {
    syncSeriesTotalFromExisting();
  }

  seriesRow.append(seriesNameField, seriesVolField, seriesTotalField);
  seriesSection.append(seriesTitle, seriesRow);

    // Seção Condicional: Controle de Empréstimo
    const loanSection = document.createElement("div");
    loanSection.className = "form-subsection form-subsection--loan";

    const loanTitle = document.createElement("div");
    loanTitle.className = "form-subsection__title";
    loanTitle.textContent = "Dados do empréstimo";

    const lentToField = this.#createInputField(
      "Emprestado para",
      "lentTo",
      "text",
      book?.loan?.lentTo || ""
    );
    const loanDatesRow = document.createElement("div");
    loanDatesRow.className = "form-row";
    const lentAtField = this.#createInputField(
      "Data do empréstimo",
      "lentAt",
      "date",
      book?.loan?.lentAt || ""
    );
    const dueDateField = this.#createInputField(
      "Previsão de devolução",
      "dueDate",
      "date",
      book?.loan?.dueDate || ""
    );
    loanDatesRow.append(lentAtField, dueDateField);
    loanSection.append(loanTitle, lentToField, loanDatesRow);

    // Ano, Páginas e Página Atual
    const rowMetrics = document.createElement("div");
    rowMetrics.className = "form-row form-row--three";
    const yearField = this.#createInputField("Ano", "year", "number", book?.year ?? "");
    const pagesField = this.#createInputField("Total de págs.", "pages", "number", book?.pages ?? "");
    const currentPageField = this.#createInputField(
      "Página atual",
      "currentPage",
      "number",
      book?.currentPage ?? ""
    );
    rowMetrics.append(yearField, pagesField, currentPageField);

    // Seção de Leitura (Avaliação + Datas)
    const readingSection = document.createElement("div");
    readingSection.className = "form-subsection";

    const ratingControl = this.#createRatingPicker(book?.rating ?? null);

    const rowReadingDates = document.createElement("div");
    rowReadingDates.className = "form-row";
    const startedAtField = this.#createInputField(
      "Início da leitura",
      "startedAt",
      "date",
      book?.startedAt || ""
    );
    const finishedAtField = this.#createInputField(
      "Término da leitura",
      "finishedAt",
      "date",
      book?.finishedAt || ""
    );
    rowReadingDates.append(startedAtField, finishedAtField);
    readingSection.append(ratingControl.element, rowReadingDates);

    // Tags Múltiplas + Sugestões Clicáveis
    const tagsField = this.#createInputField(
      "Tags (separadas por vírgula)",
      "tags",
      "text",
      Array.isArray(book?.tags) ? book.tags.join(", ") : ""
    );
    const tagsInput = tagsField.querySelector("input");
    tagsInput.placeholder = "Ex.: favorito, capa dura, autografado";

    if (tagSuggestions.length > 0) {
      const suggestionsBar = document.createElement("div");
      suggestionsBar.className = "tag-suggestions";
      for (const suggestion of tagSuggestions) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "tag-chip";
        chip.textContent = `+ #${suggestion}`;
        chip.addEventListener("click", () => {
          const currentTags = tagsInput.value
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);
          if (!currentTags.some((t) => t.toLowerCase() === suggestion.toLowerCase())) {
            currentTags.push(suggestion);
            tagsInput.value = currentTags.join(", ");
          }
        });
        suggestionsBar.appendChild(chip);
      }
      tagsField.appendChild(suggestionsBar);
    }

    // ISBN, URL da Capa e Upload de Foto/Capa Própria (Cloud Storage)
    const rowIdentifiers = document.createElement("div");
    rowIdentifiers.className = "form-row";
    const isbnField = this.#createInputField("ISBN / ISSN", "isbn", "text", book?.isbn || "");
    const coverUrlField = this.#createInputField(
      "URL da capa (HTTPS)",
      "coverUrl",
      "url",
      book?.coverUrl || ""
    );
    rowIdentifiers.append(isbnField, coverUrlField);

    const coverUploadRow = document.createElement("div");
    coverUploadRow.className = "cover-upload-row";

    const coverFileLabel = document.createElement("label");
    coverFileLabel.className = "btn btn--secondary btn--sm file-upload-label";
    coverFileLabel.textContent = canUploadCover
      ? "Fotografar / Enviar capa para nuvem"
      : "Enviar capa própria (requer login)";

    const coverFileInput = document.createElement("input");
    coverFileInput.type = "file";
    coverFileInput.accept = "image/*";
    coverFileInput.setAttribute("capture", "environment");
    coverFileInput.hidden = true;
    coverFileLabel.appendChild(coverFileInput);

    const coverUploadStatus = document.createElement("span");
    coverUploadStatus.className = "lookup-feedback";
    coverUploadStatus.textContent = canUploadCover
      ? "Comprime automaticamente e salva no seu Supabase Storage."
      : "Entre na sua conta Supabase para hospedar fotos da câmera na nuvem.";

    coverUploadRow.append(coverFileLabel, coverUploadStatus);

    // Seção: Coleção & Orçamento (opcional)
    const collectionSection = document.createElement("div");
    collectionSection.className = "form-subsection";

    const collTitle = document.createElement("div");
    collTitle.className = "form-subsection__title";
    collTitle.textContent = "Coleção & Orçamento (opcional)";

    const collRow1 = document.createElement("div");
    collRow1.className = "form-row";
    const formatField = this.#createFormatSelect(book?.format || "");
    const publisherField = this.#createInputField(
      "Editora",
      "publisher",
      "text",
      book?.publisher || ""
    );
    publisherField.querySelector("input").placeholder = "Ex.: Galera Record, JBC, Companhia";
    collRow1.append(formatField, publisherField);

    const collRow2 = document.createElement("div");
    collRow2.className = "form-row form-row--three";
    const priceField = this.#createInputField(
      "Valor pago (R$)",
      "price",
      "text",
      book?.price !== null && book?.price !== undefined ? String(book.price).replace(".", ",") : ""
    );
    priceField.querySelector("input").placeholder = "Ex.: 29,90";
    const coverPriceField = this.#createInputField(
      "Preço de capa (R$)",
      "coverPrice",
      "text",
      book?.coverPrice !== null && book?.coverPrice !== undefined
        ? String(book.coverPrice).replace(".", ",")
        : ""
    );
    coverPriceField.querySelector("input").placeholder = "Ex.: 39,90";
    const purchasedAtField = this.#createInputField(
      "Data de compra",
      "purchasedAt",
      "date",
      book?.purchasedAt || ""
    );
    collRow2.append(priceField, coverPriceField, purchasedAtField);
    collectionSection.append(collTitle, collRow1, collRow2);

    const notesField = this.#createTextareaField("Notas pessoais", "notes", book?.notes || "");
    const actions = this.#createFormActions(isEditing ? "Salvar alterações" : "Cadastrar livro");

    form.append(
      identityRow,
      wishlistRow,
      rowCatStatus,
      locationField,
      seriesSection,
      loanSection,
      rowMetrics,
      readingSection,
      tagsField,
      rowIdentifiers,
      coverUploadRow,
      collectionSection,
      notesField,
      actions
    );

    // Referências diretas dos inputs para preenchimento automático
    const titleInput = titleField.querySelector("input");
    const authorInput = authorField.querySelector("input");
    const yearInput = yearField.querySelector("input");
    const pagesInput = pagesField.querySelector("input");
    const isbnInput = isbnField.querySelector("input");
    const coverUrlInput = coverUrlField.querySelector("input");
    const lentAtInput = lentAtField.querySelector("input");

    const updateCoverPreview = () => {
      this.#renderCoverPreview(coverPreview, coverUrlInput.value.trim(), titleInput.value.trim());
    };
    updateCoverPreview();
    coverUrlInput.addEventListener("input", updateCoverPreview);
    titleInput.addEventListener("input", updateCoverPreview);

    coverFileInput.addEventListener("change", async (event) => {
      const [file] = event.target.files || [];
      event.target.value = "";
      if (!file) return;

      if (typeof onUploadCover !== "function") {
        this.showToast("Entre na sua conta Supabase para enviar capas próprias.", "error");
        return;
      }

      coverUploadStatus.textContent = "Otimizando e enviando imagem da capa...";
      try {
        const uploadedUrl = await onUploadCover(file, book?.id || "new-book");
        coverUrlInput.value = uploadedUrl;
        updateCoverPreview();
        coverUploadStatus.textContent = "Capa enviada com sucesso para a nuvem!";
        this.showToast("Capa enviada e vinculada ao livro!");
      } catch (error) {
        coverUploadStatus.textContent = error.message || "Falha ao enviar capa.";
        this.showToast(error.message || "Falha ao enviar capa.", "error");
      }
    });

    const syncVisibility = () => {
      const isWish = wishlistCheckbox.checked;
      statusField.hidden = isWish;
      locationField.hidden = isWish;
      currentPageField.hidden = isWish;
      readingSection.hidden = isWish;
      loanSection.hidden = isWish || statusSelect.value !== READING_STATUS.LENT;
      if (!isWish && statusSelect.value === READING_STATUS.LENT && !lentAtInput.value) {
        lentAtInput.value = getTodayIsoDate();
      }
    };
    syncVisibility();
    wishlistCheckbox.addEventListener("change", syncVisibility);
    statusSelect.addEventListener("change", syncVisibility);

    const applyLookupResult = (result) => {
      if (result.title) titleInput.value = result.title;
      if (result.author) authorInput.value = result.author;
      if (result.year) yearInput.value = String(result.year);
      if (result.pages) pagesInput.value = String(result.pages);
      if (result.isbn) isbnInput.value = result.isbn;
      if (result.coverUrl) coverUrlInput.value = result.coverUrl;
      if (result.categoryId && !categoryField.querySelector("select").value) {
        categoryField.querySelector("select").value = result.categoryId;
      }
      if (result.shelfLocation && !locationInput.value.trim()) {
        locationInput.value = result.shelfLocation;
      }
      if (result.format && !formatField.querySelector("select").value) {
        formatField.querySelector("select").value = result.format;
      }
      if (result.publisher && !publisherField.querySelector("input").value.trim()) {
        publisherField.querySelector("input").value = result.publisher;
      }

      const resolvedSeries = resolveSeriesAgainstLibrary({
        title: result.title,
        seriesName: result.seriesName,
        seriesVolume: result.seriesVolume,
        existingSeries: existingSeriesSummary,
        seriesSuggestions,
      });

      if (resolvedSeries.seriesName && !seriesNameInput.value.trim()) {
        seriesNameInput.value = resolvedSeries.seriesName;
      }
      if (resolvedSeries.seriesVolume != null && !seriesVolInput.value.trim()) {
        seriesVolInput.value = String(resolvedSeries.seriesVolume);
      }
      const apiTotalVols = resolvedSeries.seriesTotalVolumes ?? result.seriesTotalVolumes ?? null;
      if (apiTotalVols != null && !seriesTotalInput.value.trim()) {
        seriesTotalInput.value = String(apiTotalVols);
      }
      const notesTextarea = notesField.querySelector("textarea");
      if (result.notes && notesTextarea && !notesTextarea.value.trim()) {
        notesTextarea.value = result.notes;
      }

      updateCoverPreview();
      lookupResults.hidden = true;
      lookupFeedback.hidden = false;

      const seriesNotice = resolvedSeries.seriesName
        ? ` • Coleção detectada: ${resolvedSeries.seriesName}${
            resolvedSeries.seriesVolume != null ? ` (#${resolvedSeries.seriesVolume})` : ""
          }`
        : "";
      lookupFeedback.textContent = `Dados preenchidos via ${result.source}${seriesNotice}. Revise e salve quando quiser.`;
    };

    const runLookup = async (rawQuery, { forceManga = false } = {}) => {
      if (typeof onLookup !== "function") return;
      const query = String(rawQuery || "").trim();
      if (!query) {
        lookupFeedback.hidden = false;
        lookupFeedback.textContent = "Digite um ISBN ou título para pesquisar.";
        return;
      }

      lookupBtn.disabled = true;
      lookupBtn.textContent = "Buscando...";
      lookupResults.hidden = true;
      lookupResults.replaceChildren();
      lookupFeedback.hidden = false;
      lookupFeedback.textContent = "Consultando BrasilAPI, Google Books e Open Library...";

      try {
        const results =
        forceManga && typeof onLookupManga === "function"
          ? await onLookupManga(query)
          : await onLookup(query);
        if (!results || results.length === 0) {
          const parsedCode = parsePublicationCode(query);
          if (parsedCode.type === "issn") {
            isbnInput.value = parsedCode.formatted;
            if (parsedCode.volume !== null && !seriesVolInput.value.trim()) {
              seriesVolInput.value = String(parsedCode.volume);
            }
            lookupFeedback.textContent = `ISSN ${parsedCode.formatted}${parsedCode.volume !== null ? ` (Vol. #${parsedCode.volume})` : ""} identificado! Preencha título/autor uma vez e os próximos volumes serão autopreenchidos.`;
            return;
          }
          lookupFeedback.textContent =
            "Nenhum livro encontrado para esta busca. Você pode preencher manualmente.";
          return;
        }

        if (results.length === 1) {
          applyLookupResult(results[0]);
          return;
        }

        lookupFeedback.textContent = `${results.length} resultados encontrados. Clique em um para preencher:`;
        lookupResults.hidden = false;

        for (const item of results) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "lookup-result-item";

          const thumb = document.createElement("div");
          thumb.className = "lookup-result-item__thumb";
          this.#renderCoverPreview(thumb, item.coverUrl, item.title);

          const meta = document.createElement("div");
          meta.className = "lookup-result-item__meta";
          const name = document.createElement("strong");
          name.textContent = item.title;
          const sub = document.createElement("span");
          const parts = [item.author || "Autor desconhecido"];
          if (item.seriesName) {
            parts.push(
              item.seriesVolume != null
                ? `${item.seriesName} #${item.seriesVolume}`
                : item.seriesName
            );
          }
          if (item.year) parts.push(String(item.year));
          if (item.pages) parts.push(`${item.pages} págs.`);
          parts.push(item.source);
          sub.textContent = parts.join(" • ");
          meta.append(name, sub);

          btn.append(thumb, meta);
          btn.addEventListener("click", () => applyLookupResult(item));
          lookupResults.appendChild(btn);
        }
      } catch (error) {
        lookupFeedback.textContent =
          error.message || "Erro ao consultar API de livros. Tente novamente.";
      } finally {
        lookupBtn.disabled = false;
        lookupBtn.textContent = "Buscar";
      }
    };

    lookupBtn.addEventListener("click", () => runLookup(lookupInput.value));
    mangaLookupBtn.addEventListener("click", () =>
      runLookup(lookupInput.value || titleInput.value, { forceManga: true })
    );
    lookupInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        runLookup(lookupInput.value);
      }
    });

    const closeScanner = async () => {
      if (typeof onStopScan === "function") {
        await onStopScan();
      }
      scannerBox.hidden = true;
    };

    stopScanBtn.addEventListener("click", closeScanner);

    scanBtn.addEventListener("click", async () => {
      if (typeof onStartScan !== "function") return;
      if (!scannerBox.hidden) {
        await closeScanner();
        return;
      }

      scannerBox.hidden = false;
      lookupFeedback.hidden = false;
      lookupFeedback.textContent = "Iniciando câmera...";

      await onStartScan(scannerViewport, {
        onDetected: async (isbn) => {
          scannerBox.hidden = true;
          lookupInput.value = isbn;
          isbnInput.value = isbn;
          lookupFeedback.hidden = false;
          lookupFeedback.textContent = `Código ${isbn} lido! Buscando dados do livro...`;
          await runLookup(isbn);
        },
        onError: (message) => {
          scannerBox.hidden = true;
          lookupFeedback.hidden = false;
          lookupFeedback.textContent = message;
        },
      });
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const formData = new FormData(form);
      const isWishlist = wishlistCheckbox.checked;
      const status = isWishlist ? READING_STATUS.SHELF : formData.get("status");

      onSubmit({
        title: formData.get("title"),
        author: formData.get("author"),
        categoryId: formData.get("categoryId") || null,
        shelfLocation: isWishlist ? "" : formData.get("shelfLocation") || "",
        seriesName: formData.get("seriesName") || "",
        seriesVolume: formData.get("seriesVolume") || null,
        seriesTotalVolumes: formData.get("seriesTotalVolumes") || null,
        isWishlist,
        status,
        year: formData.get("year"),
        pages: formData.get("pages"),
        currentPage: isWishlist ? null : formData.get("currentPage"),
        rating: isWishlist ? null : ratingControl.getValue(),
        startedAt: isWishlist ? null : formData.get("startedAt"),
        finishedAt: isWishlist ? null : formData.get("finishedAt"),
        loan:
          !isWishlist && status === READING_STATUS.LENT
            ? {
                lentTo: formData.get("lentTo"),
                lentAt: formData.get("lentAt"),
                dueDate: formData.get("dueDate"),
              }
            : null,
        tags: formData.get("tags"),
        format: formData.get("format") || "",
        publisher: formData.get("publisher") || "",
        price: formData.get("price"),
        coverPrice: formData.get("coverPrice"),
        purchasedAt: formData.get("purchasedAt") || null,
        isbn: formData.get("isbn"),
        coverUrl: formData.get("coverUrl"),
        notes: formData.get("notes"),
      });
    });

    wrapper.append(lookupPanel, form);
    this.bodyEl.appendChild(wrapper);
  }

  /* ------------------------------------------------------------------------
     Modal: Detalhes do Livro (Capa, Progresso Rápido, Empréstimo e Citações)
     ------------------------------------------------------------------------ */

  openBookDetails({
    book,
    category,
    onEdit,
    onUpdateProgress,
    onReturnLoan,
    onAddReread,
    onDeleteReread,
    onAddQuote,
    onDeleteQuote,
    onDownloadQuoteCard = null,
    onMoveToLibrary,
  }) {
    this.#open(book.title);

    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    // Cabeçalho com capa e informações principais
    const hero = document.createElement("div");
    hero.className = "details-hero";

    const coverBox = document.createElement("div");
    coverBox.className = "details-hero__cover";
    this.#renderCoverPreview(coverBox, book.coverUrl, book.title);

    const heroInfo = document.createElement("div");
    heroInfo.className = "details-hero__info";

    const subtitle = document.createElement("p");
    subtitle.className = "book-card__author";
    subtitle.textContent = `Por ${book.author}`;

    const badgesRow = document.createElement("div");
    badgesRow.className = "details-badges";

    const statusBadge = document.createElement("span");
    const isOverdue = book.isOverdueLoan();
    if (book.isWishlist) {
      statusBadge.className = "badge badge--wishlist";
      statusBadge.textContent = "Lista de Desejos";
    } else {
      statusBadge.className = `badge ${isOverdue ? "badge--overdue" : `badge--${book.status}`}`;
      statusBadge.textContent = isOverdue
        ? "Empréstimo atrasado"
        : READING_STATUS_LABELS[book.status] || book.status;
    }
    badgesRow.appendChild(statusBadge);

    if (category) {
      const catBadge = document.createElement("span");
      catBadge.className = "category-pill";
      const dot = document.createElement("span");
      dot.className = "category-item__dot";
      dot.style.backgroundColor = category.color;
      const catText = document.createElement("span");
      catText.textContent = category.name;
      catBadge.append(dot, catText);
      badgesRow.appendChild(catBadge);
    }

    heroInfo.append(subtitle, badgesRow);

    if (book.seriesName) {
      const seriesTag = document.createElement("span");
      seriesTag.className = "series-pill";
      seriesTag.textContent = book.getSeriesBadgeText();
      heroInfo.appendChild(seriesTag);
    }

    if (book.rating && !book.isWishlist) {
      const ratingEl = document.createElement("div");
      ratingEl.className = "rating-stars";
      for (let i = 1; i <= 5; i += 1) {
        const s = document.createElement("span");
        s.className = `rating-stars__star${i <= book.rating ? " is-filled" : ""}`;
        s.textContent = i <= book.rating ? "★" : "☆";
        ratingEl.appendChild(s);
      }
      const lbl = document.createElement("span");
      lbl.className = "rating-stars__label";
      lbl.textContent = `${book.rating}/5`;
      ratingEl.appendChild(lbl);
      heroInfo.appendChild(ratingEl);
    }

    if (book.tags.length > 0) {
      const tagRow = document.createElement("div");
      tagRow.className = "tag-list";
      for (const tag of book.tags) {
        const chip = document.createElement("span");
        chip.className = "tag-chip tag-chip--static";
        chip.textContent = `#${tag}`;
        tagRow.appendChild(chip);
      }
      heroInfo.appendChild(tagRow);
    }

    hero.append(coverBox, heroInfo);
    wrapper.appendChild(hero);

    // Ação rápida para Lista de Desejos
    if (book.isWishlist && typeof onMoveToLibrary === "function") {
      const wishBanner = document.createElement("div");
      wishBanner.className = "details-callout details-callout--wishlist";
      const wishMsg = document.createElement("span");
      wishMsg.textContent = "Este livro está na sua Lista de Desejos.";
      const moveBtn = document.createElement("button");
      moveBtn.type = "button";
      moveBtn.className = "btn btn--primary btn--sm";
      moveBtn.textContent = "Mover para estante";
      moveBtn.addEventListener("click", () => onMoveToLibrary(book.id));
      wishBanner.append(wishMsg, moveBtn);
      wrapper.appendChild(wishBanner);
    }

    // Bloco de Empréstimo com devolução rápida
    if (!book.isWishlist && book.status === READING_STATUS.LENT) {
      const loanBox = document.createElement("div");
      loanBox.className = `details-callout${isOverdue ? " details-callout--overdue" : ""}`;

      const loanDetails = document.createElement("div");
      const loanLine1 = document.createElement("strong");
      loanLine1.textContent = book.loan.lentTo
        ? `Emprestado para ${book.loan.lentTo}`
        : "Emprestado (destinatário não informado)";

      const loanMetaParts = [];
      if (book.loan.lentAt) loanMetaParts.push(`Desde ${formatDatePtBr(book.loan.lentAt)}`);
      if (book.loan.dueDate) {
        loanMetaParts.push(
          isOverdue
            ? `Prazo vencido em ${formatDatePtBr(book.loan.dueDate)}`
            : `Previsão: ${formatDatePtBr(book.loan.dueDate)}`
        );
      }
      const loanLine2 = document.createElement("div");
      loanLine2.className = "book-card__meta";
      loanLine2.textContent = loanMetaParts.join(" • ");
      loanDetails.append(loanLine1, loanLine2);

      loanBox.appendChild(loanDetails);

      if (typeof onReturnLoan === "function") {
        const returnBtn = document.createElement("button");
        returnBtn.type = "button";
        returnBtn.className = "btn btn--secondary btn--sm";
        returnBtn.textContent = "Registrar devolução";
        returnBtn.addEventListener("click", () => onReturnLoan(book.id));
        loanBox.appendChild(returnBtn);
      }

      wrapper.appendChild(loanBox);
    }

    // Atualização Rápida de Progresso de Leitura
    if (!book.isWishlist && book.pages && typeof onUpdateProgress === "function") {
      const progress = book.getReadingProgress();
      const progressPanel = document.createElement("div");
      progressPanel.className = "form-subsection";

      const pHead = document.createElement("div");
      pHead.className = "reading-progress__meta";
      const pLabel = document.createElement("strong");
      pLabel.textContent = `Progresso de leitura (${progress.percentage ?? 0}%)`;
      const pCount = document.createElement("span");
      pCount.textContent = `Página ${progress.currentPage ?? 0} de ${book.pages}`;
      pHead.append(pLabel, pCount);

      const track = document.createElement("div");
      track.className = "reading-progress__track";
      const fill = document.createElement("div");
      fill.className = `reading-progress__fill${
        progress.percentage === 100 ? " reading-progress__fill--done" : ""
      }`;
      fill.style.width = `${progress.percentage ?? 0}%`;
      track.appendChild(fill);

      const progressForm = document.createElement("form");
      progressForm.className = "inline-action-form";
      const pageInput = document.createElement("input");
      pageInput.type = "number";
      pageInput.min = "0";
      pageInput.max = String(book.pages);
      pageInput.className = "input";
      pageInput.placeholder = "Página atual";
      pageInput.value = String(progress.currentPage ?? 0);

      const saveProgressBtn = document.createElement("button");
      saveProgressBtn.type = "submit";
      saveProgressBtn.className = "btn btn--secondary btn--sm";
      saveProgressBtn.textContent = "Atualizar página";

      progressForm.append(pageInput, saveProgressBtn);
      progressForm.addEventListener("submit", (event) => {
        event.preventDefault();
        onUpdateProgress(book.id, pageInput.value);
      });

      progressPanel.append(pHead, track, progressForm);
      wrapper.appendChild(progressPanel);
    }

    // Grade de Metadados
    const grid = document.createElement("div");
    grid.className = "details-grid";
    const items = [
      [
        "Localização física",
        book.isWishlist
          ? "Lista de Desejos"
          : book.shelfLocation || "Não definida",
      ],
      ["Ano", book.year ? String(book.year) : "Não informado"],
      ["Páginas", book.pages ? `${book.pages} páginas` : "Não informado"],
      ["Formato", book.format ? BOOK_FORMAT_LABELS[book.format] || book.format : "Não informado"],
      ["Editora", book.publisher || "Não informada"],
      [
        "Valor",
        book.price !== null && book.price !== undefined
          ? book.coverPrice !== null && book.coverPrice !== undefined && book.coverPrice > book.price
            ? `${formatCurrencyBrl(book.price)} (Capa: ${formatCurrencyBrl(book.coverPrice)})`
            : formatCurrencyBrl(book.price)
          : book.coverPrice !== null && book.coverPrice !== undefined
            ? `Capa: ${formatCurrencyBrl(book.coverPrice)}`
            : "Não informado",
      ],
      [getIdentifierLabel(book.isbn), book.isbn || "Não informado"],
      [
        "Datas de leitura",
        book.startedAt || book.finishedAt
          ? `${book.startedAt ? formatDatePtBr(book.startedAt) : "?"} → ${
              book.finishedAt ? formatDatePtBr(book.finishedAt) : "em andamento"
            }`
          : "Não registradas",
      ],
    ];

    for (const [label, value] of items) {
      const cell = document.createElement("div");
      const labelEl = document.createElement("div");
      labelEl.className = "details-item__label";
      labelEl.textContent = label;
      const valueEl = document.createElement("div");
      valueEl.className = "details-item__value";
      valueEl.textContent = value;
      cell.append(labelEl, valueEl);
      grid.appendChild(cell);
    }
    wrapper.appendChild(grid);

    // Notas Pessoais
    const notesBlock = document.createElement("div");
    const notesTitle = document.createElement("div");
    notesTitle.className = "details-item__label";
    notesTitle.textContent = "Notas pessoais";
    const notesText = document.createElement("p");
    notesText.textContent = book.notes || "Nenhuma anotação registrada para este livro.";
    notesBlock.append(notesTitle, notesText);
    wrapper.appendChild(notesBlock);


    // Histórico de Releituras (múltiplas leituras com datas e impressões separadas)
    if (!book.isWishlist) {
      const historyList = Array.isArray(book.readingHistory) ? book.readingHistory : [];
      const rereadSection = document.createElement("div");
      rereadSection.className = "form-subsection";

      const rereadTitle = document.createElement("div");
      rereadTitle.className = "form-subsection__title";
      rereadTitle.textContent = `Histórico de releituras (${historyList.length})`;
      rereadSection.appendChild(rereadTitle);

      if (historyList.length > 0) {
        const listEl = document.createElement("div");
        listEl.className = "quote-list";

        historyList.forEach((entry, idx) => {
          const item = document.createElement("div");
          item.className = "quote-item";

          const head = document.createElement("div");
          head.className = "quote-item__footer";

          const dateLabel = document.createElement("strong");
          const rangeText =
            entry.startedAt || entry.finishedAt
              ? `${entry.startedAt ? formatDatePtBr(entry.startedAt) : "?"} → ${
                  entry.finishedAt ? formatDatePtBr(entry.finishedAt) : "em andamento"
                }`
              : "Sem data";
          dateLabel.textContent = `Releitura #${idx + 1} • ${rangeText}${
            entry.rating ? ` • ${"★".repeat(entry.rating)}` : ""
          }`;
          head.appendChild(dateLabel);

          if (typeof onDeleteReread === "function") {
            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "icon-btn icon-btn--danger";
            delBtn.textContent = "Remover";
            delBtn.addEventListener("click", () => onDeleteReread(book.id, entry.id));
            head.appendChild(delBtn);
          }

          item.appendChild(head);

          if (entry.notes) {
            const notesP = document.createElement("p");
            notesP.className = "book-card__meta";
            notesP.style.margin = "0";
            notesP.textContent = entry.notes;
            item.appendChild(notesP);
          }

          listEl.appendChild(item);
        });

        rereadSection.appendChild(listEl);
      } else {
        const emptyReread = document.createElement("p");
        emptyReread.className = "book-card__meta";
        emptyReread.textContent =
          "Registre novas leituras deste livro abaixo sem sobrescrever a primeira leitura.";
        rereadSection.appendChild(emptyReread);
      }

      if (typeof onAddReread === "function") {
        const rereadForm = document.createElement("form");
        rereadForm.className = "form-stack";
        rereadForm.style.gap = "0.5rem";

        const datesRow = document.createElement("div");
        datesRow.className = "form-row--three form-row";

        const startInput = document.createElement("input");
        startInput.type = "date";
        startInput.className = "input";
        startInput.setAttribute("aria-label", "Início da releitura");

        const endInput = document.createElement("input");
        endInput.type = "date";
        endInput.className = "input";
        endInput.setAttribute("aria-label", "Término da releitura");
        endInput.value = getTodayIsoDate();

        const ratingSelect = document.createElement("select");
        ratingSelect.className = "input";
        ratingSelect.setAttribute("aria-label", "Nota da releitura");
        for (const [val, lbl] of [
          ["", "Nota (opcional)"],
          ["5", "★★★★★ (5/5)"],
          ["4", "★★★★☆ (4/5)"],
          ["3", "★★★☆☆ (3/5)"],
          ["2", "★★☆☆☆ (2/5)"],
          ["1", "★☆☆☆☆ (1/5)"],
        ]) {
          const opt = document.createElement("option");
          opt.value = val;
          opt.textContent = lbl;
          ratingSelect.appendChild(opt);
        }

        datesRow.append(startInput, endInput, ratingSelect);

        const notesInput = document.createElement("textarea");
        notesInput.className = "textarea";
        notesInput.style.minHeight = "56px";
        notesInput.placeholder = "Impressões desta releitura (opcional)...";

        const addRereadBtn = document.createElement("button");
        addRereadBtn.type = "submit";
        addRereadBtn.className = "btn btn--secondary btn--sm";
        addRereadBtn.textContent = "+ Registrar releitura";

        rereadForm.append(datesRow, notesInput, addRereadBtn);
        rereadForm.addEventListener("submit", (event) => {
          event.preventDefault();
          onAddReread(book.id, {
            startedAt: startInput.value || null,
            finishedAt: endInput.value || null,
            rating: ratingSelect.value ? Number(ratingSelect.value) : null,
            notes: notesInput.value,
          });
        });

        rereadSection.appendChild(rereadForm);
      }

      wrapper.appendChild(rereadSection);
    }

    // Citações Favoritas
    const quotesSection = document.createElement("div");
    quotesSection.className = "form-subsection";

    const quotesTitle = document.createElement("div");
    quotesTitle.className = "form-subsection__title";
    quotesTitle.textContent = `Citações favoritas (${book.quotes.length})`;
    quotesSection.appendChild(quotesTitle);

    if (book.quotes.length > 0) {
      const quoteList = document.createElement("div");
      quoteList.className = "quote-list";

      for (const quote of book.quotes) {
        const item = document.createElement("div");
        item.className = "quote-item";

        const blockquote = document.createElement("blockquote");
        blockquote.className = "quote-item__text";
        blockquote.textContent = `"${quote.text}"`;

        const quoteFooter = document.createElement("div");
        quoteFooter.className = "quote-item__footer";

        const pageSpan = document.createElement("span");
        pageSpan.className = "book-card__meta";
        pageSpan.textContent = quote.page ? `Página ${quote.page}` : "Sem página informada";
        quoteFooter.appendChild(pageSpan);

        const quoteBtns = document.createElement("div");
        quoteBtns.className = "sync-action-bar";

        if (typeof onDownloadQuoteCard === "function") {
          const cardBtn = document.createElement("button");
          cardBtn.type = "button";
          cardBtn.className = "btn btn--secondary btn--sm";
          cardBtn.textContent = "Card PNG";
          cardBtn.title = "Exportar esta citação como imagem PNG";
          cardBtn.addEventListener("click", () => onDownloadQuoteCard(book, quote));
          quoteBtns.appendChild(cardBtn);
        }

        if (typeof onDeleteQuote === "function") {
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "icon-btn icon-btn--danger";
          delBtn.textContent = "Remover";
          delBtn.addEventListener("click", () => onDeleteQuote(book.id, quote.id));
          quoteBtns.appendChild(delBtn);
        }
        quoteFooter.appendChild(quoteBtns);

        item.append(blockquote, quoteFooter);
        quoteList.appendChild(item);
      }
      quotesSection.appendChild(quoteList);
    } else {
      const emptyQuote = document.createElement("p");
      emptyQuote.className = "book-card__meta";
      emptyQuote.textContent = "Salve abaixo trechos marcantes deste livro.";
      quotesSection.appendChild(emptyQuote);
    }

    if (typeof onAddQuote === "function") {
      const quoteForm = document.createElement("form");
      quoteForm.className = "form-stack";
      quoteForm.style.gap = "0.5rem";

      const quoteTextarea = document.createElement("textarea");
      quoteTextarea.className = "textarea";
      quoteTextarea.style.minHeight = "64px";
      quoteTextarea.placeholder = "Digite um trecho ou citação favorita...";
      quoteTextarea.required = true;

      const quoteActionRow = document.createElement("div");
      quoteActionRow.className = "inline-action-form";

      const quotePageInput = document.createElement("input");
      quotePageInput.type = "number";
      quotePageInput.min = "1";
      if (book.pages) quotePageInput.max = String(book.pages);
      quotePageInput.className = "input";
      quotePageInput.placeholder = "Página (opcional)";

      const addQuoteBtn = document.createElement("button");
      addQuoteBtn.type = "submit";
      addQuoteBtn.className = "btn btn--secondary btn--sm";
      addQuoteBtn.textContent = "+ Salvar citação";

      quoteActionRow.append(quotePageInput, addQuoteBtn);
      quoteForm.append(quoteTextarea, quoteActionRow);

      quoteForm.addEventListener("submit", (event) => {
        event.preventDefault();
        onAddQuote(book.id, {
          text: quoteTextarea.value,
          page: quotePageInput.value,
        });
      });

      quotesSection.appendChild(quoteForm);
    }

    wrapper.appendChild(quotesSection);

    // Rodapé do Modal
    const actions = document.createElement("div");
    actions.className = "form-actions";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--ghost";
    closeBtn.textContent = "Fechar";
    closeBtn.addEventListener("click", () => this.close());

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn--primary";
    editBtn.textContent = "Editar livro";
    editBtn.addEventListener("click", () => onEdit(book.id));

    actions.append(closeBtn, editBtn);
    wrapper.appendChild(actions);
    this.bodyEl.appendChild(wrapper);
  }

  /* ------------------------------------------------------------------------
     Modais: Categoria, Meta Anual e Confirmação
     ------------------------------------------------------------------------ */

  openCategoryForm({ category = null, onSubmit }) {
    const isEditing = Boolean(category);
    this.#open(isEditing ? "Renomear categoria" : "Nova categoria");

    const form = document.createElement("form");
    form.className = "form-stack";

    const nameField = this.#createInputField(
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

    const actions = this.#createFormActions(isEditing ? "Salvar categoria" : "Criar categoria");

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
    this.#open(`Meta de leitura ${year}`);

    const form = document.createElement("form");
    form.className = "form-stack";

    const goalField = this.#createInputField(
      `Quantos livros você pretende ler em ${year}?`,
      "annualGoal",
      "number",
      currentGoal,
      true
    );
    const input = goalField.querySelector("input");
    input.min = "1";
    input.max = "1000";

    const actions = this.#createFormActions("Salvar meta");
    form.append(goalField, actions);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const formData = new FormData(form);
      onSubmit(formData.get("annualGoal"));
    });

    this.bodyEl.appendChild(form);
  }

  openConfirmDialog({ title, message, confirmLabel = "Confirmar", onConfirm }) {
    this.#open(title);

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
    this.#open("Nova Estante Inteligente");

    const form = document.createElement("form");
    form.className = "form-stack";

    const intro = document.createElement("p");
    intro.className = "lookup-feedback";
    intro.textContent =
      "Combine critérios abaixo para criar um filtro salvo na barra lateral que se atualiza automaticamente.";

    const nameRow = document.createElement("div");
    nameRow.className = "form-row";
    const nameField = this.#createInputField("Nome da estante *", "name", "text", "", true);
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

    const catField = this.#createCategorySelect(categories, "");
    catField.querySelector("option").textContent = "Qualquer categoria";
    row1.append(statusField, catField);

    const row2 = document.createElement("div");
    row2.className = "form-row";
    const formatField = this.#createFormatSelect("");
    const tagField = this.#createInputField("Contém a tag (opcional)", "tag", "text", "");
    tagField.querySelector("input").placeholder = tagSuggestions[0] || "Ex.: favorito";
    row2.append(formatField, tagField);

    const row3 = document.createElement("div");
    row3.className = "form-row form-row--three";
    const minPagesField = this.#createInputField("Mín. páginas", "minPages", "number", "");
    const maxPagesField = this.#createInputField("Máx. páginas", "maxPages", "number", "");
    const minRatingField = this.#createInputField("Nota mínima (1-5)", "minRating", "number", "");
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

    const actions = this.#createFormActions("Salvar Estante Inteligente");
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
    this.#open(`Editar ${selectedCount} ${selectedCount === 1 ? "livro" : "livros"} em massa`);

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

    const locField = this.#createInputField(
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

    const tagsField = this.#createInputField(
      "Adicionar tags (separadas por vírgula)",
      "addTags",
      "text",
      ""
    );
    tagsField.querySelector("input").placeholder = "Ex.: estante-sala, coleção";

    const actions = this.#createFormActions("Aplicar alterações");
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

  #createFormatSelect(selectedFormat) {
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

  #open(title) {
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

  #renderCoverPreview(container, coverUrl, title) {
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

  #createRatingPicker(initialValue) {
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

  #createInputField(labelText, name, type, value, required = false) {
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

  #createTextareaField(labelText, name, value) {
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

  #createCategorySelect(categories, selectedId) {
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

  #createStatusSelect(selectedStatus) {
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

  #createFormActions(submitLabel) {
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

  openMultiEditModal({
    books = [],
    preselectedIds = [],
    categories = [],
    seriesList = [],
    locationSuggestions = [],
    tagSuggestions = [],
    onSubmit,
  }) {
    this.#open("Edição em massa");

    const form = document.createElement("form");
    form.className = "form-stack";

    const selectedIds = new Set(Array.isArray(preselectedIds) ? preselectedIds : []);
    let mode = "books"; // "books" | "series" | "category"

    const modeGroup = document.createElement("div");
    modeGroup.className = "multi-edit__modes";

    const modes = [
      { id: "books", label: "Escolher livros" },
      { id: "series", label: "Por coleção" },
      { id: "category", label: "Por categoria" },
    ];

    const modeButtons = new Map();
    const panels = new Map();

    const summaryBadge = document.createElement("p");
    summaryBadge.className = "multi-edit__summary";

    const getTargetBookIds = () => {
      if (mode === "books") {
        return [...selectedIds];
      }
      if (mode === "series") {
        const chosen = seriesSelect.value.trim().toLowerCase();
        if (!chosen) return [];
        return books
          .filter((b) => String(b.seriesName || "").trim().toLowerCase() === chosen)
          .map((b) => b.id);
      }
      if (mode === "category") {
        const chosen = catTargetSelect.value;
        if (!chosen) return [];
        if (chosen === "__uncategorized__") {
          return books.filter((b) => !b.isWishlist && !b.categoryId).map((b) => b.id);
        }
        return books.filter((b) => !b.isWishlist && b.categoryId === chosen).map((b) => b.id);
      }
      return [];
    };

    const updateSummary = () => {
      const count = getTargetBookIds().length;
      summaryBadge.textContent =
        count === 0
          ? "Nenhum livro selecionado ainda."
          : count === 1
            ? "1 livro será atualizado."
            : `${count} livros serão atualizados.`;
      submitBtn.disabled = count === 0;
    };

    // Painel 1: Escolher livros manualmente
    const booksPanel = document.createElement("div");
    booksPanel.className = "multi-edit__panel";

    const searchRow = document.createElement("div");
    searchRow.className = "multi-edit__search-row";
    const filterInput = document.createElement("input");
    filterInput.type = "search";
    filterInput.className = "input";
    filterInput.placeholder = "Filtrar por título, autor ou coleção...";

    const selectVisibleBtn = document.createElement("button");
    selectVisibleBtn.type = "button";
    selectVisibleBtn.className = "btn btn--ghost btn--sm";
    selectVisibleBtn.textContent = "Marcar visíveis";

    const clearSelBtn = document.createElement("button");
    clearSelBtn.type = "button";
    clearSelBtn.className = "btn btn--ghost btn--sm";
    clearSelBtn.textContent = "Limpar";

    searchRow.append(filterInput, selectVisibleBtn, clearSelBtn);

    const checklist = document.createElement("div");
    checklist.className = "multi-edit__checklist";

    const sortedBooks = [...books].sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
    let visibleBooks = sortedBooks;

    const renderChecklist = () => {
      const q = filterInput.value.trim().toLowerCase();
      visibleBooks = q
        ? sortedBooks.filter(
            (b) =>
              b.title.toLowerCase().includes(q) ||
              (b.author || "").toLowerCase().includes(q) ||
              (b.seriesName || "").toLowerCase().includes(q)
          )
        : sortedBooks;

      checklist.replaceChildren();
      if (visibleBooks.length === 0) {
        const empty = document.createElement("p");
        empty.className = "lookup-feedback";
        empty.textContent = "Nenhum livro encontrado com esse filtro.";
        checklist.appendChild(empty);
        return;
      }

      for (const b of visibleBooks) {
        const row = document.createElement("label");
        row.className = "multi-edit__book-item";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = selectedIds.has(b.id);
        cb.addEventListener("change", () => {
          if (cb.checked) selectedIds.add(b.id);
          else selectedIds.delete(b.id);
          updateSummary();
        });
        const text = document.createElement("span");
        const volInfo = b.seriesName
          ? ` • ${b.seriesName}${b.seriesVolume ? ` #${b.seriesVolume}` : ""}`
          : "";
        text.textContent = `${b.title} (${b.author || "Sem autor"}${volInfo})`;
        row.append(cb, text);
        checklist.appendChild(row);
      }
    };

    filterInput.addEventListener("input", renderChecklist);
    selectVisibleBtn.addEventListener("click", () => {
      for (const b of visibleBooks) selectedIds.add(b.id);
      renderChecklist();
      updateSummary();
    });
    clearSelBtn.addEventListener("click", () => {
      selectedIds.clear();
      renderChecklist();
      updateSummary();
    });

    booksPanel.append(searchRow, checklist);

    // Painel 2: Por coleção
    const seriesPanel = document.createElement("div");
    seriesPanel.className = "multi-edit__panel";
    seriesPanel.hidden = true;
    const seriesSelect = document.createElement("select");
    seriesSelect.className = "input";
    const sEmpty = document.createElement("option");
    sEmpty.value = "";
    sEmpty.textContent = "Selecione uma coleção / série...";
    seriesSelect.appendChild(sEmpty);
    for (const s of seriesList) {
      const opt = document.createElement("option");
      opt.value = s.name;
      opt.textContent = `${s.name} (${s.books?.length || s.ownedCount || 0} vols.)`;
      seriesSelect.appendChild(opt);
    }
    seriesSelect.addEventListener("change", updateSummary);
    seriesPanel.appendChild(seriesSelect);

    // Painel 3: Por categoria
    const catPanel = document.createElement("div");
    catPanel.className = "multi-edit__panel";
    catPanel.hidden = true;
    const catTargetSelect = document.createElement("select");
    catTargetSelect.className = "input";
    const cEmpty = document.createElement("option");
    cEmpty.value = "";
    cEmpty.textContent = "Selecione uma categoria...";
    catTargetSelect.appendChild(cEmpty);
    const cUncat = document.createElement("option");
    cUncat.value = "__uncategorized__";
    cUncat.textContent = "Sem categoria";
    catTargetSelect.appendChild(cUncat);
    for (const c of categories) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      catTargetSelect.appendChild(opt);
    }
    catTargetSelect.addEventListener("change", updateSummary);
    catPanel.appendChild(catTargetSelect);

    panels.set("books", booksPanel);
    panels.set("series", seriesPanel);
    panels.set("category", catPanel);

    const setMode = (nextMode) => {
      mode = nextMode;
      for (const [id, btn] of modeButtons.entries()) {
        btn.classList.toggle("is-active", id === mode);
      }
      for (const [id, panel] of panels.entries()) {
        panel.hidden = id !== mode;
      }
      updateSummary();
    };

    for (const m of modes) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn--ghost btn--sm multi-edit__mode-btn";
      btn.textContent = m.label;
      btn.addEventListener("click", () => setMode(m.id));
      modeButtons.set(m.id, btn);
      modeGroup.appendChild(btn);
    }

    const fieldsHint = document.createElement("p");
    fieldsHint.className = "lookup-feedback";
    fieldsHint.textContent = "Preencha apenas os campos que deseja alterar nos livros selecionados:";

    const catField = this.#createSelectField(
      "Nova categoria",
      "categoryId",
      [
        { value: "__keep__", label: "— Manter categoria atual —" },
        { value: "", label: "Sem categoria" },
        ...categories.map((c) => ({ value: c.id, label: c.name })),
      ],
      "__keep__"
    );

    const statusField = this.#createSelectField(
      "Novo status de leitura",
      "status",
      [
        { value: "__keep__", label: "— Manter status atual —" },
        ...Object.entries(READING_STATUS_LABELS)
          .filter(([val]) => val !== READING_STATUS.LENT)
          .map(([value, label]) => ({ value, label })),
      ],
      "__keep__"
    );

    const formatField = this.#createSelectField(
      "Novo formato",
      "format",
      [
        { value: "__keep__", label: "— Manter formato atual —" },
        ...Object.entries(BOOK_FORMAT_LABELS).map(([value, label]) => ({ value, label })),
      ],
      "__keep__"
    );

    const locationField = this.#createInputField("Nova localização física", "shelfLocation", "text", "");
    const locInput = locationField.querySelector("input");
    locInput.placeholder = "Deixe em branco para manter";
    if (locationSuggestions.length > 0) {
      const dl = document.createElement("datalist");
      dl.id = "multi-edit-locations";
      for (const loc of locationSuggestions) {
        const opt = document.createElement("option");
        opt.value = loc;
        dl.appendChild(opt);
      }
      locInput.setAttribute("list", dl.id);
      locationField.appendChild(dl);
    }

    const seriesNameField = this.#createInputField("Definir coleção / série", "seriesName", "text", "");
    seriesNameField.querySelector("input").placeholder = "Deixe em branco para manter";

    const seriesTotalField = this.#createInputField("Total de volumes da coleção", "seriesTotalVolumes", "number", "");
    const stInput = seriesTotalField.querySelector("input");
    stInput.min = "1";
    stInput.placeholder = "Deixe em branco para manter";

    const publisherField = this.#createInputField("Editora", "publisher", "text", "");
    publisherField.querySelector("input").placeholder = "Deixe em branco para manter";

    const tagsField = this.#createInputField("Adicionar tags (separadas por vírgula)", "addTags", "text", "");
    const tagsInput = tagsField.querySelector("input");
    tagsInput.placeholder = "Ex.: favorito, mangá";
    if (tagSuggestions.length > 0) {
      const bar = document.createElement("div");
      bar.className = "tag-suggestions";
      for (const suggestion of tagSuggestions) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "tag-chip";
        chip.textContent = `+ #${suggestion}`;
        chip.addEventListener("click", () => {
          const cur = tagsInput.value.split(",").map((t) => t.trim()).filter(Boolean);
          if (!cur.some((t) => t.toLowerCase() === suggestion.toLowerCase())) {
            cur.push(suggestion);
            tagsInput.value = cur.join(", ");
          }
        });
        bar.appendChild(chip);
      }
      tagsField.appendChild(bar);
    }

    const row1 = document.createElement("div");
    row1.className = "form-row";
    row1.append(catField, statusField);

    const row2 = document.createElement("div");
    row2.className = "form-row";
    row2.append(formatField, locationField);

    const row3 = document.createElement("div");
    row3.className = "form-row";
    row3.append(seriesNameField, seriesTotalField);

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
    submitBtn.textContent = "Aplicar alterações";

    actions.append(cancelBtn, submitBtn);

    form.append(
      modeGroup,
      booksPanel,
      seriesPanel,
      catPanel,
      summaryBadge,
      fieldsHint,
      row1,
      row2,
      row3,
      publisherField,
      tagsField,
      actions
    );

    renderChecklist();
    setMode("books");

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const targetIds = getTargetBookIds();
      if (targetIds.length === 0) return;

      const fd = new FormData(form);
      const rawCat = String(fd.get("categoryId") ?? "__keep__");
      const rawStatus = String(fd.get("status") ?? "__keep__");
      const rawFormat = String(fd.get("format") ?? "__keep__");
      const rawLoc = String(fd.get("shelfLocation") || "").trim();
      const rawSeries = String(fd.get("seriesName") || "").trim();
      const rawTotal = String(fd.get("seriesTotalVolumes") || "").trim();
      const rawPub = String(fd.get("publisher") || "").trim();
      const rawTags = String(fd.get("addTags") || "").trim();

      onSubmit({
        bookIds: targetIds,
        categoryId: rawCat === "__keep__" ? undefined : rawCat,
        status: rawStatus === "__keep__" ? undefined : rawStatus,
        format: rawFormat === "__keep__" ? undefined : rawFormat,
        shelfLocation: rawLoc ? rawLoc : undefined,
        seriesName: rawSeries ? rawSeries : undefined,
        seriesTotalVolumes: rawTotal ? Number.parseInt(rawTotal, 10) : undefined,
        publisher: rawPub ? rawPub : undefined,
        addTags: rawTags ? rawTags.split(",").map((t) => t.trim()).filter(Boolean) : [],
      });
    });

    this.bodyEl.appendChild(form);
  }

  #createSelectField(labelText, name, options = [], selectedValue = "") {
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
    this.#open("Registrar sessão de leitura");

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

    const bookField = this.#createSelectField(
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
    const pagesField = this.#createInputField("Páginas lidas *", "pagesDelta", "number", "20", true);
    pagesField.querySelector("input").min = "1";
    const dateField = this.#createInputField("Data da leitura *", "date", "date", getTodayIsoDate(), true);
    row.append(pagesField, dateField);

    const actions = this.#createFormActions("Salvar sessão");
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
