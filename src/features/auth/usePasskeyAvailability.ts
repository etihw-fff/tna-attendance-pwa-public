import { useEffect, useState } from 'react';
import { fetchPasskeyAvailability } from '../../client/api/passkey';

export function usePasskeyAvailability(requireBrowser = true): boolean {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchPasskeyAvailability(requireBrowser)
      .then((enabled) => {
        if (active) setAvailable(enabled);
      })
      .catch(() => {
        // A disabled or unavailable passkey endpoint must never prevent PIN login.
      });
    return () => {
      active = false;
    };
  }, [requireBrowser]);

  return available;
}
