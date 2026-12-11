/**
 * Shared test double for `@decky/ui`, wired in through the `resolve.alias` in vitest.config.ts.
 *
 * The real package resolves its components from Steam's webpack modules at runtime, so it renders
 * nothing outside the Steam client. These stubs render plain, accessible DOM that tests can query
 * by label, role or text, and they mirror the props the source actually passes (e.g. ConfirmModal's
 * `strOKButtonText`), so a test sees the same button labels a user would.
 *
 * Tests that need scenario-specific behaviour (BrowserView handles, navigation trees, webpack
 * module lookups) can still declare their own `vi.mock('@decky/ui', ...)`, which replaces this
 * module for that file only.
 */
import { vi } from 'vitest';
import type { ChangeEvent, CSSProperties, ReactNode } from 'react';

const textLabel = (label: ReactNode): string | undefined =>
  typeof label === 'string' ? label : undefined;

export const quickAccessMenuClasses = { Title: 'title' };

export const showModal = vi.fn();

export const findModuleChild = vi.fn(() => undefined);

export const Router = {};
export const getGamepadNavigationTrees = vi.fn(() => []);

export const PanelSection = ({ title, children }: { title?: string; children?: ReactNode }) => (
  <section aria-label={title}>{children}</section>
);

export const PanelSectionRow = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

export const ButtonItem = ({
  label,
  children,
  disabled,
  onClick,
}: {
  label?: ReactNode;
  children?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
}) => (
  <button type="button" disabled={disabled} onClick={onClick}>
    {label ?? children}
  </button>
);

export const ToggleField = ({
  label,
  checked,
  disabled,
  description,
  onChange,
}: {
  label: ReactNode;
  checked: boolean;
  disabled?: boolean;
  description?: ReactNode;
  onChange: (checked: boolean) => void;
}) => (
  <label>
    {label}
    <input
      aria-label={textLabel(label)}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.currentTarget.checked)}
    />
    {description && <span data-testid="toggle-description">{description}</span>}
  </label>
);

interface DropdownOption {
  data: number;
  label: ReactNode;
}

export const DropdownItem = ({
  label,
  selectedOption,
  rgOptions,
  onMenuOpened,
  onChange,
}: {
  label: ReactNode;
  selectedOption: number;
  rgOptions: DropdownOption[];
  onMenuOpened?: () => void;
  onChange: (option: DropdownOption) => void;
}) => (
  <div>
    <button type="button" onClick={onMenuOpened}>
      Open {label}
    </button>
    <select
      aria-label={textLabel(label)}
      value={selectedOption}
      onChange={(e) => {
        const option = rgOptions.find((o) => o.data === Number(e.target.value));
        if (option) onChange(option);
      }}
    >
      {rgOptions.map((option) => (
        <option key={option.data} value={option.data}>
          {option.label}
        </option>
      ))}
    </select>
  </div>
);

export const SliderField = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: ReactNode;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}) => (
  <label>
    {label}
    <input
      aria-label={textLabel(label)}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.currentTarget.value))}
    />
  </label>
);

export const TextField = ({
  label,
  value,
  onChange,
}: {
  label?: ReactNode;
  value?: string;
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void;
}) => <input aria-label={textLabel(label)} value={value} onChange={onChange} />;

export const ConfirmModal = ({
  strTitle,
  strDescription,
  strOKButtonText,
  strCancelButtonText,
  bOKDisabled,
  onOK,
  onCancel,
  children,
}: {
  strTitle?: ReactNode;
  strDescription?: ReactNode;
  strOKButtonText?: ReactNode;
  strCancelButtonText?: ReactNode;
  bOKDisabled?: boolean;
  onOK?: () => void;
  onCancel?: () => void;
  children?: ReactNode;
}) => (
  <div role="dialog">
    {strTitle && <h1>{strTitle}</h1>}
    {strDescription && <p>{strDescription}</p>}
    {children}
    <button type="button" disabled={bOKDisabled} onClick={onOK}>
      {/* Steam's ConfirmModal falls back to #Button_Confirm, which is "Confirm" in English. */}
      {strOKButtonText ?? 'Confirm'}
    </button>
    <button type="button" onClick={onCancel}>
      {strCancelButtonText ?? 'Cancel'}
    </button>
  </div>
);

export const ModalRoot = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

export const Focusable = ({
  children,
  style,
  'data-testid': testId,
}: {
  children?: ReactNode;
  style?: CSSProperties;
  'data-testid'?: string;
}) => (
  <div data-testid={testId} style={style}>
    {children}
  </div>
);

export const DialogButton = ({
  children,
  disabled,
  style,
  onClick,
  'aria-label': ariaLabel,
}: {
  children?: ReactNode;
  disabled?: boolean;
  style?: CSSProperties;
  onClick?: () => void;
  'aria-label'?: string;
}) => (
  <button type="button" aria-label={ariaLabel} disabled={disabled} style={style} onClick={onClick}>
    {children}
  </button>
);
