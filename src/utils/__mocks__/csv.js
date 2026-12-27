import { getStorybookCsvScenario } from './apiClient.js';

// Storybook never writes a file or invokes the native share sheet.
export const downloadCSV = async () => {
  if (getStorybookCsvScenario() === 'csv-error') {
    throw new Error('Storybookデモ：CSV出力に失敗しました');
  }
  return 'downloaded';
};
