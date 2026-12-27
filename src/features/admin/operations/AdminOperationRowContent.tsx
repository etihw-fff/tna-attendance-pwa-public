import type { OperationsHealth } from '../queries/adminOperationsQuery';
import {
  AdminOperationMain,
  AdminOperationDetail,
} from './AdminOperationsJobList';
import { formatBusinessDateTime } from '../../../utils/japanTime';
const when = (value: number) => formatBusinessDateTime(value);
export type AdminOperationRowContentProps =
  | {
      type: 'cleanup';
      item: OperationsHealth['companyDatabaseCleanups'][number];
    }
  | {
      type: 'overtime';
      item: OperationsHealth['overtimeReconciliations'][number];
    }
  | {
      type: 'unknown';
      item: OperationsHealth['unknownInternalOperations'][number];
    }
  | { type: 'outbox'; item: OperationsHealth['eventDeliveryOutbox'][number] }
  | { type: 'lease'; item: OperationsHealth['activeWriteLeases'][number] };
export function AdminOperationRowContent(props: AdminOperationRowContentProps) {
  switch (props.type) {
    case 'cleanup': {
      const item = props.item;
      return (
        <>
          <AdminOperationMain>{item.company_id || '-'}</AdminOperationMain>
          <AdminOperationDetail>
            処理: {item.operation} / 状態: {item.status}
          </AdminOperationDetail>
          {item.last_error ? (
            <AdminOperationDetail tone="danger">
              エラー: {item.last_error}
            </AdminOperationDetail>
          ) : null}
          <AdminOperationDetail>
            更新: {when(item.updated_at)}
          </AdminOperationDetail>
        </>
      );
    }
    case 'overtime': {
      const item = props.item;
      return (
        <>
          <AdminOperationMain>{item.company_id}</AdminOperationMain>
          <AdminOperationDetail>
            適用開始日: {item.effective_from} / 状態: {item.status}
          </AdminOperationDetail>
          {item.last_error ? (
            <AdminOperationDetail tone="danger">
              エラー: {item.last_error}
            </AdminOperationDetail>
          ) : null}
          <AdminOperationDetail>
            更新: {when(item.updated_at)}
          </AdminOperationDetail>
        </>
      );
    }
    case 'unknown': {
      const item = props.item;
      return (
        <>
          <AdminOperationMain>
            {item.action} / {item.company_id || '-'}
          </AdminOperationMain>
          {item.error_message || item.error_code ? (
            <AdminOperationDetail tone="danger">
              {item.error_message || item.error_code}
            </AdminOperationDetail>
          ) : null}
          <AdminOperationDetail>
            更新: {when(item.updated_at)}
          </AdminOperationDetail>
        </>
      );
    }
    case 'outbox': {
      const item = props.item;
      return (
        <>
          <AdminOperationMain>{item.destination}</AdminOperationMain>
          <AdminOperationDetail>
            試行回数: {item.attempt_count}
          </AdminOperationDetail>
          {item.last_error ? (
            <AdminOperationDetail tone="danger">
              エラー: {item.last_error}
            </AdminOperationDetail>
          ) : null}
          <AdminOperationDetail>
            更新: {when(item.updated_at)}
          </AdminOperationDetail>
        </>
      );
    }
    case 'lease': {
      const item = props.item;
      return (
        <>
          <AdminOperationMain>{item.company_id}</AdminOperationMain>
          <AdminOperationDetail>
            {item.actor_type || 'system'}:{item.actor_id || '-'} /{' '}
            {item.purpose}
          </AdminOperationDetail>
          <AdminOperationDetail>
            期限: {when(item.expires_at)}
          </AdminOperationDetail>
        </>
      );
    }
  }
}
