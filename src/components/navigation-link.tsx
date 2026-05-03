"use client";

import type { ComponentProps, MouseEvent, ReactNode } from "react";
import NextLink from "next/link";

import { useNavigationProgress } from "./navigation-progress";

type NavigationLinkProps = Omit<ComponentProps<typeof NextLink>, "href" | "children"> & {
  href: string;
  children: ReactNode;
  pendingTitle?: string;
  pendingEyebrow?: string;
};

function isModifiedEvent(event: MouseEvent<HTMLAnchorElement>) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

export function NavigationLink({
  href,
  children,
  className,
  style,
  pendingTitle,
  pendingEyebrow,
  target,
  rel,
  onClick,
  ...props
}: NavigationLinkProps) {
  const { showNavigationProgress } = useNavigationProgress();

  return (
    <NextLink
      href={href}
      className={className}
      style={style}
      target={target}
      rel={rel}
      {...props}
      onClick={(event) => {
        onClick?.(event);

        if (
          event.defaultPrevented ||
          isModifiedEvent(event) ||
          target === "_blank" ||
          href.startsWith("#") ||
          href.startsWith("http://") ||
          href.startsWith("https://")
        ) {
          return;
        }

        showNavigationProgress({
          eyebrow: pendingEyebrow,
          title: pendingTitle
        });
      }}
    >
      {children}
    </NextLink>
  );
}
