import { stripDangerousKeys } from "./validators.js";

/**
 * Motor puro de resolução de conflitos e merge granular por registro (book.id e category.id).
 */

function parseTimestamp(value) {
  if (!value) {
    return 0;
  }
  const ms = Date.parse(String(value));
  return Number.isNaN(ms) ? 0 : ms;
}

function getEffectiveTimestamp(record) {
  if (!record || typeof record !== "object") {
    return 0;
  }
  return Math.max(
    parseTimestamp(record.updatedAt),
    parseTimestamp(record.deletedAt),
    parseTimestamp(record.createdAt)
  );
}

export function mergeRecordsById(localRecords = [], remoteRecords = []) {
  const localById = new Map();
  for (const rawItem of localRecords) {
    const item = stripDangerousKeys(rawItem);
    if (item && item.id) {
      localById.set(item.id, item);
    }
  }

  const remoteById = new Map();
  for (const rawItem of remoteRecords) {
    const item = stripDangerousKeys(rawItem);
    if (item && item.id) {
      remoteById.set(item.id, item);
    }
  }

  const allIds = new Set([...localById.keys(), ...remoteById.keys()]);
  const active = [];
  const tombstones = [];
  const allRecords = [];
  const stats = {
    addedFromRemote: 0,
    updatedFromRemote: 0,
    deletedFromRemote: 0,
    keptLocal: 0,
  };

  for (const id of allIds) {
    const local = localById.get(id) || null;
    const remote = remoteById.get(id) || null;

    let winner;
    if (local && !remote) {
      winner = local;
      stats.keptLocal += 1;
    } else if (!local && remote) {
      winner = remote;
      if (remote.deletedAt) {
        stats.deletedFromRemote += 1;
      } else {
        stats.addedFromRemote += 1;
      }
    } else {
      const localTs = getEffectiveTimestamp(local);
      const remoteTs = getEffectiveTimestamp(remote);

      if (remoteTs > localTs) {
        winner = remote;
        if (remote.deletedAt && !local.deletedAt) {
          stats.deletedFromRemote += 1;
        } else {
          stats.updatedFromRemote += 1;
        }
      } else {
        winner = local;
        stats.keptLocal += 1;
      }
    }

    const normalizedUpdatedAt =
      winner.updatedAt || winner.deletedAt || winner.createdAt || new Date().toISOString();

    if (winner.deletedAt) {
      const tombstone = {
        id: winner.id,
        updatedAt: normalizedUpdatedAt,
        deletedAt: winner.deletedAt,
      };
      tombstones.push(tombstone);
      allRecords.push(tombstone);
    } else {
      const cleanRecord = {
        ...winner,
        updatedAt: normalizedUpdatedAt,
        deletedAt: null,
      };
      active.push(cleanRecord);
      allRecords.push(cleanRecord);
    }
  }

  return { active, tombstones, allRecords, stats };
}

export function mergeSettings(localSettings, remoteSettings) {
  const local =
    localSettings && typeof localSettings === "object" ? stripDangerousKeys(localSettings) : {};
  const remote =
    remoteSettings && typeof remoteSettings === "object" ? stripDangerousKeys(remoteSettings) : {};

  const localTs = parseTimestamp(local.updatedAt);
  const remoteTs = parseTimestamp(remote.updatedAt);

  if (remoteTs > localTs) {
    return {
      ...local,
      ...remote,
      theme: remote.theme ?? local.theme ?? null,
    };
  }

  return {
    ...remote,
    ...local,
  };
}

export function mergeLibraries(localState = {}, remoteState = {}) {
  const localCategoryEntries = [
    ...(Array.isArray(localState.categories) ? localState.categories : []),
    ...(Array.isArray(localState.categoryTombstones) ? localState.categoryTombstones : []),
  ];
  const remoteCategoryEntries = [
    ...(Array.isArray(remoteState.categories) ? remoteState.categories : []),
    ...(Array.isArray(remoteState.categoryTombstones) ? remoteState.categoryTombstones : []),
  ];

  const mergedCategories = mergeRecordsById(localCategoryEntries, remoteCategoryEntries);
  const validCategoryIds = new Set(mergedCategories.active.map((cat) => cat.id));

  const localBookEntries = [
    ...(Array.isArray(localState.books) ? localState.books : []),
    ...(Array.isArray(localState.bookTombstones) ? localState.bookTombstones : []),
  ];
  const remoteBookEntries = [
    ...(Array.isArray(remoteState.books) ? remoteState.books : []),
    ...(Array.isArray(remoteState.bookTombstones) ? remoteState.bookTombstones : []),
  ];

  const mergedBooks = mergeRecordsById(localBookEntries, remoteBookEntries);

  const safeBooks = mergedBooks.active.map((book) => ({
    ...book,
    categoryId: book.categoryId && validCategoryIds.has(book.categoryId) ? book.categoryId : null,
  }));

  const mergedSettings = mergeSettings(localState.settings, remoteState.settings);

  return {
    categories: mergedCategories.active,
    categoryTombstones: mergedCategories.tombstones,
    allCategories: mergedCategories.allRecords,
    books: safeBooks,
    bookTombstones: mergedBooks.tombstones,
    allBooks: [
      ...safeBooks,
      ...mergedBooks.tombstones,
    ],
    settings: mergedSettings,
    stats: {
      books: mergedBooks.stats,
      categories: mergedCategories.stats,
    },
  };
}
