import { createRoot } from 'react-dom/client';
import AttendanceMobilePWA from '../App';
import { AppQueryProvider } from '../client/QueryProvider';
import '../index.css';

const mount = document.getElementById('root');
if (!mount) throw new Error('Standalone PWA mount is missing');

createRoot(mount).render(
  <AppQueryProvider>
    <AttendanceMobilePWA />
  </AppQueryProvider>,
);
