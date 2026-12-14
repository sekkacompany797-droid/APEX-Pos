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
import { languageController } from "./i18n";
import "./index.css";
import "./components/ui.css";

await languageController.ready;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nextProvider i18n={languageController.i18n}>
      <AuthGate />
    </I18nextProvider>
  </React.StrictMode>,
);
