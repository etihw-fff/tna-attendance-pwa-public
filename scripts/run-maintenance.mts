import '../scripts/load-env-local.mts';
import { runMaintenance } from '../src/server/maintenance.ts';

const result = await runMaintenance();

console.log(JSON.stringify(result, null, 2));

if (result.status === 'partial_failure') {
  process.exitCode = 1;
}
