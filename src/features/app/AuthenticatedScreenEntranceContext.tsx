import { createContext, useContext } from 'react';

/**
 * Let the page-level zoom own the first authenticated entrance. Subsequent
 * in-page section navigation keeps its independent directional animations.
 */
export const AuthenticatedScreenEntranceContext = createContext(false);

export function useAuthenticatedScreenEntering(): boolean {
  return useContext(AuthenticatedScreenEntranceContext);
}
