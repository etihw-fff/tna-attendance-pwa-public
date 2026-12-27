import type { Config } from '@netlify/functions';
import { runMaintenance } from '../../src/server/maintenance.ts';

const maintenanceHandler = async () => {
  const result = await runMaintenance();

  return new Response(JSON.stringify(result), {
    status: result.status === 'partial_failure' ? 500 : 200,
    headers: { 'content-type': 'application/json' },
  });
};

export default maintenanceHandler;

export const config: Config = {
  schedule: '0 * * * *',
};
