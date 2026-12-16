import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { getTextDirection, InventoryApiError, type AuthUser } from "@apex-pos/shared";
import { Button, Input, LoadingIndicator } from "./components";
import { LanguageSwitcher } from "./components/LanguageSwitcher";
import { authExpiredEvent, clearAccessToken, inventoryApi, readAccessToken, readRefreshToken, storeAccessToken, storeRefreshToken } from "./inventory-api";
import { languageController } from "./i18n";
import App from "./App";
import BusinessRegistration from "./BusinessRegistration";
import "./auth.css";

type AuthError =
  | "auth.invalidCredentials"
  | "auth.rateLimited"
  | "auth.unavailable"
  | "inventory.invalidForm"
  | "inventory.requestFailed";

export function getAuthError(error: unknown): AuthError {
  if (error instanceof Error && error.name === "ZodError") return "inventory.invalidForm";
  if (!(error instanceof InventoryApiError)) return "auth.unavailable";
  if (error.code === "network_error") return "auth.unavailable";
  if (error.code === "invalid_credentials") return "auth.invalidCredentials";
  if (error.status === 401) return "auth.invalidCredentials";
  if (error.status === 429) return "auth.rateLimited";
  return error.status >= 500 ? "auth.unavailable" : "inventory.requestFailed";
}

export default function AuthGate() {
  const { t } = useTranslation();
  const language = languageController.getLanguage();
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [error, setError] = useState<AuthError | null>(null);
  const [registration, setRegistration] = useState(false);
  const [authenticatedUser, setAuthenticatedUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    let active = true;
    let refreshTimer: number | undefined;
    let refreshPromise: Promise<unknown> | null = null;
    const handleExpired = (event: Event) => {
      if (!active) return;
      setAuthenticated(false);
      setChecking(false);
      setSessionExpired((event as CustomEvent<{ expired?: boolean }>).detail?.expired ?? false);
    };
    window.addEventListener(authExpiredEvent, handleExpired);

    void (async () => {
      if (!readAccessToken()) {
        if (active) setChecking(false);
        return;
      }
      try {
        const currentUser = await inventoryApi.currentUser();
        if (active) {
          setAuthenticatedUser(currentUser);
          setAuthenticated(true);
          let refreshToken = readRefreshToken();
          if (refreshToken) {
            refreshTimer = window.setInterval(() => {
              const tokenToRefresh = refreshToken;
              if (!tokenToRefresh) return;
              if (refreshPromise) return;
              refreshPromise = inventoryApi.refreshSession(tokenToRefresh)
                .then((session) => {
                  storeAccessToken(session.accessToken);
                  storeRefreshToken(session.refreshToken);
                  refreshToken = session.refreshToken;
                })
                .catch((error: unknown) => {
                  if (error instanceof InventoryApiError && error.status === 401) clearAccessToken(true);
                })
                .finally(() => { refreshPromise = null; });
            }, 7 * 60 * 60 * 1000);
          }
        }
      } catch (sessionError) {
        if (sessionError instanceof InventoryApiError && sessionError.status === 401) {
          clearAccessToken(true);
          return;
        }
        setError(getAuthError(sessionError));
      } finally {
        if (active) setChecking(false);
      }
    })();

    return () => {
      active = false;
      if (refreshTimer !== undefined) window.clearInterval(refreshTimer);
      window.removeEventListener(authExpiredEvent, handleExpired);
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setError(null);
    try {
      const session = await inventoryApi.login({
        email: String(form.get("email") ?? ""),
        password: String(form.get("password") ?? ""),
      });
      storeAccessToken(session.accessToken);
      if (session.refreshToken) storeRefreshToken(session.refreshToken);
      setAuthenticatedUser(await inventoryApi.currentUser());
      setAuthenticated(true);
      setSessionExpired(false);
    } catch (loginError) {
      setError(getAuthError(loginError));
    } finally {
      setSubmitting(false);
    }
  }

  if (checking) {
    return (
      <main className="auth-page" dir={getTextDirection(language)}>
        <div className="auth-loading"><LoadingIndicator label={t("auth.loadingSession")} /></div>
      </main>
    );
  }
  if (authenticated) return <App onSignOut={clearAccessToken} authUser={authenticatedUser} />;
  if (registration) return (
    <BusinessRegistration
      onRegistered={() => {
        void (async () => {
          setAuthenticatedUser(await inventoryApi.currentUser());
          setAuthenticated(true);
        })();
      }}
      onCancel={() => setRegistration(false)}
    />
  );

  return (
    <main className="auth-page" dir={getTextDirection(language)}>
      <header className="auth-topbar">
        <a className="wordmark" href="/" aria-label={t("app.name")} dir="ltr">
          <span className="brand-symbol" aria-hidden="true">
            <span className="brand-bar brand-bar--one" />
            <span className="brand-bar brand-bar--two" />
            <span className="brand-bar brand-bar--three" />
            <span className="brand-spark" />
          </span>
          <span className="brand-name"><strong>APEX</strong><span className="brand-product">POS</span></span>
        </a>
        <div className="auth-actions">
          <a className="auth-pricing-link" href="/pricing">Pricing Plans</a>
          <LanguageSwitcher />
        </div>
      </header>
      <section className="auth-card" aria-labelledby="auth-title">
        <p className="hero-kicker"><span className="kicker-spark" aria-hidden="true" />{t("app.category")}</p>
        <h1 id="auth-title">{t("auth.title")}</h1>
        <p className="auth-subtitle">{t("auth.subtitle")}</p>
        {sessionExpired && <p className="auth-message" role="status">{t("auth.sessionExpired")}</p>}
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          <Input
            name="email"
            type="email"
            label={t("auth.email")}
            autoComplete="username"
            required
            autoFocus
          />
          <Input
            name="password"
            type="password"
            label={t("auth.password")}
            autoComplete="current-password"
            required
          />
          {error && (
            <p className="auth-error" role="alert" aria-live="polite">
              {t(error)}
            </p>
          )}
          <Button type="submit" loading={submitting} className="auth-submit">
            {submitting ? t("auth.signingIn") : t("auth.signIn")}
          </Button>
          <Button type="button" variant="secondary" className="auth-submit" onClick={() => setRegistration(true)}>
            {t("auth.createAccount")}
          </Button>
        </form>
      </section>
    </main>
  );
}
