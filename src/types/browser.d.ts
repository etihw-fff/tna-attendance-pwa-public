export {};

declare global {
  interface Navigator {
    standalone?: boolean;
    userAgentData?: {
      mobile?: boolean;
    };
  }

  interface Window {
    __TNA_BOOT_STARTED_AT?: number;
  }
}
