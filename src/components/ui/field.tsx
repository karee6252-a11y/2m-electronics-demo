"use client";

import clsx from "clsx";
import { forwardRef, useId } from "react";

interface FieldWrapperProps {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: (id: string) => React.ReactNode;
}

export function Field({ label, hint, error, required, className, children }: FieldWrapperProps) {
  const id = useId();
  return (
    <div className={clsx("flex flex-col gap-1.5", className)}>
      {label ? (
        <label htmlFor={id} className="text-sm font-semibold text-ink-700">
          {label}
          {required ? <span className="text-rose-600"> *</span> : null}
        </label>
      ) : null}
      {children(id)}
      {error ? (
        <p className="text-xs font-medium text-rose-600">{error}</p>
      ) : hint ? (
        <p className="text-xs text-ink-500">{hint}</p>
      ) : null}
    </div>
  );
}

export interface TextInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  wrapperClassName?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { label, hint, error, wrapperClassName, className, leading, trailing, required, ...props },
  ref,
) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
      {(id) => (
        <div className="relative flex items-center">
          {leading ? (
            <span className="pointer-events-none absolute start-3 text-ink-400">{leading}</span>
          ) : null}
          <input
            id={id}
            ref={ref}
            required={required}
            className={clsx(
              "field-base",
              leading ? "ps-10" : undefined,
              trailing ? "pe-11" : undefined,
              error ? "border-rose-400 focus:border-rose-500" : undefined,
              className,
            )}
            {...props}
          />
          {trailing ? <span className="absolute end-2 flex items-center">{trailing}</span> : null}
        </div>
      )}
    </Field>
  );
});

export interface TextAreaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  wrapperClassName?: string;
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { label, hint, error, wrapperClassName, className, required, rows = 3, ...props },
  ref,
) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
      {(id) => (
        <textarea
          id={id}
          ref={ref}
          rows={rows}
          required={required}
          className={clsx("field-base resize-y leading-relaxed", error ? "border-rose-400" : undefined, className)}
          {...props}
        />
      )}
    </Field>
  );
});

export interface SelectInputProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  wrapperClassName?: string;
  options: { value: string; label: string }[];
  placeholder?: string;
}

export const SelectInput = forwardRef<HTMLSelectElement, SelectInputProps>(function SelectInput(
  { label, hint, error, wrapperClassName, className, options, placeholder, required, ...props },
  ref,
) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
      {(id) => (
        <select
          id={id}
          ref={ref}
          required={required}
          className={clsx("field-base appearance-none bg-white pe-8", error ? "border-rose-400" : undefined, className)}
          {...props}
        >
          {placeholder ? <option value="">{placeholder}</option> : null}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
});

export function CheckboxInput({
  label,
  description,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; description?: string }) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={clsx(
        "flex cursor-pointer items-start gap-3 rounded-xl border border-ink-200 bg-white p-3 transition hover:border-brand-300",
        className,
      )}
    >
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 accent-brand-700"
        {...props}
      />
      <span className="flex flex-col">
        <span className="text-sm font-semibold text-ink-800">{label}</span>
        {description ? <span className="text-xs text-ink-500">{description}</span> : null}
      </span>
    </label>
  );
}
