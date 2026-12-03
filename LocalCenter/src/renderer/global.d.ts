import type { LocalCenterApi } from "../shared/types";

declare global {
  interface Window {
    localCenter: LocalCenterApi;
  }
}

export {};
