import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type AppLanguage } from "@apex-pos/shared";
import { languageController } from "../i18n";

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const [saveFailed, setSaveFailed] = useState(false);
  const language = languageController.getLanguage();

  function changeLanguage(nextLanguage: AppLanguage) {
    setSaveFailed(false);
    void languageController.setLanguage(nextLanguage).catch((error: unknown) => {
      console.error("Could not save the selected language.", error);
      setSaveFailed(true);
    });
  }

  return (
    <div className="language-control">
      <span className="language-label">{t("language.label")}</span>
      <div className="language-options" role="group" aria-label={t("language.label")}>
        <button
          type="button"
          className="language-option"
          aria-pressed={language === "en"}
          aria-label={t("language.selectEnglish")}
          lang="en"
          onClick={() => changeLanguage("en")}
        >
          {t("language.english")}
        </button>
        <button
          type="button"
          className="language-option"
          aria-pressed={language === "ar"}
          aria-label={t("language.selectArabic")}
          lang="ar"
          onClick={() => changeLanguage("ar")}
        >
          {t("language.arabic")}
        </button>
      </div>
      {saveFailed && (
        <span className="language-error" role="alert">
          {t("states.errorDescription", { lng: i18n.language })}
        </span>
      )}
    </div>
  );
}
