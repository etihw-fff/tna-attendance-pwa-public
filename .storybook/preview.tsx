import type { Preview } from '@storybook/nextjs-vite';
import '../src/index.css';
const preview: Preview = {
  parameters: {
    layout: 'padded',
    controls: { expanded: true },
    backgrounds: { disable: true },
    nextjs: { appDirectory: true },
  },
  decorators: [
    (Story, context) => (
      <div
        lang="ja"
        className={`notranslate w-full bg-neutral-950 text-white ${context.parameters.layout === 'fullscreen' ? 'min-h-[100lvh] p-0' : 'min-h-[280px] p-3'}`}
      >
        <Story />
      </div>
    ),
  ],
};
export default preview;
