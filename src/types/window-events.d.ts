import type { NormalizedCompanyPolicy } from '../client/api/types';

declare global {
  interface WindowEventMap {
    'tna-company-suspended': CustomEvent<{ message: string }>;
    'tna-session-invalid': CustomEvent<{ message: string }>;
    'tna-company-policy-sync': CustomEvent<{
      company: NormalizedCompanyPolicy;
    }>;
  }
}

export {};
