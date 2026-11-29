import { type ReactNode } from "react";
import { Link } from "react-router-dom";

interface GradientPillLinkProps {
  to: string;
  children: ReactNode;
  className?: string;
}

interface GradientPillButtonProps {
  type?: "button" | "submit";
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Primary white pill link with a 3px brand-gradient border.
 */
export function GradientPillLink({
  to,
  children,
  className = "",
}: GradientPillLinkProps) {
  return (
    <Link to={to} className={`cta-pill ${className}`}>
      <span className="cta-pill-inner">{children}</span>
    </Link>
  );
}

/**
 * Primary white pill button with a 3px brand-gradient border.
 */
export function GradientPillButton({
  type = "button",
  disabled = false,
  onClick,
  children,
  className = "",
}: GradientPillButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`cta-pill cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      <span className="cta-pill-inner">{children}</span>
    </button>
  );
}
