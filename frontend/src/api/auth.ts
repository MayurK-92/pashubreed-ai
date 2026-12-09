export interface Account {
  id: string;
  username: string;
  role?: "worker" | "admin";
}

interface Credentials {
  username: string;
  password: string;
  remember: boolean;
}

export async function accountSession(signal?: AbortSignal): Promise<Account | null> {
  const response = await fetch("/api/auth/session", { cache: "no-store", signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Could not check your session. Try again.");
  return response.json();
}

export async function authAction(action: "login" | "logout", credentials?: Credentials) {
  const response = await fetch("/api/auth/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials ?? {}),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : "Could not complete the request. Try again.");
  }
}

export function appDestination() {
  const next = new URLSearchParams(location.search).get("next");
  if (!next?.startsWith("/")) return "/";
  try {
    const url = new URL(next, location.origin);
    if (url.origin === location.origin && !/^\/login\/?$/.test(url.pathname)) return url.href;
  } catch {
    // Ignore malformed return URLs.
  }
  return "/";
}

export function goToLogin() {
  location.replace("/login?next=" + encodeURIComponent(location.pathname + location.search));
}
