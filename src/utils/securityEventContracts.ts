export const SECURITY_EVENT_OUTCOMES = [
  'success',
  'failure',
  'blocked',
  'info',
] as const;

export type SecurityEventOutcome = (typeof SECURITY_EVENT_OUTCOMES)[number];

export type AdminSecuritySession = {
  id: string;
  current: boolean;
  expiresAt: number;
  createdAt: number;
  lastSeenAt: number;
};

export type AdminSecurityEvent = {
  id: string;
  source: 'admin' | 'management';
  action: string;
  outcome: SecurityEventOutcome;
  created_at: number;
};
