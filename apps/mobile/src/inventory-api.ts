import AsyncStorage from "@react-native-async-storage/async-storage";
import { createInventoryApi } from "@apex-pos/shared";

const accessTokenKey = "apex.accessToken";
const sessionListeners = new Set<(token: string | null, expired: boolean) => void>();

export async function readAccessToken() {
  return AsyncStorage.getItem(accessTokenKey);
}

export async function storeAccessToken(token: string) {
  await AsyncStorage.setItem(accessTokenKey, token);
  sessionListeners.forEach((listener) => listener(token, false));
}

export async function clearAccessToken(expired = false) {
  await AsyncStorage.removeItem(accessTokenKey);
  sessionListeners.forEach((listener) => listener(null, expired));
}

export function subscribeToSession(listener: (token: string | null, expired: boolean) => void) {
  sessionListeners.add(listener);
  return () => { sessionListeners.delete(listener); };
}

export const inventoryApi = createInventoryApi({
  baseUrl: process.env.EXPO_PUBLIC_API_URL ?? "https://apex-pos-api-k45y.onrender.com",
  getAccessToken: readAccessToken,
  onUnauthorized: () => { void clearAccessToken(true); },
});
