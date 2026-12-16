import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, Input, LoadingIndicator, Select } from "./components";
import { LanguageSwitcher } from "./components/LanguageSwitcher";
import { InventoryApiError } from "@apex-pos/shared";
import { inventoryApi, storeAccessToken, storeRefreshToken } from "./inventory-api";
import { languageController } from "./i18n";
import { getTextDirection } from "@apex-pos/shared";
import "./registration.css";

interface Props {
  onRegistered: () => void;
  onCancel: () => void;
}

export default function BusinessRegistration({ onRegistered, onCancel }: Props) {
  const { t } = useTranslation();
  const language = languageController.getLanguage();
  const ar = language === "ar";
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [form, setForm] = useState({
    businessName: "",
    businessType: "",
    businessEmail: "",
    businessPhone: "",
    country: "",
    city: "",
    businessAddress: "",
    currency: "EGP",
    timeZone: "UTC",
    ownerName: "",
    ownerEmail: "",
    password: "",
    confirmPassword: "",
    ownerPhone: "",
  });

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function next() {
    setError(null);
    if (step === 1 && (!form.businessName || !form.country || !form.city)) {
      setError(ar ? "أكمل حقول النشاط المطلوبة." : "Complete the required business fields.");
      return;
    }
    if (step === 2 && (!form.ownerName || !form.ownerEmail || form.password.length < 12)) {
      setError(ar ? "أكمل حقول المالك واختر كلمة مرور من 12 حرفًا على الأقل." : "Complete the owner fields and use a password of at least 12 characters.");
      return;
    }
    if (step === 2 && form.password !== form.confirmPassword) {
      setError(ar ? "كلمتا المرور غير متطابقتين." : "Passwords do not match.");
      return;
    }
    setStep((current) => Math.min(3, current + 1));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const result = await inventoryApi.registerBusiness({
        ...form,
        businessEmail: form.ownerEmail,
        acceptTerms: true,
      });
      storeAccessToken(result.accessToken);
      if (result.refreshToken) storeRefreshToken(result.refreshToken);
      setSuccess(true);
      window.setTimeout(onRegistered, 800);
    } catch (submitError) {
      if (submitError instanceof InventoryApiError) {
        setError(submitError.code === "duplicate_business_email"
          ? ar ? "يوجد نشاط بهذا البريد الإلكتروني بالفعل." : "A business with this email already exists."
          : submitError.code === "duplicate_owner_email"
            ? ar ? "يوجد حساب بهذا البريد الإلكتروني بالفعل." : "An account with this email already exists."
            : ar ? "تعذر إكمال التسجيل. تحقق من الحقول وحاول مجددًا." : "Registration could not be completed. Please check the form.");
      } else {
        setError(ar ? "التسجيل غير متاح حاليًا. حاول مجددًا." : "Registration is unavailable. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <main className="registration-page" dir={getTextDirection(language)}>
        <section className="registration-card registration-success" role="status">
          <h1>{ar ? "تم إنشاء حساب النشاط" : "Business account created"}</h1>
          <p>{ar ? "تم إنشاء النشاط وحساب المالك بنجاح." : "Your organization and owner account are ready."}</p>
          <LoadingIndicator label={ar ? "جارٍ فتح APEX POS…" : "Opening APEX POS…"} />
        </section>
      </main>
    );
  }

  return (
    <main className="registration-page" dir={getTextDirection(language)}>
      <header className="registration-topbar">
        <a className="wordmark" href="/" aria-label={t("app.name")} dir="ltr">
          <span className="brand-symbol" aria-hidden="true">
            <span className="brand-bar brand-bar--one" />
            <span className="brand-bar brand-bar--two" />
            <span className="brand-bar brand-bar--three" />
            <span className="brand-spark" />
          </span>
          <span className="brand-name"><strong>APEX</strong><span className="brand-product">POS</span></span>
        </a>
        <LanguageSwitcher />
      </header>

      <section className="registration-card" aria-labelledby="registration-title">
        <p className="hero-kicker"><span className="kicker-spark" aria-hidden="true" />{ar ? `الخطوة ${step} من 3` : `Step ${step} of 3`}</p>
        <h1 id="registration-title">
          {step === 1
            ? ar ? "معلومات النشاط" : "Business information"
            : step === 2
              ? ar ? "حساب المالك" : "Owner account"
              : ar ? "تأكيد التسجيل" : "Confirm registration"}
        </h1>

        <form className="registration-form" onSubmit={submit}>
          {step === 1 && (
            <div className="registration-grid">
              <Input required label={ar ? "اسم النشاط" : "Business name"} value={form.businessName} onChange={(event) => update("businessName", event.target.value)} dir={ar ? "rtl" : "ltr"} />
              <Input label={ar ? "نوع النشاط" : "Business type"} value={form.businessType} onChange={(event) => update("businessType", event.target.value)} />
              <Input required label={ar ? "الدولة" : "Country"} value={form.country} onChange={(event) => update("country", event.target.value)} dir={ar ? "rtl" : "ltr"} />
              <Input required label={ar ? "المدينة" : "City"} value={form.city} onChange={(event) => update("city", event.target.value)} dir={ar ? "rtl" : "ltr"} />
              <Input label={ar ? "العنوان" : "Address"} value={form.businessAddress} onChange={(event) => update("businessAddress", event.target.value)} dir={ar ? "rtl" : "ltr"} />
              <Select label={ar ? "العملة" : "Currency"} value={form.currency} onChange={(event) => update("currency", event.target.value)} options={[{ value: "EGP", label: "EGP" }, { value: "USD", label: "USD" }, { value: "EUR", label: "EUR" }]} />
              <Input label={ar ? "المنطقة الزمنية" : "Time zone"} value={form.timeZone} onChange={(event) => update("timeZone", event.target.value)} dir="ltr" />
            </div>
          )}

          {step === 2 && (
            <div className="registration-grid">
              <Input required label={ar ? "اسم المالك" : "Owner full name"} value={form.ownerName} onChange={(event) => update("ownerName", event.target.value)} dir={ar ? "rtl" : "ltr"} />
              <Input required type="email" label={ar ? "البريد الإلكتروني" : "Owner email"} value={form.ownerEmail} onChange={(event) => update("ownerEmail", event.target.value)} dir="ltr" />
              <Input label={ar ? "رقم الهاتف" : "Owner phone"} value={form.ownerPhone} onChange={(event) => update("ownerPhone", event.target.value)} dir="ltr" />
              <Input required type="password" label={ar ? "كلمة المرور" : "Password"} autoComplete="new-password" value={form.password} onChange={(event) => update("password", event.target.value)} dir="ltr" />
              <Input required type="password" label={ar ? "تأكيد كلمة المرور" : "Confirm password"} autoComplete="new-password" value={form.confirmPassword} onChange={(event) => update("confirmPassword", event.target.value)} dir="ltr" />
            </div>
          )}

          {step === 3 && (
            <div className="registration-summary">
              <h2>{ar ? "النشاط" : "Business"}</h2>
              <p><strong>{form.businessName}</strong></p>
              <p>{form.ownerEmail} · {form.country}, {form.city}</p>
              <h2>{ar ? "المالك" : "Owner"}</h2>
              <p><strong>{form.ownerName}</strong></p>
              <p>{form.ownerEmail}</p>
              <label className="registration-consent">
                <input type="checkbox" required />
                <span>{ar ? "أوافق على الشروط وسياسة الخصوصية." : "I accept the Terms and Privacy Policy."}</span>
              </label>
            </div>
          )}

          {error && <p className="registration-error" role="alert" aria-live="polite">{error}</p>}
          <div className="registration-actions">
            {step > 1
              ? <Button type="button" variant="secondary" onClick={() => setStep((current) => current - 1)}>{ar ? "رجوع" : "Back"}</Button>
              : <Button type="button" variant="secondary" onClick={onCancel}>{ar ? "إلغاء" : "Cancel"}</Button>}
            {step < 3
              ? <Button type="button" onClick={next}>{ar ? "متابعة" : "Continue"}</Button>
              : <Button type="submit" loading={submitting}>{ar ? "إنشاء حساب النشاط" : "Create business account"}</Button>}
          </div>
        </form>
      </section>
    </main>
  );
}
