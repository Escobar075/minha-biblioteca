import { READING_STATUS } from "../domain/constants.js";
import { resolveSeriesAgainstLibrary } from "../services/BookLookupService.js";
import { getTodayIsoDate, parsePublicationCode } from "../utils/validators.js";

/**
 * Submódulo do modal de cadastro/edição de livro (busca ISBN/ISSN/título/mangá,
 * scanner de câmera, upload de capa e preenchimento automático de coleção).
 */
export function openBookFormModal(modal, {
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
modal.open(isEditing ? "Editar livro" : "Adicionar novo livro");

    if (typeof onStopScan === "function") {
      modal.onCloseCleanup = () => onStopScan();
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

    const titleField = modal.createInputField("Título *", "title", "text", book?.title || "", true);
    const authorField = modal.createInputField("Autor *", "author", "text", book?.author || "", true);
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
    const categoryField = modal.createCategorySelect(categories, book?.categoryId || "");
    const statusField = modal.createStatusSelect(book?.status || READING_STATUS.SHELF);
    const statusSelect = statusField.querySelector("select");
    rowCatStatus.append(categoryField, statusField);

    // Localização Física na Estante (ex.: Sala — Prateleira 2)
    const locationField = modal.createInputField(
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

    const seriesNameField = modal.createInputField(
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

    const seriesVolField = modal.createInputField(
      "Volume (#)",
      "seriesVolume",
      "number",
      book?.seriesVolume ?? defaultSeriesVolume ?? ""
    );
    const seriesVolInput = seriesVolField.querySelector("input");
    seriesVolInput.min = "0.1";
    seriesVolInput.step = "any";
    seriesVolInput.placeholder = "1";

    const seriesTotalField = modal.createInputField(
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

    const knownTotal = match.declaredTotal ?? null;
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

    const lentToField = modal.createInputField(
      "Emprestado para",
      "lentTo",
      "text",
      book?.loan?.lentTo || ""
    );
    const loanDatesRow = document.createElement("div");
    loanDatesRow.className = "form-row";
    const lentAtField = modal.createInputField(
      "Data do empréstimo",
      "lentAt",
      "date",
      book?.loan?.lentAt || ""
    );
    const dueDateField = modal.createInputField(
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
    const yearField = modal.createInputField("Ano", "year", "number", book?.year ?? "");
    const pagesField = modal.createInputField("Total de págs.", "pages", "number", book?.pages ?? "");
    const currentPageField = modal.createInputField(
      "Página atual",
      "currentPage",
      "number",
      book?.currentPage ?? ""
    );
    rowMetrics.append(yearField, pagesField, currentPageField);

    // Seção de Leitura (Avaliação + Datas)
    const readingSection = document.createElement("div");
    readingSection.className = "form-subsection";

    const ratingControl = modal.createRatingPicker(book?.rating ?? null);

    const rowReadingDates = document.createElement("div");
    rowReadingDates.className = "form-row";
    const startedAtField = modal.createInputField(
      "Início da leitura",
      "startedAt",
      "date",
      book?.startedAt || ""
    );
    const finishedAtField = modal.createInputField(
      "Término da leitura",
      "finishedAt",
      "date",
      book?.finishedAt || ""
    );
    rowReadingDates.append(startedAtField, finishedAtField);
    readingSection.append(ratingControl.element, rowReadingDates);

    // Tags Múltiplas + Sugestões Clicáveis
    const tagsField = modal.createInputField(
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
    const isbnField = modal.createInputField("ISBN / ISSN", "isbn", "text", book?.isbn || "");
    const coverUrlField = modal.createInputField(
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
    const formatField = modal.createFormatSelect(book?.format || "");
    const publisherField = modal.createInputField(
      "Editora",
      "publisher",
      "text",
      book?.publisher || ""
    );
    publisherField.querySelector("input").placeholder = "Ex.: Galera Record, JBC, Companhia";
    collRow1.append(formatField, publisherField);

    const collRow2 = document.createElement("div");
    collRow2.className = "form-row form-row--three";
    const priceField = modal.createInputField(
      "Valor pago (R$)",
      "price",
      "text",
      book?.price !== null && book?.price !== undefined ? String(book.price).replace(".", ",") : ""
    );
    priceField.querySelector("input").placeholder = "Ex.: 29,90";
    const coverPriceField = modal.createInputField(
      "Preço de capa (R$)",
      "coverPrice",
      "text",
      book?.coverPrice !== null && book?.coverPrice !== undefined
        ? String(book.coverPrice).replace(".", ",")
        : ""
    );
    coverPriceField.querySelector("input").placeholder = "Ex.: 39,90";
    const purchasedAtField = modal.createInputField(
      "Data de compra",
      "purchasedAt",
      "date",
      book?.purchasedAt || ""
    );
    collRow2.append(priceField, coverPriceField, purchasedAtField);
    collectionSection.append(collTitle, collRow1, collRow2);

    const notesField = modal.createTextareaField("Notas pessoais", "notes", book?.notes || "");
    const actions = modal.createFormActions(isEditing ? "Salvar alterações" : "Cadastrar livro");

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
      modal.renderCoverPreview(coverPreview, coverUrlInput.value.trim(), titleInput.value.trim());
    };
    updateCoverPreview();
    coverUrlInput.addEventListener("input", updateCoverPreview);
    titleInput.addEventListener("input", updateCoverPreview);

    coverFileInput.addEventListener("change", async (event) => {
      const [file] = event.target.files || [];
      event.target.value = "";
      if (!file) return;

      if (typeof onUploadCover !== "function") {
        modal.showToast("Entre na sua conta Supabase para enviar capas próprias.", "error");
        return;
      }

      coverUploadStatus.textContent = "Otimizando e enviando imagem da capa...";
      try {
        const uploadedUrl = await onUploadCover(file, book?.id || "new-book");
        coverUrlInput.value = uploadedUrl;
        updateCoverPreview();
        coverUploadStatus.textContent = "Capa enviada com sucesso para a nuvem!";
        modal.showToast("Capa enviada e vinculada ao livro!");
      } catch (error) {
        coverUploadStatus.textContent = error.message || "Falha ao enviar capa.";
        modal.showToast(error.message || "Falha ao enviar capa.", "error");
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
          modal.renderCoverPreview(thumb, item.coverUrl, item.title);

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
    modal.bodyEl.appendChild(wrapper);

  organizeBookFormSections(modal.bodyEl?.querySelector("form"));
}

function organizeBookFormSections(form) {
  if (!form) return;
  const essentialIds = new Set(["field-title", "field-author", "field-categoryId", "field-status", "field-format"]);
  const readingIds = new Set(["field-currentPage", "field-startedAt", "field-finishedAt", "field-notes", "field-isWishlist"]);

  const makeSection = (key, titleText, openByDefault) => {
    const details = document.createElement("details");
    details.className = "form-section";
    details.dataset.section = key;
    details.open = Boolean(openByDefault);
    const summary = document.createElement("summary");
    summary.className = "form-section__summary";
    summary.textContent = titleText;
    const body = document.createElement("div");
    body.className = "form-section__body";
    details.append(summary, body);
    return { details, body };
  };

  const secEssential = makeSection("essential", "Essencial", true);
  const secDetails = makeSection("details", "Detalhes da edição e coleção", false);
  const secReading = makeSection("reading", "Minha leitura e anotações", false);

  const children = Array.from(form.children);
  const keepTop = [];
  const keepBottom = [];

  for (const child of children) {
    if (child.classList.contains("lookup-panel") || child.classList.contains("scanner-box")) {
      keepTop.push(child);
      continue;
    }
    if (child.classList.contains("modal__actions") || child.classList.contains("form-actions")) {
      keepBottom.push(child);
      continue;
    }

    const inputs = Array.from(child.querySelectorAll("input, select, textarea"));
    const ids = inputs.map((el) => el.id).filter(Boolean);

    if (
      child.classList.contains("cover-upload-row") ||
      ids.some((id) => essentialIds.has(id))
    ) {
      secEssential.body.appendChild(child);
    } else if (
      child.querySelector(".rating-picker") ||
      ids.some((id) => readingIds.has(id))
    ) {
      secReading.body.appendChild(child);
    } else {
      secDetails.body.appendChild(child);
    }
  }

  form.replaceChildren(
    ...keepTop,
    secEssential.details,
    ...(secDetails.body.childElementCount > 0 ? [secDetails.details] : []),
    ...(secReading.body.childElementCount > 0 ? [secReading.details] : []),
    ...keepBottom
  );

  // Ao preencher via busca externa (ISBN/ISSN/Mangá), abre automaticamente Detalhes
  const lookupPanel = form.querySelector(".lookup-panel");
  if (lookupPanel) {
    const observer = new MutationObserver(() => {
      const isbnVal = form.querySelector("#field-isbn")?.value;
      const totalVal = form.querySelector("#field-seriesTotalVolumes")?.value;
      const seriesVal = form.querySelector("#field-seriesName")?.value;
      if (isbnVal || totalVal || seriesVal) {
        secDetails.details.open = true;
      }
    });
    observer.observe(lookupPanel, { childList: true, subtree: true, characterData: true });
  }

  // Em modo edição, abre Detalhes se já houver metadados preenchidos
  const isEdit = Boolean(String(form.querySelector("#field-title")?.value || "").trim());
  if (isEdit) {
    const hasDetails = Array.from(secDetails.body.querySelectorAll("input, select, textarea")).some(
      (el) => Boolean(String(el.value || "").trim())
    );
    if (hasDetails) secDetails.details.open = true;
  }
}
