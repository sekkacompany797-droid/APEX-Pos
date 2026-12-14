import { Suspense, use } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  View,
} from "react-native";
import { I18nextProvider } from "react-i18next";
import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import { IBMPlexSansArabic_400Regular } from "@expo-google-fonts/ibm-plex-sans-arabic/400Regular";
import { IBMPlexSansArabic_500Medium } from "@expo-google-fonts/ibm-plex-sans-arabic/500Medium";
import { IBMPlexSansArabic_600SemiBold } from "@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold";
import { IBMPlexSansArabic_700Bold } from "@expo-google-fonts/ibm-plex-sans-arabic/700Bold";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { designTokens, getTextDirection } from "@apex-pos/shared";
import { languageController } from "../src/i18n";
import { useColors } from "../src/theme";

function InitializingApp() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
  });

  if (fontError) throw fontError;

  if (!fontsLoaded) {
    return (
      <View style={[styles.startup, { backgroundColor: designTokens.color.light.canvas }]}>
        <ActivityIndicator accessible={false} color={designTokens.color.light.brand} />
      </View>
    );
  }

  return (
    <I18nextProvider i18n={languageController.i18n}>
      <Suspense
        fallback={
          <View style={[styles.startup, { backgroundColor: designTokens.color.light.canvas }]}>
            <ActivityIndicator accessible={false} color={designTokens.color.light.brand} />
          </View>
        }
      >
        <ReadyLayout />
      </Suspense>
    </I18nextProvider>
  );
}

function ReadyLayout() {
  use(languageController.ready);
  const colors = useColors();
  const language = languageController.getLanguage();

  return (
    <View style={[styles.root, { direction: getTextDirection(language), backgroundColor: colors.canvas }]}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }} />
    </View>
  );
}

export default function RootLayout() {
  return <InitializingApp />;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  startup: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
