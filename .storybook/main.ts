import type { StorybookConfig } from '@storybook/nextjs-vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const mockModules = new Map<string, string>([
  [
    resolve(projectRoot, 'src/utils/csv'),
    fileURLToPath(new URL('../src/utils/__mocks__/csv.js', import.meta.url)),
  ],
  [
    resolve(projectRoot, 'src/components/AppShell'),
    fileURLToPath(
      new URL('../src/components/__mocks__/AppShell.tsx', import.meta.url),
    ),
  ],
  [
    resolve(projectRoot, 'src/utils/apiClient'),
    fileURLToPath(
      new URL('../src/utils/__mocks__/apiClient.js', import.meta.url),
    ),
  ],
  [
    resolve(projectRoot, 'src/admin/client'),
    fileURLToPath(new URL('../src/admin/__mocks__/client.js', import.meta.url)),
  ],
  [
    resolve(projectRoot, 'src/utils/clipboard'),
    fileURLToPath(
      new URL('../src/utils/__mocks__/clipboard.js', import.meta.url),
    ),
  ],
]);

const withoutExtension = (path: string) => path.replace(/\.(?:m?[jt]sx?)$/, '');

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.tsx'],
  addons: [],
  framework: { name: '@storybook/nextjs-vite', options: {} },
  core: { disableTelemetry: true },
  async viteFinal(viteConfig) {
    viteConfig.plugins = [
      ...(viteConfig.plugins || []),
      {
        name: 'tna-storybook-block-real-api',
        enforce: 'pre',
        resolveId(id, importer) {
          if (!id.startsWith('.') || !importer?.startsWith('/')) return null;
          const requested = withoutExtension(
            resolve(dirname(importer.split('?')[0]), id),
          );
          return mockModules.get(requested) || null;
        },
        load(id) {
          if (mockModules.has(withoutExtension(id.split('?')[0]))) {
            throw new Error(
              `Real TNA API module was bundled in Storybook: ${id}`,
            );
          }
          return null;
        },
      },
    ];
    return viteConfig;
  },
};
export default config;
