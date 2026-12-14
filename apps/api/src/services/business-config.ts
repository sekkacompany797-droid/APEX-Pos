import { BusinessSettings } from "../models/settings.js";
import { env } from "../config/env.js";

export async function getBusinessConfig() {
  const settings = await BusinessSettings.findOne({ singleton: "business" }).lean();
  return {
    currency: settings?.currency ?? env.SALES_CURRENCY,
    taxRateBps: settings?.taxRateBps ?? env.SALES_TAX_RATE_BPS,
  };
}
