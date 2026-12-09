import { createContext, useContext } from "react";
import type { RealProject } from "@/data/appTypes";
import type { AppSectionId } from "./navigationConfig";

export interface AppHeaderConfig {
  activeSection: AppSectionId;
  project?: RealProject | null;
  breadcrumbLabel: string;
}

export interface NavigationGuardHandler {
  hasUnsavedChanges: () => boolean;
  requestNavigation: (proceed: () => void) => void;
}

export interface AppLayoutContextValue {
  insideLayout: boolean;
  setHeaderConfig: (config: AppHeaderConfig) => void;
  registerNavigationGuard: (guard: NavigationGuardHandler | null) => void;
  guardNavigation: (proceed: () => void) => void;
}

const DEFAULT_LAYOUT_CONTEXT: AppLayoutContextValue = {
  insideLayout: false,
  setHeaderConfig: () => undefined,
  registerNavigationGuard: () => undefined,
  guardNavigation: (proceed) => proceed(),
};

export const AppLayoutContext = createContext<AppLayoutContextValue>(
  DEFAULT_LAYOUT_CONTEXT
);

export function useAppLayoutContext(): AppLayoutContextValue {
  const ctx = useContext(AppLayoutContext);
  if (!ctx || typeof ctx !== "object") {
    return DEFAULT_LAYOUT_CONTEXT;
  }
  return {
    insideLayout: Boolean(ctx.insideLayout),
    setHeaderConfig:
      typeof ctx.setHeaderConfig === "function"
        ? ctx.setHeaderConfig
        : DEFAULT_LAYOUT_CONTEXT.setHeaderConfig,
    registerNavigationGuard:
      typeof ctx.registerNavigationGuard === "function"
        ? ctx.registerNavigationGuard
        : DEFAULT_LAYOUT_CONTEXT.registerNavigationGuard,
    guardNavigation:
      typeof ctx.guardNavigation === "function"
        ? ctx.guardNavigation
        : DEFAULT_LAYOUT_CONTEXT.guardNavigation,
  };
}
