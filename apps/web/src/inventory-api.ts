import { createInventoryApi } from "@apex-pos/shared";

const accessTokenKey = "apex.accessToken";
export const authExpiredEvent = "apex:auth-expired";

export function readAccessToken() {
  return window.localStorage.getItem(accessTokenKey);
}

export function storeAccessToken(token: string) {
  window.localStorage.setItem(accessTokenKey, token);
}

export function clearAccessToken(expired = false) {
  window.localStorage.removeItem(accessTokenKey);
  window.dispatchEvent(new CustomEvent(authExpiredEvent, { detail: { expired } }));
}

export const inventoryApi = createInventoryApi({
  baseUrl: import.meta.env.VITE_API_URL ?? "https://apex-pos-api-k45y.onrender.com",
  getAccessToken: readAccessToken,
  onUnauthorized: () => clearAccessToken(true),
});
