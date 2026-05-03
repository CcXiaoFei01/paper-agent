"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { RouteLoading } from "./route-loading";

type NavigationProgressInput = {
  eyebrow?: string;
  title?: string;
};

type NavigationProgressContextValue = {
  showNavigationProgress: (input?: NavigationProgressInput) => void;
};

const NavigationProgressContext = createContext<NavigationProgressContextValue>({
  showNavigationProgress: () => {}
});

export function NavigationProgressProvider(props: { children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const lastRouteKeyRef = useRef(routeKey);
  const [pendingState, setPendingState] = useState<NavigationProgressInput | null>(null);

  useEffect(() => {
    if (lastRouteKeyRef.current !== routeKey) {
      lastRouteKeyRef.current = routeKey;
      setPendingState(null);
    }
  }, [routeKey]);

  const value = useMemo<NavigationProgressContextValue>(
    () => ({
      showNavigationProgress(input) {
        setPendingState({
          eyebrow: input?.eyebrow ?? "Research Mission Control",
          title: input?.title ?? "正在切换页面"
        });
      }
    }),
    []
  );

  return (
    <NavigationProgressContext.Provider value={value}>
      {props.children}
      {pendingState ? (
        <RouteLoading
          eyebrow={pendingState.eyebrow}
          title={pendingState.title ?? "正在切换页面"}
        />
      ) : null}
    </NavigationProgressContext.Provider>
  );
}

export function useNavigationProgress() {
  return useContext(NavigationProgressContext);
}
