import { DEFAULT_CATEGORY_COLOR, READING_STATUS } from "../domain/constants.js";
import { resolveSeriesAgainstLibrary } from "../services/BookLookupService.js";
import { generateId, getIdentifierLabel, parsePublicationCode } from "../utils/validators.js";

/**
 * Componente dedicado ao Cadastro em Lote por Câmera (Modo Rajada).
 * Permite escanear dezenas de códigos ISBN em sequência, consultar metadados
 * automaticamente em fila, identificar duplicatas já existentes no acervo,
 * definir categoria e localização física padrão e salvar tudo de uma vez.
 */
export class BatchScanView {
  /**
   * @param {{
   *   scanner: import("./BarcodeScanner.js").BarcodeScanner,
   *   lookupService: import("../services/BookLookupService.js").BookLookupService,
   *   libraryService: import("../services/LibraryService.js").LibraryService,
   *   modalManager: import("./ModalManager.js").ModalManager,
   *   onBatchSaved: (result: { addedCount: number, skippedCount: number }) => void
   * }} deps
   */
  constructor({ scanner, lookupService, libraryService, modalManager, onBatchSaved }) {
    this.scanner = scanner;
    this.lookupService = lookupService;
    this.libraryService = libraryService;
    this.modal = modalManager;
    this.onBatchSaved = onBatchSaved;

    this.queue = [];
    this.isCameraActive = false;
    this.soundEnabled = true;
    this.skipDuplicates = true;
    this.defaultCategoryId = "";
    this.defaultShelfLocation = "";
    this.dom = {};
    this.audioCtx = null;
  }

  open() {
    this.queue = [];
    this.isCameraActive = false;
    const content = this.#buildUI();

    this.modal.openCustom({
      title: "Cadastro em Lote (Modo Rajada)",
      content,
      onClose: () => {
        this.isCameraActive = false;
        this.scanner.stop();
        if (this.audioCtx && typeof this.audioCtx.close === "function") {
          void this.audioCtx.close().catch(() => {});
          this.audioCtx = null;
        }
      },
    });
  }

  #buildUI() {
    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    // 1. Configurações padrão para todo o lote (Categoria + Localização Física)
    const defaultsBox = document.createElement("div");
    defaultsBox.className = "form-subsection";

    const defaultsTitle = document.createElement("div");
    defaultsTitle.className = "form-subsection__title";
    defaultsTitle.textContent = "Aplicar a todos os livros escaneados";

    const defaultsRow = document.createElement("div");
    defaultsRow.className = "form-row";

    // Select Categoria padrão
    const catField = document.createElement("div");
    catField.className = "form-field";
    const catLabel = document.createElement("label");
    catLabel.className = "form-label";
    catLabel.htmlFor = "batch-default-category";
    catLabel.textContent = "Estante / Categoria padrão";

    const catSelect = document.createElement("select");
    catSelect.id = "batch-default-category";
    catSelect.className = "input";
    const noneOpt = document.createElement("option");
    noneOpt.value = "";
    noneOpt.textContent = "Sem categoria";
    catSelect.appendChild(noneOpt);

    for (const cat of this.libraryService.getCategories()) {
      const opt = document.createElement("option");
      opt.value = cat.id;
      opt.textContent = cat.name;
      catSelect.appendChild(opt);
    }
    catSelect.addEventListener("change", () => {
      this.defaultCategoryId = catSelect.value;
    });
    catField.append(catLabel, catSelect);

    // Input Localização Física padrão
    const locField = document.createElement("div");
    locField.className = "form-field";
    const locLabel = document.createElement("label");
    locLabel.className = "form-label";
    locLabel.htmlFor = "batch-default-location";
    locLabel.textContent = "Localização física na estante";

    const locInput = document.createElement("input");
    locInput.id = "batch-default-location";
    locInput.type = "text";
    locInput.className = "input";
    locInput.placeholder = "Ex.: Sala • Prateleira 2";
    locInput.setAttribute("list", "batch-locations-datalist");
    locInput.addEventListener("input", () => {
      this.defaultShelfLocation = locInput.value.trim();
    });

    const locDatalist = document.createElement("datalist");
    locDatalist.id = "batch-locations-datalist";
    for (const loc of this.libraryService.getShelfLocations()) {
      const opt = document.createElement("option");
      opt.value = loc.name;
      locDatalist.appendChild(opt);
    }

    locField.append(locLabel, locInput, locDatalist);
    defaultsRow.append(catField, locField);
    defaultsBox.append(defaultsTitle, defaultsRow);

    // 2. Painel de Câmera Contínua + Digitação Rápida de ISBN
    const scanPanel = document.createElement("div");
    scanPanel.className = "lookup-panel";

    const scanTop = document.createElement("div");
    scanTop.className = "lookup-panel__header";

    const toggleCamBtn = document.createElement("button");
    toggleCamBtn.type = "button";
    toggleCamBtn.className = "btn btn--primary btn--sm";
    toggleCamBtn.textContent = "Iniciar câmera contínua";

    const soundLabel = document.createElement("label");
    soundLabel.className = "checkbox-field";
    soundLabel.style.fontSize = "0.82rem";
    const soundCheck = document.createElement("input");
    soundCheck.type = "checkbox";
    soundCheck.checked = this.soundEnabled;
    soundCheck.addEventListener("change", () => {
      this.soundEnabled = soundCheck.checked;
    });
    const soundText = document.createElement("span");
    soundText.textContent = "Bipe sonoro ao ler";
    soundLabel.append(soundCheck, soundText);

    scanTop.append(toggleCamBtn, soundLabel);

    const viewport = document.createElement("div");
    viewport.className = "scanner-viewport";
    viewport.hidden = true;

    const statusMsg = document.createElement("p");
    statusMsg.className = "lookup-feedback";
    statusMsg.textContent =
      "Clique em 'Iniciar câmera contínua' e aponte cada livro em sequência, ou digite vários ISBNs abaixo.";

    // Entrada manual rápida de ISBN (para leitor USB ou digitação)
    const manualForm = document.createElement("form");
    manualForm.className = "lookup-bar";
    const manualInput = document.createElement("input");
    manualInput.type = "text";
    manualInput.className = "input";
    manualInput.placeholder = "Adicionar ISBN ou ISSN/977 à fila (ex.: 9771519413001 00002)";
    const manualBtn = document.createElement("button");
    manualBtn.type = "submit";
    manualBtn.className = "btn btn--secondary btn--sm";
    manualBtn.textContent = "+ Enfileirar";
    manualForm.append(manualInput, manualBtn);

    manualForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const raw = manualInput.value.trim();
      if (!raw) return;
      manualInput.value = "";
      this.#enqueueIsbn(raw);
    });

    toggleCamBtn.addEventListener("click", async () => {
      if (this.isCameraActive) {
        await this.scanner.stop();
        this.isCameraActive = false;
        viewport.hidden = true;
        toggleCamBtn.textContent = "Iniciar câmera contínua";
        statusMsg.textContent = "Câmera pausada. Você pode revisar a fila ou salvar os livros.";
        return;
      }

      viewport.hidden = false;
      statusMsg.textContent = "Iniciando câmera para leitura contínua...";
      toggleCamBtn.disabled = true;

      await this.scanner.startContinuous(viewport, {
        onDetected: (isbn) => {
          this.#playBeep();
          this.#enqueueIsbn(isbn);
        },
        onError: (errMsg) => {
          this.isCameraActive = false;
          viewport.hidden = true;
          statusMsg.textContent = errMsg;
        },
      });

      toggleCamBtn.disabled = false;
      if (this.scanner.isRunning) {
        this.isCameraActive = true;
        toggleCamBtn.textContent = "Pausar câmera";
        statusMsg.textContent =
          "Modo rajada ativo! Passe um código de barras ISBN por vez na frente da câmera.";
      }
    });

    scanPanel.append(scanTop, viewport, statusMsg, manualForm);

    // 3. Lista da Fila Escaneada
    const queueHeader = document.createElement("div");
    queueHeader.className = "sidebar__section-header";

    const queueTitle = document.createElement("strong");
    queueTitle.className = "form-label";
    queueTitle.textContent = "Fila de livros escaneados (0)";

    const clearQueueBtn = document.createElement("button");
    clearQueueBtn.type = "button";
    clearQueueBtn.className = "btn btn--ghost btn--sm";
    clearQueueBtn.textContent = "Limpar fila";
    clearQueueBtn.hidden = true;
    clearQueueBtn.addEventListener("click", () => {
      this.queue = [];
      this.#renderQueue();
    });

    queueHeader.append(queueTitle, clearQueueBtn);

    const queueList = document.createElement("div");
    queueList.className = "batch-queue";

    // Opção de ignorar duplicatas
    const dupRow = document.createElement("label");
    dupRow.className = "checkbox-field";
    const dupCheck = document.createElement("input");
    dupCheck.type = "checkbox";
    dupCheck.checked = this.skipDuplicates;
    dupCheck.addEventListener("change", () => {
      this.skipDuplicates = dupCheck.checked;
      this.#renderQueue();
    });
    const dupText = document.createElement("span");
    dupText.textContent = "Ignorar automaticamente livros que já existem na biblioteca";
    dupRow.append(dupCheck, dupText);

    // 4. Rodapé de Ação
    const footer = document.createElement("div");
    footer.className = "form-actions";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn--ghost";
    cancelBtn.textContent = "Cancelar";
    cancelBtn.addEventListener("click", () => this.modal.close());

    const saveAllBtn = document.createElement("button");
    saveAllBtn.type = "button";
    saveAllBtn.className = "btn btn--primary";
    saveAllBtn.textContent = "Salvar livros (0)";
    saveAllBtn.disabled = true;
    saveAllBtn.addEventListener("click", () => this.#commitBatch());

    footer.append(cancelBtn, saveAllBtn);

    this.dom = {
      statusMsg,
      queueTitle,
      clearQueueBtn,
      queueList,
      saveAllBtn,
    };

    wrapper.append(defaultsBox, scanPanel, queueHeader, queueList, dupRow, footer);
    this.#renderQueue();
    return wrapper;
  }

  async #enqueueIsbn(rawIsbn) {
    const parsed = parsePublicationCode(rawIsbn);
    if (!parsed.type) {
      this.dom.statusMsg.textContent = `Código "${rawIsbn}" não parece ser um ISBN-10, ISBN-13, ISSN ou EAN 977 válido.`;
      return;
    }

    const codeDisplay = parsed.type === "issn" ? parsed.formatted : parsed.code;
    const codeLabel = parsed.type === "issn" ? "ISSN" : "ISBN";

    if (
      this.queue.some(
        (item) =>
          item.isbn === codeDisplay &&
          (parsed.type !== "issn" || (parsed.volume !== null && item.seriesVolume === parsed.volume))
      )
    ) {
      this.dom.statusMsg.textContent = `${codeLabel} ${codeDisplay}${parsed.volume ? ` (Vol. #${parsed.volume})` : ""} já está na fila atual.`;
      return;
    }

    const existingDuplicate = this.libraryService.findDuplicateBook({
      isbn: codeDisplay,
      seriesVolume: parsed.volume,
    });
    const entry = {
      uid: generateId("batch"),
      isbn: codeDisplay,
      status: "loading",
      title: "",
      author: "",
      year: null,
      pages: null,
      coverUrl: "",
      seriesName: "",
      seriesVolume: parsed.volume ?? null,
      seriesTotalVolumes: null,
      source: "",
      duplicateOf: existingDuplicate ? existingDuplicate.title : null,
    };

    this.queue.unshift(entry);
    this.dom.statusMsg.textContent = `${codeLabel} ${codeDisplay} capturado! Buscando informações...`;
    this.#renderQueue();

    try {
      let metadata = null;
      if (parsed.type === "issn") {
        metadata = this.libraryService.findTemplateByIssn(rawIsbn);
        if (!metadata) {
          metadata = await this.lookupService.lookupByIssn(rawIsbn);
        }
      } else {
        metadata = await this.lookupService.lookupByIsbn(parsed.code);
      }

      if (metadata && metadata.title) {
        entry.status = "ready";
        entry.title = metadata.title;
        entry.author = metadata.author || "Autor desconhecido";
        entry.year = metadata.year ?? null;
        entry.pages = metadata.pages ?? null;
        entry.coverUrl = metadata.coverUrl || "";
        entry.source = metadata.source || "";

        const resolvedSeries = resolveSeriesAgainstLibrary({
          title: entry.title,
          seriesName: metadata.seriesName,
          seriesVolume: parsed.volume ?? metadata.seriesVolume,
          existingSeries: this.libraryService.getSeriesSummary(),
          seriesSuggestions: this.libraryService.getSeriesSuggestions(),
        });
        entry.seriesName = resolvedSeries.seriesName || metadata.seriesName || "";
        entry.seriesVolume = parsed.volume ?? resolvedSeries.seriesVolume ?? metadata.seriesVolume ?? null;
        entry.seriesTotalVolumes =
          resolvedSeries.seriesTotalVolumes ?? metadata.seriesTotalVolumes ?? null;

        if (!entry.duplicateOf) {
          const titleDup = this.libraryService.findDuplicateBook({
            isbn: entry.isbn,
            title: entry.title,
            author: entry.author,
            seriesVolume: entry.seriesVolume,
          });
          if (titleDup) {
            entry.duplicateOf = titleDup.title;
          }
        }
      } else {
        entry.status = "not-found";
        entry.title = `Livro ${codeLabel} ${codeDisplay}${parsed.volume ? ` — Vol. ${parsed.volume}` : ""}`;
        entry.author = "Autor a preencher";
      }
    } catch {
      entry.status = "not-found";
      entry.title = `Livro ${codeLabel} ${codeDisplay}${parsed.volume ? ` — Vol. ${parsed.volume}` : ""}`;
      entry.author = "Autor a preencher";
    }

    this.#renderQueue();
  }

  #renderQueue() {
    const { queueTitle, clearQueueBtn, queueList, saveAllBtn } = this.dom;
    if (!queueList) return;

    queueTitle.textContent = `Fila de livros escaneados (${this.queue.length})`;
    clearQueueBtn.hidden = this.queue.length === 0;
    queueList.replaceChildren();

    if (this.queue.length === 0) {
      const empty = document.createElement("p");
      empty.className = "book-card__meta";
      empty.textContent = "Nenhum código escaneado ainda.";
      queueList.appendChild(empty);
      saveAllBtn.disabled = true;
      saveAllBtn.textContent = "Salvar livros (0)";
      return;
    }

    let eligibleCount = 0;

    for (const item of this.queue) {
      const willSkip = Boolean(item.duplicateOf && this.skipDuplicates);
      if (item.status !== "loading" && !willSkip) {
        eligibleCount += 1;
      }

      const row = document.createElement("div");
      row.className = `batch-item${willSkip ? " is-duplicate" : ""}`;

      const thumb = document.createElement("div");
      thumb.className = "lookup-result-item__thumb";
      if (item.coverUrl) {
        const img = document.createElement("img");
        img.className = "book-cover__img";
        img.src = item.coverUrl;
        img.alt = item.title;
        thumb.appendChild(img);
      } else {
        const ph = document.createElement("div");
        ph.className = "book-cover__placeholder";
        ph.style.setProperty("--cover-accent", DEFAULT_CATEGORY_COLOR);
        const ini = document.createElement("span");
        ini.className = "book-cover__initials";
        ini.style.fontSize = "0.78rem";
        ini.textContent = "ISBN";
        ph.appendChild(ini);
        thumb.appendChild(ph);
      }

      const info = document.createElement("div");
      info.className = "batch-item__info";

      const titleEl = document.createElement("strong");
      titleEl.textContent =
        item.status === "loading"
          ? `Buscando ISBN ${item.isbn}...`
          : item.title || `ISBN ${item.isbn}`;

      const metaEl = document.createElement("span");
      metaEl.className = "book-card__meta";
      if (item.status === "loading") {
        metaEl.textContent = "Consultando BrasilAPI, Google Books e Open Library...";
      } else {
        const parts = [item.author, `${getIdentifierLabel(item.isbn)} ${item.isbn}`];
        if (item.seriesName) {
          parts.push(
            item.seriesVolume != null
              ? `Série: ${item.seriesName} (#${item.seriesVolume})`
              : `Série: ${item.seriesName}`
          );
        }
        if (item.year) parts.push(String(item.year));
        if (item.status === "not-found") parts.push("Metadados não encontrados (edite depois)");
        metaEl.textContent = parts.filter(Boolean).join(" • ");
      }

      info.append(titleEl, metaEl);

      if (item.duplicateOf) {
        const dupBadge = document.createElement("span");
        dupBadge.className = "badge badge--reading";
        dupBadge.textContent = this.skipDuplicates
          ? `Já existe na biblioteca (será ignorado)`
          : `Duplicado de "${item.duplicateOf}" (será adicionado)`;
        info.appendChild(dupBadge);
      }

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "icon-btn icon-btn--danger";
      removeBtn.setAttribute("aria-label", `Remover ISBN ${item.isbn} da fila`);
      removeBtn.textContent = "Remover";
      removeBtn.addEventListener("click", () => {
        this.queue = this.queue.filter((entry) => entry.uid !== item.uid);
        this.#renderQueue();
      });

      row.append(thumb, info, removeBtn);
      queueList.appendChild(row);
    }

    saveAllBtn.disabled = eligibleCount === 0;
    saveAllBtn.textContent =
      eligibleCount === 1
        ? "Salvar 1 livro no acervo"
        : `Salvar ${eligibleCount} livros no acervo`;
  }

  #commitBatch() {
    const readyItems = this.queue
      .filter((item) => item.status !== "loading")
      .map((item) => ({
        title: item.title || `Livro ISBN ${item.isbn}`,
        author: item.author || "Autor desconhecido",
        categoryId: this.defaultCategoryId || null,
        shelfLocation: this.defaultShelfLocation || "",
        seriesName: item.seriesName || "",
        seriesVolume: item.seriesVolume ?? null,
        seriesTotalVolumes: item.seriesTotalVolumes ?? null,
        status: READING_STATUS.SHELF,
        isWishlist: false,
        year: item.year,
        pages: item.pages,
        isbn: item.isbn,
        coverUrl: item.coverUrl,
      }));

    const result = this.libraryService.addBooksBatch(readyItems, {
      skipDuplicates: this.skipDuplicates,
    });

    this.modal.close();
    if (typeof this.onBatchSaved === "function") {
      this.onBatchSaved(result);
    }
  }

  #playBeep() {
    if (!this.soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.audioCtx || this.audioCtx.state === "closed") {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === "suspended") {
        void this.audioCtx.resume();
      }
      const ctx = this.audioCtx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.11);
    } catch {
      // Ignora caso áudio seja bloqueado
    }
  }
}
