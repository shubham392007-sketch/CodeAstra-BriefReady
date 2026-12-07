import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

interface AuthFieldProps {
  id: string;
  label: string;
  type: "text" | "email" | "password";
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  placeholder: string;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  icon: React.ReactNode;
  hint?: React.ReactNode;
  disabled?: boolean;
}

export const AuthField: React.FC<AuthFieldProps> = ({
  id,
  label,
  type,
  value,
  onChange,
  onFocus,
  onBlur,
  placeholder,
  autoComplete,
  required = true,
  minLength,
  icon,
  hint,
  disabled = false,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password";
  const resolvedType = isPassword ? (showPassword ? "text" : "password") : type;

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wide text-ink"
      >
        {label}
      </label>
      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3 text-ink/65"
        >
          {icon}
        </span>
        <input
          id={id}
          type={resolvedType}
          required={required}
          minLength={minLength}
          autoComplete={autoComplete}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onFocus={onFocus}
          onBlur={onBlur}
          placeholder={placeholder}
          className={cn(
            "w-full rounded-lg border-2 border-ink bg-cream/45 py-2.5 pl-9 font-ui text-sm font-medium text-ink placeholder:text-ink/45 transition-colors focus:bg-white",
            isPassword ? "pr-11" : "pr-3.5"
          )}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? `Hide ${label}` : `Show ${label}`}
            aria-pressed={showPassword}
            className="absolute right-2 inline-flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-ink/70 hover:border-ink/30 hover:bg-cream-2 hover:text-ink transition-colors"
          >
            {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        )}
      </div>
      {hint ? <div className="mt-1.5 min-h-[18px]">{hint}</div> : null}
    </div>
  );
};
