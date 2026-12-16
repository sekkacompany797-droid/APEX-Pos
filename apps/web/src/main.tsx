import React from "react";
import ReactDOM from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "@apex-pos/shared/tokens.css";
import AuthGate from "./AuthGate";
import PricingPage from "./PricingPage";
import BusinessRegistration from "./BusinessRegistration";
import { languageController } from "./i18n";
import "./index.css";
import "./components/ui.css";

await languageController.ready;

const rootPage = window.location.pathname === "/pricing"
  ? <PricingPage />
  : window.location.pathname === "/register"
    ? <BusinessRegistration onRegistered={() => { window.location.href = "/"; }} onCancel={() => { window.location.href = "/"; }} />
    : <AuthGate />;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nextProvider i18n={languageController.i18n}>
      {rootPage}
    </I18nextProvider>
  </React.StrictMode>,
);
