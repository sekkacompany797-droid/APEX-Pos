import AsyncStorage from "@react-native-async-storage/async-storage";
import { I18nManager } from "react-native";
import {
  createLanguageController,
  getTextDirection,
} from "@apex-pos/shared";

export const languageController = createLanguageController({
  storage: {
    getItem: (key) => AsyncStorage.getItem(key),
    setItem: (key, value) => AsyncStorage.setItem(key, value),
  },
  onLanguageChange(language) {
    I18nManager.allowRTL(true);
    I18nManager.swapLeftAndRightInRTL(true);
    I18nManager.forceRTL(getTextDirection(language) === "rtl");
  },
});
