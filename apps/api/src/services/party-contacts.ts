export function normalizePhone(phone?: string) {
  if (!phone) return undefined;
  const westernDigits = phone.replace(/[٠-٩۰-۹]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
  const normalized = westernDigits.replace(/\D/g, "");
  return normalized || undefined;
}

export function normalizeEmail(email?: string) {
  return email?.trim().toLowerCase() || undefined;
}

export function contactIndexValues(phone?: string, email?: string) {
  const normalizedPhone = normalizePhone(phone);
  const normalizedEmail = normalizeEmail(email);
  return {
    ...(normalizedPhone ? { normalizedPhone } : {}),
    ...(normalizedEmail ? { normalizedEmail } : {}),
  };
}
