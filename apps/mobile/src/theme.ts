import { designTokens, type AppLanguage } from "@apex-pos/shared";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "react-native";
import { languageController } from "./i18n";

const fontFamilies = {
  en: {
    regular: "Inter_400Regular",
    medium: "Inter_500Medium",
    semibold: "Inter_600SemiBold",
    bold: "Inter_700Bold",
  },
  ar: {
    regular: "IBMPlexSansArabic_400Regular",
    medium: "IBMPlexSansArabic_500Medium",
    semibold: "IBMPlexSansArabic_600SemiBold",
    bold: "IBMPlexSansArabic_700Bold",
  },
} as const;

export function useColors() {
  const scheme = useColorScheme();
  return designTokens.color[scheme === "dark" ? "dark" : "light"];
}

export function useAppLanguage() {
  useTranslation();
  return languageController.getLanguage();
}

export function getFontFamily(
  language: AppLanguage,
  weight: keyof (typeof fontFamilies)["en"] = "regular",
) {
  return fontFamilies[language][weight];
}
