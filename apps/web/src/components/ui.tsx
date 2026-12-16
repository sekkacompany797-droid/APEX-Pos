import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { useTranslation } from "react-i18next";

type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { children, className = "", disabled, loading = false, size = "md", variant = "primary", ...props },
    ref,
  ) {
    const { t } = useTranslation();

    return (
      <button
        {...props}
        ref={ref}
        type={props.type ?? "button"}
        className={`ui-button ui-button--${variant} ui-button--${size} ${className}`.trim()}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
      >
        {loading && <LoadingIndicator size="sm" label={t("states.loading")} />}
        {children}
      </button>
    );
  },
);

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  function Input({ error, hint, id, label, ...props }, ref) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const descriptionId = `${inputId}-description`;
    const description = error ?? hint;

    return (
      <div className="ui-field">
        <label className="ui-label" htmlFor={inputId}>
          {label}
          {props.required && <span className="ui-required" aria-hidden="true"> *</span>}
        </label>
        <input
          {...props}
          ref={ref}
          id={inputId}
          className={`ui-input ${error ? "ui-input--error" : ""}`.trim()}
          aria-invalid={Boolean(error)}
          aria-describedby={description ? descriptionId : undefined}
        />
        {description && (
          <span
            id={descriptionId}
            className={error ? "ui-field-error" : "ui-field-hint"}
            role={error ? "alert" : undefined}
          >
            {description}
          </span>
        )}
      </div>
    );
  },
);

export interface DateInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  language?: "ar" | "en";
  error?: string;
}

export function DateInput({ label, value, onChange, required, language = "en", error }: DateInputProps) {
  const [open, setOpen] = useState(false);
  const isArabic = language === "ar";
  const selected = value ? new Date(`${value}T12:00:00`) : new Date();
  const [month, setMonth] = useState(new Date(selected.getFullYear(), selected.getMonth(), 1));
  const locale = isArabic ? "ar-EG-u-nu-latn" : "en-US";
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(month);
  const start = new Date(month.getFullYear(), month.getMonth(), 1);
  const firstDay = isArabic ? (start.getDay() + 1) % 7 : start.getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const weekdayLabels = isArabic
    ? ["س", "ح", "ن", "ث", "ر", "خ", "ج"]
    : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const days = Array.from({ length: 42 }, (_, index) => {
    const day = index - firstDay + 1;
    return day >= 1 && day <= daysInMonth
      ? new Date(month.getFullYear(), month.getMonth(), day)
      : null;
  });
  const displayed = value
    ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(selected)
    : "";

  function shiftMonth(delta: number) {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }

  return (
    <div className="ui-field ui-calendar-field" dir={isArabic ? "rtl" : "ltr"}>
      <label className="ui-label">{label}{required && <span className="ui-required" aria-hidden="true"> *</span>}</label>
      <button
        type="button"
        className={`ui-input ui-calendar-trigger ${error ? "ui-input--error" : ""}`.trim()}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {displayed || (isArabic ? "اختر التاريخ" : "Choose date")}
      </button>
      {open && (
        <div className="ui-calendar" role="dialog" aria-label={label} dir={isArabic ? "rtl" : "ltr"}>
          <div className="ui-calendar-header">
            <button type="button" onClick={() => shiftMonth(-1)} aria-label={isArabic ? "الشهر السابق" : "Previous month"}>‹</button>
            <strong>{monthLabel}</strong>
            <button type="button" onClick={() => shiftMonth(1)} aria-label={isArabic ? "الشهر التالي" : "Next month"}>›</button>
          </div>
          <div className="ui-calendar-weekdays" aria-hidden="true">
            {weekdayLabels.map((weekday, index) => <span key={`${weekday}-${index}`}>{weekday}</span>)}
          </div>
          <div className="ui-calendar-grid">
            {days.map((day, index) => {
              if (!day) return <span key={`empty-${index}`} />;
              const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
              const labelText = new Intl.NumberFormat(locale, { useGrouping: false }).format(day.getDate());
              return (
                <button
                  key={iso}
                  type="button"
                  className={iso === value ? "ui-calendar-day ui-calendar-day--selected" : "ui-calendar-day"}
                  onClick={() => {
                    onChange(iso);
                    setOpen(false);
                  }}
                >
                  {labelText}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {error && <span className="ui-field-error" role="alert">{error}</span>}
    </div>
  );
}

export interface SelectOption {
  label: string;
  value: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: readonly SelectOption[];
  hint?: string | undefined;
  error?: string | undefined;
  placeholder?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select(
    { error, hint, id, label, options, placeholder, ...props },
    ref,
  ) {
    const { t } = useTranslation();
    const generatedId = useId();
    const selectId = id ?? generatedId;
    const descriptionId = `${selectId}-description`;
    const description = error ?? hint;

    return (
      <div className="ui-field">
        <label className="ui-label" htmlFor={selectId}>{label}</label>
        <select
          {...props}
          ref={ref}
          id={selectId}
          className={`ui-input ui-select ${error ? "ui-input--error" : ""}`.trim()}
          aria-invalid={Boolean(error)}
          aria-describedby={description ? descriptionId : undefined}
        >
          <option value="">{placeholder ?? t("fields.chooseOption")}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        {description && (
          <span
            id={descriptionId}
            className={error ? "ui-field-error" : "ui-field-hint"}
            role={error ? "alert" : undefined}
          >
            {description}
          </span>
        )}
      </div>
    );
  },
);

export interface DialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}

export function Dialog({ children, className = "", onClose, open, title }: DialogProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();

    return () => {
      if (dialog.open) dialog.close();
    };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className={`ui-dialog ${className}`.trim()}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="ui-dialog-header">
        <h2 id={titleId}>{title}</h2>
        <Button
          variant="quiet"
          size="sm"
          aria-label={t("actions.close")}
          onClick={onClose}
        >
          <span aria-hidden="true">×</span>
        </Button>
      </header>
      <div className="ui-dialog-content">{children}</div>
    </dialog>
  );
}

export interface DropdownProps {
  label: string;
  children: ReactNode;
}

export function Dropdown({ children, label }: DropdownProps) {
  return (
    <details className="ui-dropdown">
      <summary className="ui-dropdown-trigger">{label}</summary>
      <div className="ui-dropdown-menu" role="menu">{children}</div>
    </details>
  );
}

export function Card({ children, className = "", ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section {...props} className={`ui-card ${className}`.trim()}>
      {children}
    </section>
  );
}

export type BadgeTone = "neutral" | "positive" | "warning" | "danger" | "brand";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ children, className = "", tone = "neutral", ...props }: BadgeProps) {
  return (
    <span {...props} className={`ui-badge ui-badge--${tone} ${className}`.trim()}>
      {children}
    </span>
  );
}

export interface TableColumn<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
}

export interface TableProps<T> {
  caption: string;
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T, index: number) => string;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function Table<T>({
  caption,
  columns,
  emptyDescription,
  emptyTitle,
  getRowKey,
  rows,
}: TableProps<T>) {
  const { t } = useTranslation();

  if (rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle ?? t("states.emptyTitle")}
        description={emptyDescription ?? t("states.emptyDescription")}
      />
    );
  }

  return (
    <div className="ui-table-scroll" role="region" aria-label={caption} tabIndex={0}>
      <table className="ui-table">
        <caption className="ui-visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => <th key={column.key} scope="col">{column.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={getRowKey(row, index)}>
              {columns.map((column) => <td key={column.key}>{column.cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface TooltipProps {
  content: string;
  children: ReactNode;
}

export function Tooltip({ children, content }: TooltipProps) {
  const tooltipId = useId();

  return (
    <span className="ui-tooltip">
      <span className="ui-tooltip-trigger" tabIndex={0} aria-describedby={tooltipId}>
        {children}
      </span>
      <span id={tooltipId} className="ui-tooltip-content" role="tooltip">
        {content}
      </span>
    </span>
  );
}

export type ToastTone = "success" | "error" | "info";

export interface ToastProps {
  message: string;
  tone?: ToastTone;
  onDismiss?: () => void;
}

export function Toast({ message, onDismiss, tone = "info" }: ToastProps) {
  const { t } = useTranslation();
  useEffect(() => {
    if (!onDismiss) return;
    const timer = window.setTimeout(onDismiss, tone === "error" ? 6000 : 3500);
    return () => window.clearTimeout(timer);
  }, [message, tone, onDismiss]);

  return (
    <div
      className={`ui-toast ui-toast--${tone}`}
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
    >
      <span>{message}</span>
      {onDismiss && (
        <Button variant="quiet" size="sm" onClick={onDismiss} aria-label={t("actions.dismiss")}>
          <span aria-hidden="true">×</span>
        </Button>
      )}
    </div>
  );
}

export interface LoadingIndicatorProps {
  label?: string;
  size?: "sm" | "md" | "lg";
}

export function LoadingIndicator({ label, size = "md" }: LoadingIndicatorProps) {
  const { t } = useTranslation();

  return (
    <span className={`ui-loading ui-loading--${size}`} role="status" aria-label={label ?? t("states.loading")}>
      <span className="ui-spinner" aria-hidden="true" />
    </span>
  );
}

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ action, description, title }: EmptyStateProps) {
  const titleId = useId();

  return (
    <section className="ui-empty-state" aria-labelledby={titleId}>
      <span className="ui-empty-mark" aria-hidden="true">—</span>
      <h2 id={titleId}>{title}</h2>
      <p>{description}</p>
      {action}
    </section>
  );
}

export interface NavigationItem {
  href: string;
  label: string;
  active?: boolean;
}

export interface NavigationProps {
  label: string;
  items: readonly NavigationItem[];
}

export function Navigation({ items, label }: NavigationProps) {
  return (
    <nav className="ui-navigation" aria-label={label}>
      {items.map((item) => (
        <a
          key={item.href}
          className={`ui-navigation-item ${item.active ? "is-active" : ""}`.trim()}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}
