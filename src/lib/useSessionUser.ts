"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { UserProfile } from "@/types";
import { readSessionRaw, subscribeSession } from "@/lib/session";

const noopSubscribe = () => () => {};

/**
 * Logged-in user for a protected page. Redirects to "/" when there is no session.
 * Returns null during server render / hydration, then the stored user.
 * Call saveSession() to update it — every page using this hook re-renders.
 */
export function useSessionUser(): UserProfile | null {
  const router = useRouter();
  const raw = useSyncExternalStore(subscribeSession, readSessionRaw, () => null);
  // false during hydration, true afterwards — avoids redirecting before the
  // client snapshot of the session has been read.
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const user = useMemo(() => (raw ? (JSON.parse(raw) as UserProfile) : null), [raw]);

  useEffect(() => {
    if (isClient && !raw) router.replace("/");
  }, [isClient, raw, router]);

  return user;
}
