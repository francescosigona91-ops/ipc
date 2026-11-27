import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { parseOrderQuantityInput, parseQuantityInput } from '../utils/orderLogic';

interface QuantityControlProps {
  value: number;
  unit: string;
  allowOk?: boolean;
  isOk?: boolean;
  onChange: (nextQty: number, nextQuantityText?: 'ok') => void;
  commitOnlyOnBlurOrButton?: boolean;
  inputRef?: (el: HTMLInputElement | null) => void;
  onPressEnter?: () => void;
  isLast?: boolean;
  decreaseAriaLabel: string;
  increaseAriaLabel: string;
  inputAriaLabel: string;
}

export const QuantityControl: React.FC<QuantityControlProps> = ({
  value,
  unit,
  allowOk = false,
  isOk = false,
  onChange,
  commitOnlyOnBlurOrButton = false,
  inputRef,
  onPressEnter,
  isLast = false,
  decreaseAriaLabel,
  increaseAriaLabel,
  inputAriaLabel,
}) => {
  const displayValue = allowOk && isOk ? 'OK' : String(value);
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState(displayValue);

  useEffect(() => {
    if (!isFocused) {
      setDraft(displayValue);
    }
  }, [displayValue, isFocused]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value;
    if (allowOk) {
      const compactAlpha = rawVal.trim();
      if (/^ok$/i.test(compactAlpha)) {
        setDraft('OK');
        if (!commitOnlyOnBlurOrButton) {
          onChange(1, 'ok');
        }
        return;
      }
      if (/^o$/i.test(compactAlpha)) {
        setDraft(compactAlpha.toUpperCase());
        return;
      }
    }

    const filtered = rawVal
      .replace(/[^0-9.,/\s]/g, '')
      .replace(/\s+/g, ' ');
    setDraft(filtered);
    if (commitOnlyOnBlurOrButton) return;
    const trimmed = filtered.trim();
    if (!trimmed.endsWith('/')) {
      onChange(parseQuantityInput(trimmed));
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    setDraft(displayValue);
    const target = e.currentTarget;
    window.requestAnimationFrame(() => {
      target.select();
    });
  };

  const commitDraft = (rawDraft: string) => {
    const parsed = allowOk
      ? parseOrderQuantityInput(rawDraft)
      : { quantity: parseQuantityInput(rawDraft), quantityText: undefined };
    setIsFocused(false);
    setDraft(parsed.quantityText === 'ok' ? 'OK' : String(parsed.quantity));
    const currentIsOk = allowOk && isOk;
    if (parsed.quantity !== value || (parsed.quantityText === 'ok') !== currentIsOk) {
      onChange(parsed.quantity, parsed.quantityText);
    }
  };

  const handleBlur = () => {
    commitDraft(draft);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitDraft(draft);
      if (onPressEnter) {
        onPressEnter();
      } else {
        e.currentTarget.blur();
      }
    }
  };

  const okActive = allowOk && isOk;
  const isSelected = value > 0 || okActive;
  const hideUnitSuffix =
    okActive || (allowOk && isFocused && /^ok?$/i.test(draft.trim()));

  return (
    <div className="inline-flex items-center gap-1 shrink-0">
      <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0">
        <button
          type="button"
          disabled={!okActive && value <= 0}
          onClick={() => {
            if (okActive) {
              onChange(0);
            } else {
              onChange(Math.max(0, Math.round((value - 1) * 100) / 100));
            }
          }}
          aria-label={decreaseAriaLabel}
          className="min-h-[36px] min-w-[30px] sm:min-w-[34px] flex items-center justify-center rounded-l-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <div className="flex items-center border-x border-slate-100 dark:border-slate-800 px-0.5">
          <input
            ref={inputRef}
            type="text"
            inputMode="text"
            enterKeyHint={isLast ? 'done' : 'next'}
            aria-label={inputAriaLabel}
            value={isFocused ? draft : displayValue}
            onChange={handleInputChange}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            className={`w-[34px] sm:w-[42px] min-h-[34px] bg-transparent text-center font-mono text-xs sm:text-sm font-bold tabular-nums focus:outline-none focus:bg-teal-50/70 dark:focus:bg-teal-950/60 rounded ${
              isSelected
                ? 'text-teal-900 dark:text-teal-300'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          />
          {!hideUnitSuffix && (
            <span className="font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400 pr-1 select-none whitespace-nowrap">
              {unit}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (okActive) {
              onChange(1);
            } else {
              onChange(Math.round((value + 1) * 100) / 100);
            }
          }}
          aria-label={increaseAriaLabel}
          className="min-h-[36px] min-w-[30px] sm:min-w-[34px] flex items-center justify-center rounded-r-lg text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/60 active:bg-teal-100 dark:active:bg-teal-900/50 transition-colors"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {allowOk && (
        <button
          type="button"
          data-testid="qty-ok-toggle"
          onClick={() => (okActive ? onChange(0) : onChange(1, 'ok'))}
          aria-pressed={okActive}
          aria-label={`Imposta OK per ${inputAriaLabel.replace(/^Quantità\s*/i, '')}`}
          className={`min-h-[36px] px-2 rounded-lg border text-[11px] font-bold tracking-wide transition-colors shrink-0 ${
            okActive
              ? 'border-teal-700 bg-teal-700 text-white'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-300'
          }`}
        >
          OK
        </button>
      )}
    </div>
  );
};
