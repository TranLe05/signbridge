import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useDemoNavigation } from "../../features/classroom/classroom.navigation";
import "./b2b-ui.css";

type Variant = "primary" | "secondary" | "quiet" | "danger";
export function Button({
  variant = "secondary",
  wide,
  large,
  reason,
  disabled,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  large?: boolean;
  wide?: boolean;
  reason?: string;
}) {
  const id = useId();
  const button = (
    <button
      type="button"
      {...props}
      className={`button button-${variant}${large ? " button-large" : ""}${wide ? " button-wide" : ""} ${className}`}
      disabled={disabled || !!reason}
      aria-describedby={reason ? id : props["aria-describedby"]}
    >
      {children}
    </button>
  );
  return reason ? (
    <span
      className={`disabled-action${wide ? " button-wide" : ""}`}
      tabIndex={0}
      aria-disabled="true"
      aria-label={props["aria-label"] ?? (typeof children === "string" ? children : undefined)}
      aria-describedby={id}
    >
      {button}
      <span className="disabled-reason sr-only" role="tooltip" id={id}>
        {reason}
      </span>
    </span>
  ) : (
    button
  );
}
export function RouteLink({
  to,
  children,
  className,
  onClick,
}: {
  to: string;
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const { href } = useDemoNavigation();
  return (
    <Link className={className} to={href(to)} onClick={onClick}>
      {children}
    </Link>
  );
}
export function ActionLink({
  to,
  children,
  variant = "secondary",
  large = false,
  wide = false,
}: {
  to: string;
  children: ReactNode;
  variant?: Variant;
  large?: boolean;
  wide?: boolean;
}) {
  return (
    <RouteLink
      to={to}
      className={`button button-${variant}${large ? " button-large" : ""}${wide ? " button-wide" : ""}`}
    >
      {children}
    </RouteLink>
  );
}
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          type="button"
          aria-pressed={value === option.value}
          disabled={option.disabled}
          key={option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
