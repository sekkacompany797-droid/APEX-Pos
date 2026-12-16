import { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { useTranslation } from "react-i18next";
import { designTokens, type BadgeTone } from "@apex-pos/shared";
import { getFontFamily, useAppLanguage, useColors } from "../src/theme";
import { languageController } from "../src/i18n";

type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";

export interface ButtonProps extends Omit<PressableProps, "children"> {
  children: ReactNode;
  variant?: ButtonVariant;
  loading?: boolean;
  accessibilityLabel?: string;
}

export function Button({
  accessibilityLabel,
  children,
  disabled,
  loading = false,
  onPress,
  variant = "primary",
}: ButtonProps) {
  const colors = useColors();
  const language = useAppLanguage();

  return (
    <Pressable
      accessibilityRole="button"
      {...(accessibilityLabel ? { accessibilityLabel } : {})}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === "primary" && { backgroundColor: colors.brand },
        variant === "secondary" && { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
        variant === "quiet" && { backgroundColor: "transparent" },
        variant === "danger" && { backgroundColor: colors.danger },
        pressed && !disabled && styles.pressed,
        (disabled || loading) && styles.disabled,
      ]}
    >
      <View style={styles.buttonContent}>
        {loading && <ActivityIndicator size="small" color={variant === "primary" ? colors.onBrand : colors.brand} />}
        {typeof children === "string" || typeof children === "number" ? (
          <Text
            style={[
              styles.buttonText,
              { fontFamily: getFontFamily(language, "semibold") },
              {
                color: variant === "secondary" || variant === "quiet"
                  ? colors.text
                  : variant === "danger" ? colors.onDanger : colors.onBrand,
              },
            ]}
          >
            {children}
          </Text>
        ) : children}
      </View>
    </Pressable>
  );
}

export interface InputProps extends Omit<TextInputProps, "required" | "style"> {
  label: string;
  textDirection?: "ltr" | "rtl";
  hint?: string;
  error?: string;
  required?: boolean;
  style?: ViewStyle;
}

export function Input({ error, hint, label, required, style, textDirection, ...props }: InputProps) {
  const colors = useColors();
  const language = useAppLanguage();
  const description = error ?? hint;

  return (
    <View style={[styles.field, style]}>
      <Text style={[styles.label, { color: colors.text, fontFamily: getFontFamily(language, "medium") }]}>
        {label}
        {required && <Text style={{ color: colors.danger }}> *</Text>}
      </Text>
      <TextInput
        {...props}
        accessibilityLabel={label}
        {...(description ? { accessibilityHint: description } : {})}
        accessibilityState={{ disabled: props.editable === false }}
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.brand}
        style={[
          styles.input,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.danger : colors.border,
            color: colors.text,
            fontFamily: getFontFamily(language),
            textAlign: (textDirection ?? (language === "ar" ? "rtl" : "ltr")) === "rtl" ? "right" : "left",
          },
        ]}
      />
      {description && (
        <Text
          accessibilityRole={error ? "alert" : undefined}
          style={[
            styles.fieldDescription,
            { color: error ? colors.danger : colors.textMuted, fontFamily: getFontFamily(language) },
          ]}
        >
          {description}
        </Text>
      )}
    </View>
  );
}

export interface SelectOption {
  label: string;
  value: string;
  disabled?: boolean;
}

export interface SelectProps {
  label: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
}

export function Select({ error, label, onChange, options, placeholder, value }: SelectProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const language = languageController.getLanguage();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text, fontFamily: getFontFamily(language, "medium") }]}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="combobox"
        accessibilityLabel={label}
        accessibilityValue={{ text: selected?.label ?? placeholder ?? t("fields.chooseOption") }}
        onPress={() => setOpen(true)}
        style={[styles.input, styles.selectTrigger, { backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.border }]}
      >
        <Text style={{ color: selected ? colors.text : colors.textMuted, fontFamily: getFontFamily(language) }}>
          {selected?.label ?? placeholder ?? t("fields.chooseOption")}
        </Text>
        <Text accessible={false} style={{ color: colors.textMuted }}>⌄</Text>
      </Pressable>
      {error && (
        <Text accessibilityRole="alert" style={[styles.fieldDescription, { color: colors.danger, fontFamily: getFontFamily(language) }]}>
          {error}
        </Text>
      )}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.modalScrim}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("actions.close")}
            onPress={() => setOpen(false)}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.modalPanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {options.map((option) => (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: option.value === value, disabled: option.disabled }}
                disabled={option.disabled}
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                style={[styles.menuItem, { borderBottomColor: colors.border }]}
              >
                <Text style={{ color: colors.text, fontFamily: getFontFamily(language) }}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </View>
  );
}

export interface MobileDateInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}

export function DateInput({ label, value, onChange, required }: MobileDateInputProps) {
  const colors = useColors();
  const language = useAppLanguage();
  const [open, setOpen] = useState(false);
  const isArabic = language === "ar";
  const selected = value ? new Date(`${value}T12:00:00`) : new Date();
  const [month, setMonth] = useState(new Date(selected.getFullYear(), selected.getMonth(), 1));
  const locale = isArabic ? "ar-EG-u-nu-latn" : "en-US";
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(month);
  const start = new Date(month.getFullYear(), month.getMonth(), 1);
  const firstDay = isArabic ? (start.getDay() + 1) % 7 : start.getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: 42 }, (_, index) => {
    const day = index - firstDay + 1;
    return day >= 1 && day <= daysInMonth
      ? new Date(month.getFullYear(), month.getMonth(), day)
      : null;
  });
  const displayed = value
    ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(selected)
    : (isArabic ? "اختر التاريخ" : "Choose date");
  const shiftMonth = (delta: number) =>
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text, fontFamily: getFontFamily(language, "medium") }]}>
        {label}{required && <Text style={{ color: colors.danger }}> *</Text>}
      </Text>
      <Button variant="secondary" onPress={() => setOpen(true)}>{displayed}</Button>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.modalScrim}>
          <View style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.dialogHeader, { borderBottomColor: colors.border }]}>
              <Button variant="quiet" onPress={() => shiftMonth(-1)}>‹</Button>
              <Text style={{ color: colors.text, fontFamily: getFontFamily(language, "semibold") }}>{monthLabel}</Text>
              <Button variant="quiet" onPress={() => shiftMonth(1)}>›</Button>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "nowrap", paddingHorizontal: 12, paddingTop: 8 }}>
              {(isArabic ? ["س", "ح", "ن", "ث", "ر", "خ", "ج"] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]).map((weekday) => (
                <Text key={weekday} style={{ width: "14.28%", textAlign: "center", color: colors.textMuted, fontFamily: getFontFamily(language) }}>
                  {weekday}
                </Text>
              ))}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", padding: 12 }}>
              {days.map((day, index) => {
                if (!day) return <View key={`empty-${index}`} style={{ width: "14.28%", height: 40 }} />;
                const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
                const dayLabel = new Intl.NumberFormat(locale, { useGrouping: false }).format(day.getDate());
                return (
                  <Pressable
                    key={iso}
                    accessibilityRole="button"
                    onPress={() => {
                      onChange(iso);
                      setOpen(false);
                    }}
                    style={{ width: "14.28%", height: 40, alignItems: "center", justifyContent: "center", backgroundColor: iso === value ? colors.brand : "transparent", borderRadius: 8 }}
                  >
                    <Text style={{ color: iso === value ? colors.onBrand : colors.text, fontFamily: getFontFamily(language) }}>{dayLabel}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export interface DialogProps {
  visible: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}

export function Dialog({ children, onClose, title, visible }: DialogProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const language = languageController.getLanguage();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalScrim}>
        <View
          accessibilityViewIsModal
          accessibilityLabel={title}
          style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View style={[styles.dialogHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.dialogTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>
              {title}
            </Text>
            <Button variant="quiet" onPress={onClose} accessibilityLabel={t("actions.close")}>
              <Text style={{ color: colors.text }}>×</Text>
            </Button>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

export interface DropdownItem {
  key: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

export interface DropdownProps {
  label: string;
  items: readonly DropdownItem[];
}

export function Dropdown({ items, label }: DropdownProps) {
  const colors = useColors();
  const language = useAppLanguage();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="secondary" onPress={() => setOpen(true)} accessibilityLabel={label}>
        {label}
      </Button>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.modalScrim}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => setOpen(false)}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.dropdownMenu, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {items.map((item) => (
              <Pressable
                key={item.key}
                accessibilityRole="menuitem"
                accessibilityState={{ disabled: item.disabled }}
                disabled={item.disabled}
                onPress={() => {
                  setOpen(false);
                  item.onPress();
                }}
                style={[styles.menuItem, { borderBottomColor: colors.border }]}
              >
                <Text style={{ color: colors.text, fontFamily: getFontFamily(language) }}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const colors = useColors();
  const shadow = designTokens.shadow.sm;
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          shadowColor: shadow.color,
          shadowOffset: shadow.offset,
          shadowOpacity: shadow.opacity,
          shadowRadius: shadow.radius,
          elevation: shadow.elevation,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
}

export function Badge({ children, tone = "neutral" }: BadgeProps) {
  const colors = useColors();
  const language = useAppLanguage();
  const toneColor = {
    neutral: colors.textMuted,
    positive: colors.positive,
    warning: colors.warning,
    danger: colors.danger,
    brand: colors.brand,
  }[tone];

  return (
    <View style={[styles.badge, { backgroundColor: colors.surfaceMuted }]}>
      <Text style={[styles.badgeText, { color: toneColor, fontFamily: getFontFamily(language, "semibold") }]}>
        {children}
      </Text>
    </View>
  );
}

export interface TableColumn<T> {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  width?: number;
}

export function Table<T>({
  columns,
  getRowKey,
  rows,
}: {
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T, index: number) => string;
}) {
  const { t } = useTranslation();
  const colors = useColors();
  const language = languageController.getLanguage();

  if (rows.length === 0) {
    return <EmptyState title={t("states.emptyTitle")} description={t("states.emptyDescription")} />;
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View style={[styles.table, { borderColor: colors.border }]}>
        <View style={[styles.tableRow, { backgroundColor: colors.surfaceMuted }]}>
          {columns.map((column) => (
            <Text
              key={column.key}
              style={[styles.tableCell, styles.tableHeader, { color: colors.textMuted, width: column.width ?? 140, fontFamily: getFontFamily(language, "semibold") }]}
            >
              {column.label}
            </Text>
          ))}
        </View>
        {rows.map((row, index) => (
          <View key={getRowKey(row, index)} style={[styles.tableRow, { borderTopColor: colors.border }]}>
            {columns.map((column) => (
              <View key={column.key} style={[styles.tableCell, { width: column.width ?? 140 }]}>
                {column.render(row)}
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

export function Tooltip({ label, content }: { label: string; content: string }) {
  const colors = useColors();
  const language = useAppLanguage();
  const [visible, setVisible] = useState(false);

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={content}
        onPress={() => setVisible((previous) => !previous)}
        onLongPress={() => setVisible(true)}
        style={[styles.tooltipTrigger, { backgroundColor: colors.surfaceMuted }]}
      >
        <Text style={{ color: colors.text, fontFamily: getFontFamily(language, "semibold") }}>?</Text>
      </Pressable>
      {visible && (
        <Text style={[styles.tooltipContent, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border, fontFamily: getFontFamily(language) }]}>
          {content}
        </Text>
      )}
    </View>
  );
}

export function Toast({
  message,
  onDismiss,
  tone = "info",
}: {
  message: string;
  tone?: "success" | "error" | "info";
  onDismiss?: () => void;
}) {
  const { t } = useTranslation();
  const colors = useColors();
  const language = useAppLanguage();
  const toneColor = tone === "success" ? colors.positive : tone === "error" ? colors.danger : colors.focus;

  useEffect(() => {
    if (!onDismiss) return;
    const timer = setTimeout(onDismiss, tone === "error" ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [message, tone, onDismiss]);

  return (
    <View
      accessibilityRole={tone === "error" ? "alert" : "summary"}
      accessibilityLiveRegion={tone === "error" ? "assertive" : "polite"}
      style={[styles.toast, { backgroundColor: colors.surface, borderStartColor: toneColor, borderColor: colors.border }]}
    >
      <Text style={[styles.toastMessage, { color: colors.text, fontFamily: getFontFamily(language) }]}>
        {message}
      </Text>
      {onDismiss && (
        <Button
          variant="quiet"
          accessibilityLabel={t("actions.dismiss")}
          onPress={onDismiss}
        >
          ×
        </Button>
      )}
    </View>
  );
}

export function LoadingIndicator({ label }: { label?: string }) {
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <ActivityIndicator
      accessibilityLabel={label ?? t("states.loading")}
      accessibilityLiveRegion="polite"
      color={colors.brand}
      size="large"
    />
  );
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  const colors = useColors();
  const language = useAppLanguage();

  return (
    <View style={styles.emptyState}>
      <View style={[styles.emptyMark, { backgroundColor: colors.brandSubtle }]}>
        <Text style={{ color: colors.brand, fontSize: 20 }}>—</Text>
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>
        {title}
      </Text>
      <Text style={[styles.emptyDescription, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>
        {description}
      </Text>
      {action}
    </View>
  );
}

export interface NavigationItem {
  key: string;
  label: string;
  accessibilityLabel?: string;
}

export function Navigation({
  items,
  selectedKey,
  onSelect,
}: {
  items: readonly NavigationItem[];
  selectedKey: string;
  onSelect: (key: string) => void;
}) {
  const colors = useColors();
  const language = useAppLanguage();

  return (
    <View style={[styles.navigation, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {items.map((item) => {
        const selected = item.key === selectedKey;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={item.accessibilityLabel ?? item.label}
            accessibilityState={{ selected }}
            onPress={() => onSelect(item.key)}
            style={[styles.navigationItem, selected && { backgroundColor: colors.brandSubtle }]}
          >
            <Text style={[styles.navigationLabel, { color: selected ? colors.brandStrong : colors.textMuted, fontFamily: getFontFamily(language, "medium") }]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: designTokens.touchTarget + 4,
    justifyContent: "center",
    paddingHorizontal: designTokens.spacing[4] + 2,
    borderRadius: designTokens.radius.md,
  },
  buttonContent: {
    minHeight: designTokens.touchTarget + 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: designTokens.spacing[2],
  },
  buttonText: {
    fontSize: 15,
  },
  pressed: {
    opacity: 0.84,
  },
  disabled: {
    opacity: 0.55,
  },
  field: {
    gap: designTokens.spacing[2],
  },
  label: {
    fontSize: 14,
  },
  input: {
    minHeight: designTokens.touchTarget + 4,
    paddingHorizontal: designTokens.spacing[3],
    borderWidth: 1,
    borderRadius: designTokens.radius.md,
    fontSize: 16,
  },
  selectTrigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  fieldDescription: {
    fontSize: 13,
    lineHeight: 19,
  },
  modalScrim: {
    flex: 1,
    justifyContent: "center",
    padding: designTokens.spacing[6],
    backgroundColor: "rgba(12, 24, 22, 0.48)",
  },
  modalPanel: {
    maxHeight: "80%",
    overflow: "hidden",
    borderWidth: 1,
    borderRadius: designTokens.radius.lg,
  },
  dialog: {
    width: "100%",
    maxHeight: "85%",
    overflow: "hidden",
    borderWidth: 1,
    borderRadius: designTokens.radius.lg,
  },
  dialogHeader: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: designTokens.spacing[4],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dialogTitle: {
    flex: 1,
    fontSize: 18,
  },
  dropdownMenu: {
    width: "100%",
    overflow: "hidden",
    borderWidth: 1,
    borderRadius: designTokens.radius.md,
  },
  menuItem: {
    minHeight: 52,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  card: {
    padding: designTokens.spacing[5],
    borderWidth: 1,
    borderRadius: designTokens.radius.lg,
  },
  badge: {
    minHeight: 24,
    alignSelf: "flex-start",
    justifyContent: "center",
    paddingHorizontal: 9,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "600",
  },
  table: {
    overflow: "hidden",
    borderWidth: 1,
    borderRadius: designTokens.radius.md,
  },
  tableRow: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tableCell: {
    minHeight: 46,
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  tableHeader: {
    fontSize: 12,
  },
  tooltipTrigger: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  tooltipContent: {
    maxWidth: 240,
    marginTop: 6,
    padding: 10,
    borderWidth: 1,
    borderRadius: 8,
  },
  toast: {
    minHeight: designTokens.spacing[12] + 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: designTokens.spacing[3],
    paddingHorizontal: 14,
    borderWidth: 1,
    borderStartWidth: 4,
    borderRadius: designTokens.radius.md,
  },
  toastMessage: {
    flex: 1,
  },
  emptyState: {
    minHeight: 220,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 32,
  },
  emptyMark: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  emptyTitle: {
    fontSize: 18,
    textAlign: "center",
  },
  emptyDescription: {
    maxWidth: 340,
    fontSize: 15,
    lineHeight: 23,
    textAlign: "center",
  },
  navigation: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    gap: 4,
    padding: 6,
    borderTopWidth: 1,
  },
  navigationItem: {
    minHeight: 48,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  navigationLabel: {
    fontSize: 13,
  },
});
