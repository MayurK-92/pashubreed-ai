import { useLanguage } from "./i18n/language";
import { useEffect, useState } from "react";
import { App } from "./App";
import { accountSession, appDestination, goToLogin, type Account } from "./api/auth";
import { Login } from "./Login";
import { AdminApp } from "./AdminApp";

export function AuthenticatedApp() {
  const {l} = useLanguage();
  const [account, setAccount] = useState<Account>();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const loginPage = /^\/login\/?$/.test(location.pathname);

  useEffect(() => {
    let pending: AbortController | undefined;
    async function check() {
      pending?.abort();
      const request = new AbortController();
      pending = request;
      try {
        const current = await accountSession(request.signal);
        if (request.signal.aborted) return;
        if (loginPage && current) {
          location.replace(current.role === "admin" ? "/admin/dashboard" : appDestination());
        } else if (current?.role === "admin" && !location.pathname.startsWith("/admin/")) {
          location.replace("/admin/dashboard");
        } else if (current && current.role !== "admin" && /^\/admin(?:\/|$)/.test(location.pathname)) {
          location.replace("/");
        } else if (!loginPage && !current) {
          goToLogin();
        } else {
          setAccount(current ?? undefined);
          setFailed(false);
          setReady(true);
        }
      } catch {
        if (!request.signal.aborted) setFailed(true);
      }
    }
    void check();
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      pending?.abort();
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, [loginPage]);

  if (failed) {
    return <main><p role="alert">{l("Could not check your session.")}</p><button onClick={() => location.reload()}>{l("Try again")}</button></main>;
  }
  if (!ready) return <main><p role="status">{l("Checking your session…")}</p></main>;
  return account ? account.role === "admin" ? <AdminApp account={account}/> : <App key={account.id} account={account} /> : <Login />;
}
