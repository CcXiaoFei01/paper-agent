"use client";

import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";
import { useTransition } from "react";
import { useRouter } from "next/navigation";

import { useNavigationProgress } from "./navigation-progress";

type NavigationLinkProps = Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  "href" | "children"
> & {
  href: string;
  children: ReactNode;
  pendingTitle?: string;
  pendingEyebrow?: string;
  replace?: boolean;
  scroll?: boolean;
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
  replace = false,
  scroll = true,
  target,
  rel,
  ...props
}: NavigationLinkProps) {
  const router = useRouter();
  const { showNavigationProgress } = useNavigationProgress();
  const [, startTransition] = useTransition();

  return (
    <a
      href={href}
      className={className}
      style={style}
      target={target}
      rel={rel}
      {...props}
      onClick={(event) => {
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

        event.preventDefault();
        showNavigationProgress({
          eyebrow: pendingEyebrow,
          title: pendingTitle
        });

        startTransition(() => {
          if (replace) {
            router.replace(href, { scroll });
            return;
          }

          router.push(href, { scroll });
        });
      }}
    >
      {children}
    </a>
  );
}
