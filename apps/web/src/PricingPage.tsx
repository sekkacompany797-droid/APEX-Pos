import { useTranslation } from "react-i18next";
import { getTextDirection } from "@apex-pos/shared";
import { Button } from "./components";
import { LanguageSwitcher } from "./components/LanguageSwitcher";
import { languageController } from "./i18n";
import "./pricing.css";

const plans = [
  { name: "Starter", price: "Free", description: "Inventory and basic sales for a small shop." },
  { name: "Business", price: "Monthly", description: "Purchases, reports, customers, suppliers, and team workflows." },
  { name: "Enterprise", price: "Custom", description: "Advanced operational support for a larger organization." },
] as const;

export default function PricingPage() {
  const { t } = useTranslation();
  const language = languageController.getLanguage();

  return (
    <main className="pricing-page" dir={getTextDirection(language)}>
      <header className="pricing-topbar">
        <a className="wordmark" href="/" aria-label={t("app.name")} dir="ltr">
          <span className="brand-symbol" aria-hidden="true">
            <span className="brand-bar brand-bar--one" />
            <span className="brand-bar brand-bar--two" />
            <span className="brand-bar brand-bar--three" />
            <span className="brand-spark" />
          </span>
          <span className="brand-name"><strong>APEX</strong><span className="brand-product">POS</span></span>
        </a>
        <div className="pricing-actions">
          <a className="pricing-sign-in" href="/">Sign in</a>
          <LanguageSwitcher />
        </div>
      </header>

      <section className="pricing-heading" aria-labelledby="pricing-title">
        <p className="hero-kicker"><span className="kicker-spark" aria-hidden="true" />Pricing Plans</p>
        <h1 id="pricing-title">Choose the plan that fits your business</h1>
        <p>Clear plans for managing products, inventory, sales, purchases, and reports.</p>
      </section>

      <section className="pricing-grid" aria-label="Available plans">
        {plans.map((plan, index) => (
          <article className={`pricing-card ${index === 1 ? "pricing-card--featured" : ""}`} key={plan.name}>
            {index === 1 && <p className="pricing-popular">Recommended</p>}
            <h2>{plan.name}</h2>
            <p className="pricing-price">{plan.price}</p>
            <p className="pricing-description">{plan.description}</p>
            <Button
              type="button"
              variant={index === 1 ? "primary" : "secondary"}
              onClick={() => { window.location.href = "/"; }}
            >
              Use APEX POS
            </Button>
          </article>
        ))}
      </section>
    </main>
  );
}
