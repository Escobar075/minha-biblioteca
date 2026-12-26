import {
  BOOK_FORMAT_LABELS,
  READING_STATUS,
  READING_STATUS_LABELS,
} from "../domain/constants.js";

/**
 * Submódulo do modal de edição em massa expandida (por livros, coleção ou categoria).
 */
export function openMultiEditModalView(modal, {
    books = [],
    preselectedIds = [],
    categories = [],
    seriesList = [],
    locationSuggestions = [],
    tagSuggestions = [],
    onSubmit,
  }) {
    modal.open("Edição em massa");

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

    const catField = modal.createSelectField(
      "Nova categoria",
      "categoryId",
      [
        { value: "__keep__", label: "— Manter categoria atual —" },
        { value: "", label: "Sem categoria" },
        ...categories.map((c) => ({ value: c.id, label: c.name })),
      ],
      "__keep__"
    );

    const statusField = modal.createSelectField(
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

    const formatField = modal.createSelectField(
      "Novo formato",
      "format",
      [
        { value: "__keep__", label: "— Manter formato atual —" },
        ...Object.entries(BOOK_FORMAT_LABELS).map(([value, label]) => ({ value, label })),
      ],
      "__keep__"
    );

    const locationField = modal.createInputField("Nova localização física", "shelfLocation", "text", "");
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

    const seriesNameField = modal.createInputField("Definir coleção / série", "seriesName", "text", "");
    seriesNameField.querySelector("input").placeholder = "Deixe em branco para manter";

    const seriesTotalField = modal.createInputField("Total de volumes da coleção", "seriesTotalVolumes", "number", "");
    const stInput = seriesTotalField.querySelector("input");
    stInput.min = "1";
    stInput.placeholder = "Deixe em branco para manter";

    const publisherField = modal.createInputField("Editora", "publisher", "text", "");
    publisherField.querySelector("input").placeholder = "Deixe em branco para manter";

    const tagsField = modal.createInputField("Adicionar tags (separadas por vírgula)", "addTags", "text", "");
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
    cancelBtn.addEventListener("click", () => modal.close());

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

    modal.bodyEl.appendChild(form);
  }
