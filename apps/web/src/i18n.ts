import {
  createLanguageController,
  getTextDirection,
} from "@apex-pos/shared";

export const languageController = createLanguageController({
  storage: {
    async getItem(key) {
      return window.localStorage.getItem(key);
    },
    async setItem(key, value) {
      window.localStorage.setItem(key, value);
    },
  },
  onLanguageChange(language) {
    document.documentElement.lang = language;
    document.documentElement.dir = getTextDirection(language);
  },
});
