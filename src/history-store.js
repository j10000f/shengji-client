import { emptyHistory, recordPublicSnapshot } from "./history-model.js";

const entries = new Map();
const keyFor = (room) => `shengji_public_history_v1:${room}`;

function entryFor(room) {
  if (!entries.has(room)) {
    let history = emptyHistory(room), storageError = null;
    try {
      const saved = JSON.parse(localStorage.getItem(keyFor(room)) || "null");
      if (saved?.version === 1 && saved.room === room && Array.isArray(saved.rounds)) history = saved;
    } catch {
      storageError = "History could not be restored. This tab will keep recording.";
    }
    entries.set(room, { snapshot: { history, storageError }, listeners: new Set(), timer: null });
  }
  return entries.get(room);
}

function notify(entry) {
  for (const listener of entry.listeners) listener();
}

function flush(room, entry) {
  clearTimeout(entry.timer);
  entry.timer = null;
  try {
    localStorage.setItem(keyFor(room), JSON.stringify(entry.snapshot.history));
    if (entry.snapshot.storageError) {
      entry.snapshot = { ...entry.snapshot, storageError: null };
      notify(entry);
    }
  } catch {
    entry.snapshot = { ...entry.snapshot,
      storageError: "History is kept in this tab, but browser storage is unavailable or full. Copy the summary before closing." };
    notify(entry);
  }
}

// Called exclusively from the public Convex subscription; never pass private DTOs.
export function observePublicHistory(snapshot) {
  if (!snapshot.room) return;
  const entry = entryFor(snapshot.room);
  try {
    const history = recordPublicSnapshot(entry.snapshot.history, snapshot);
    if (history === entry.snapshot.history) return;
    entry.snapshot = { ...entry.snapshot, history };
    notify(entry);
    clearTimeout(entry.timer);
    entry.timer = setTimeout(() => flush(snapshot.room, entry), 150);
  } catch {
    // Recording failure must never prevent the native game from running.
    entry.snapshot = { ...entry.snapshot, storageError: "An update could not be recorded. The game can continue; the summary may be partial." };
    notify(entry);
  }
}

export function subscribeHistory(room, listener) {
  const entry = entryFor(room);
  entry.listeners.add(listener);
  return () => entry.listeners.delete(listener);
}

export function getHistorySnapshot(room) {
  return entryFor(room).snapshot;
}

export function readHistoryPreference(key, fallback = false) {
  try {
    const value = localStorage.getItem(`shengji_history_${key}`);
    return value === null ? fallback : value === "true";
  } catch { return fallback; }
}

export function writeHistoryPreference(key, value) {
  try { localStorage.setItem(`shengji_history_${key}`, String(value)); } catch { /* Recording still works in memory. */ }
}

export function readHistoryNotation() {
  try {
    const value = localStorage.getItem("shengji_history_notation");
    return ["graphics", "readable", "bridge"].includes(value) ? value : "bridge";
  } catch { return "bridge"; }
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    for (const [room, entry] of entries) if (entry.timer) flush(room, entry);
  });
}
