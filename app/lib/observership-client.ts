"use client";

import { getSupabaseBrowserClient } from "../../lib/supabase/browser";
import type { ObservershipCopy } from "./observership-copy";

export async function observershipRequest(path: string, init: RequestInit = {}) {
  let token: string | undefined;
  try {
    const { data } = await getSupabaseBrowserClient().auth.getSession();
    token = data.session?.access_token;
  } catch {
    // Email-only applicants do not need the site account client.
  }
  const headers = new Headers(init.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  const response = await fetch(`/api/observership${path}`, { ...init, headers, cache: "no-store" });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(detail.error || "unavailable");
  }
  return response;
}

export async function saveObservership(path: string, value: unknown) {
  return observershipRequest(path, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value),
  });
}

export async function downloadObservership(path: string, filename: string) {
  const response = await observershipRequest(path);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  const disposition = response.headers.get("content-disposition");
  link.download = disposition?.match(/filename="([a-z0-9_.-]+)"/i)?.[1] ?? filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function observershipError(error: string, t: ObservershipCopy) {
  return Object.hasOwn(t.errors, error) ? t.errors[error as keyof typeof t.errors] : t.errors.unavailable;
}

export function errorCode(error: unknown) {
  return error instanceof Error ? error.message : "unavailable";
}
