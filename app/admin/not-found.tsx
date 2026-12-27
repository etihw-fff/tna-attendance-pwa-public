import { UnknownRouteRedirect } from '../../src/components/UnknownRouteRedirect';

export default function AdminNotFound() {
  return <UnknownRouteRedirect destination="/admin" />;
}
