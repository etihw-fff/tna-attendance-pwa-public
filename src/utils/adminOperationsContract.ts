const ADMIN_OPERATIONS_SECTIONS = [
  'maintenanceState',
  'companyDatabaseCleanups',
  'overtimeReconciliations',
  'unknownInternalOperations',
  'eventDeliveryOutbox',
  'activeWriteLeases',
] as const;

export type AdminOperationsSection = (typeof ADMIN_OPERATIONS_SECTIONS)[number];

export const isAdminOperationsSection = (
  value: string,
): value is AdminOperationsSection =>
  ADMIN_OPERATIONS_SECTIONS.some((section) => section === value);
