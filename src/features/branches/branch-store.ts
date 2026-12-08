/**
 * Which branch this tab works in. Kept outside React because `api()` reads it at
 * the moment each request is sent. Each tab keeps its own choice (sessionStorage);
 * localStorage only decides where the next new tab opens.
 */
import { useSyncExternalStore } from 'react';

export type Selection = number | 'all' | null;

const KEY = 'ayyara.admin.branch';

function parse(value: string | null): Selection {
  if (value === 'all') return 'all';
  return value && /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

// Storage can be unavailable (private mode); the choice then lasts as long as the page.
function stored(storage: () => Storage): Selection {
  try {
    return parse(storage().getItem(KEY));
  } catch {
    return null;
  }
}

function remember(storage: () => Storage, value: Selection) {
  try {
    if (value === null) storage().removeItem(KEY);
    else storage().setItem(KEY, String(value));
  } catch {
    // ignore
  }
}

/** `?branch=` (as in a phone alert's link) is read once and taken out of the address, before the router sees it. */
function takeFromAddress(): Selection {
  const url = new URL(window.location.href);
  const value = url.searchParams.get('branch');
  if (value === null) return null;
  url.searchParams.delete('branch');
  window.history.replaceState(window.history.state, '', url);
  return parse(value);
}

let fromAddress = takeFromAddress();
let current: Selection = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const getSelection = () => current;

export function setSelection(next: Selection) {
  current = next;
  if (next !== null) fromAddress = null;
  remember(() => sessionStorage, next);
  remember(() => localStorage, next);
  emit();
}

/** Where to start, best first: the address, this tab, the last one used. Each is still to be checked. */
export const startingChoices = (): Selection[] => [fromAddress, stored(() => sessionStorage), stored(() => localStorage)];

export const useSelection = () => useSyncExternalStore(subscribe, getSelection);

/* ── Messages about the branch ───────────────────────────────────────── */

export type BranchPrompt =
  /** The server needs to be told the branch and this page didn't. */
  | { kind: 'refresh' }
  /** A form has typing in it; switching would lose it. */
  | { kind: 'unsaved'; next: Selection }
  /** The branch in use can no longer be opened. */
  | { kind: 'moved'; from: string; to: string }
  | null;

let prompt: BranchPrompt = null;

export function setBranchPrompt(next: BranchPrompt) {
  prompt = next;
  emit();
}

export const useBranchPrompt = () => useSyncExternalStore(subscribe, () => prompt);

/* ── Forms with unsaved entries ──────────────────────────────────────── */

const unsaved = new Set<symbol>();

export function registerUnsaved() {
  const token = Symbol('unsaved');
  unsaved.add(token);
  return () => void unsaved.delete(token);
}

export const hasUnsaved = () => unsaved.size > 0;
