import { useIsFetching } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import {
  getNetworkActivitySnapshot,
  subscribeNetworkActivity,
} from '../utils/networkActivity';

export function NetworkBusyIndicator() {
  const pendingCount = useSyncExternalStore(
    subscribeNetworkActivity,
    getNetworkActivitySnapshot,
    () => 0,
  );
  // React Query can remain in a fetching/retry state between HTTP attempts.
  // Keep the global bar active for that entire period, matching refresh icons.
  const fetchingCount = useIsFetching();
  const busy = pendingCount > 0 || fetchingCount > 0;

  return (
    <div
      data-tna-network-busy-indicator
      data-busy={busy ? 'true' : 'false'}
      aria-hidden="true"
      className="pointer-events-none fixed right-0 left-0 z-[100] h-[3px] overflow-hidden bg-transparent"
      style={{
        top: 'calc(env(safe-area-inset-top) + 1px)',
        visibility: busy ? 'visible' : 'hidden',
      }}
    >
      <div
        data-tna-network-busy-line
        className="tna-network-busy-line rounded-none bg-white shadow-none"
        style={{
          backgroundColor: '#fff',
          opacity: 1,
          filter: 'none',
          backdropFilter: 'none',
          clipPath: 'none',
          boxShadow: 'none',
          transform: 'none',
        }}
      />
    </div>
  );
}
