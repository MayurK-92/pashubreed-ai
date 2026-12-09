import { useLanguage } from "./i18n/language";
import { useState, type FormEvent } from "react";
import { LockKeyhole, UserRound } from "lucide-react";
import { appDestination, authAction } from "./api/auth";
import "./login.css";

export function Login() {
  const {l} = useLanguage();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      await authAction("login", {
        username: String(data.get("username")),
        password: String(data.get("password")),
        remember: data.has("remember"),
      });
      location.replace(appDestination());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : l("Could not sign in. Try again."));
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-layout">
        <header className="login-brand">
          <img src="/login-mark.png" width="96" height="120" alt="" />
          <h1>PashuBreed-AI</h1>
          <p>{l("Image-based Breed Recognition")}<br className="login-brand-break" /> {l("for Cattle and Buffaloes of India")}</p>
        </header>
        <section className="login-card" aria-labelledby="login-title">
          <h2 id="login-title">{l("Login to PashuBreed-AI")}</h2>
          <form onSubmit={submit} method="post">
            <label className="login-field">
              <UserRound aria-hidden="true" />
              <span className="sr-only">{l("User ID / Mobile Number")}</span>
              <input required name="username" autoComplete="username" maxLength={64}
                placeholder={l("User ID / Mobile Number")} />
            </label>
            <label className="login-field">
              <LockKeyhole aria-hidden="true" />
              <span className="sr-only">{l("Password")}</span>
              <input required name="password" type="password" maxLength={128}
                autoComplete="current-password" placeholder={l("Password")} />
            </label>
            <div className="login-options">
              <label><input name="remember" type="checkbox" /> {l("Remember me")}</label>
            </div>
            <button type="submit" className="login-submit" disabled={busy}>
              {busy ? l("Please wait…") : l("Login")}
            </button>
          </form>
          {message && <p className="login-status" role="alert">{l(message)}</p>}
        </section>
      </div>
    </main>
  );
}
