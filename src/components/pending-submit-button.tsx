"use client";

import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import { useState } from "react";

type PendingSubmitButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  children: ReactNode;
  pendingText: string;
  pendingStyle?: CSSProperties;
};

export function PendingSubmitButton({
  children,
  pendingText,
  pendingStyle,
  style,
  disabled,
  onClick,
  ...props
}: PendingSubmitButtonProps) {
  const [isPending, setIsPending] = useState(false);
  const isDisabled = Boolean(disabled) || isPending;

  return (
    <button
      {...props}
      disabled={isDisabled}
      aria-busy={isPending}
      onClick={(event) => {
        if (isDisabled) {
          event.preventDefault();
          return;
        }

        setIsPending(true);
        onClick?.(event);
      }}
      style={{
        ...style,
        ...(isPending ? pendingStyle : null),
        cursor: isDisabled ? "progress" : style?.cursor
      }}
    >
      {isPending ? pendingText : children}
    </button>
  );
}
