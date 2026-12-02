import { UserProfile } from "@/types";

const SESSION_KEY = "s777_user";

// Subscribers are notified whenever the session changes in this tab, so every
// component reading it through useSessionUser() re-renders with the new value.
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// Raw JSON string — a stable snapshot for useSyncExternalStore.
export function readSessionRaw(): string | null {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem(SESSION_KEY);
}

export function saveSession(user: UserProfile) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
  notify();
}

export function loadSession(): UserProfile | null {
  const raw = readSessionRaw();
  return raw ? JSON.parse(raw) : null;
}

export function clearSession() {
  sessionStorage.removeItem(SESSION_KEY);
  notify();
}
