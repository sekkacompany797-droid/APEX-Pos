import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { type AppLanguage } from "@apex-pos/shared";
import { languageController } from "../src/i18n";
import { getFontFamily, useColors } from "../src/theme";

export function LanguageSwitcher() {
  const { t } = useTranslation();
  const colors = useColors();
  const language = languageController.getLanguage();
  const [saveFailed, setSaveFailed] = useState(false);

  function changeLanguage(nextLanguage: AppLanguage) {
    setSaveFailed(false);
    void languageController.setLanguage(nextLanguage).catch((error: unknown) => {
      console.error("Could not save the selected language.", error);
      setSaveFailed(true);
    });
  }

  return (
    <View style={styles.container}>
      <View
        style={[styles.options, { backgroundColor: colors.surface, borderColor: colors.border }]}
        accessibilityRole="radiogroup"
        accessibilityLabel={t("language.label")}
      >
        {(["en", "ar"] as const).map((nextLanguage) => {
          const selected = language === nextLanguage;
          const label = nextLanguage === "en" ? t("language.english") : t("language.arabic");
          const accessibilityLabel = nextLanguage === "en"
            ? t("language.selectEnglish")
            : t("language.selectArabic");

          return (
            <Pressable
              key={nextLanguage}
              accessibilityRole="radio"
              accessibilityLabel={accessibilityLabel}
              accessibilityState={{ checked: selected }}
              onPress={() => changeLanguage(nextLanguage)}
              style={[
                styles.option,
                selected && { backgroundColor: colors.brandSubtle },
              ]}
            >
              <Text
                style={[
                  styles.optionText,
                  { color: selected ? colors.brandStrong : colors.textMuted },
                  { fontFamily: getFontFamily(language, "semibold") },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {saveFailed && (
        <Text
          accessibilityRole="alert"
          style={[styles.error, { color: colors.danger, fontFamily: getFontFamily(language) }]}
        >
          {t("states.errorDescription")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "flex-end",
    gap: 8,
  },
  options: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    padding: 4,
    borderWidth: 1,
    borderRadius: 999,
  },
  option: {
    minWidth: 72,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  optionText: {
    fontSize: 13,
  },
  error: {
    maxWidth: 220,
    fontSize: 12,
    textAlign: "right",
  },
});
