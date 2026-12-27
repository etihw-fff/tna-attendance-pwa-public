import { useState } from 'react';
import type { AdminCompanyHostSource } from './companyContracts';
import type { AdminHostFormRow } from './companyTypes';
export type { AdminHostFormRow } from './companyTypes';
import { labelTone } from '../constants';
import {
  adminNestedPanelClass,
  adminSmallButtonClass,
  adminSubheadingClass,
  headerRowClass,
} from '../components/layoutClassNames';
import { VisibilityToggleButton } from '../components/VisibilityToggleButton';
import { AdminField, AdminInput } from './AdminLayout';
import { PIN_LENGTH } from '../utils/pinContract';

export type AdminHostEditableField =
  'displayName' | 'loginName' | 'pin' | 'deactivate';
type AdminHostFieldChange = <K extends AdminHostEditableField>(
  index: number,
  name: K,
  value: AdminHostFormRow[K],
) => void;

const nextHostRowKey = (hosts: readonly AdminHostFormRow[]): string => {
  const keys = new Set(hosts.map((host) => host.rowKey));
  let number = 1;
  while (keys.has(`new:${number}`)) number += 1;
  return `new:${number}`;
};

export const createAdminHostRow = (
  hosts: readonly AdminHostFormRow[],
): AdminHostFormRow => ({
  rowKey: nextHostRowKey(hosts),
  id: '',
  displayName: '',
  loginName: '',
  pin: '',
  isActive: true,
  deactivate: false,
});

export const mapAdminCompanyHostsToForm = (
  hosts: readonly AdminCompanyHostSource[],
): AdminHostFormRow[] =>
  hosts.map((host) => ({
    rowKey: `existing:${host.id}`,
    id: host.id,
    displayName: host.displayName,
    loginName: host.loginName,
    pin: '',
    isActive: host.isActive,
    deactivate: !host.isActive,
  }));

type PinFieldProps = {
  host: AdminHostFormRow;
  index: number;
  onHostChange: AdminHostFieldChange;
  disabled: boolean;
  required: boolean;
  label: string;
};

function PinField({
  host,
  index,
  onHostChange,
  disabled,
  required,
  label,
}: PinFieldProps) {
  const [show, setShow] = useState(false);
  return (
    <AdminField label={label}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-2">
        <AdminInput
          type={show ? 'text' : 'password'}
          value={host.pin}
          onChange={(event) =>
            onHostChange(
              index,
              'pin',
              event.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH),
            )
          }
          inputMode="numeric"
          maxLength={PIN_LENGTH}
          placeholder={'0'.repeat(PIN_LENGTH)}
          required={required}
          disabled={disabled}
        />
        <VisibilityToggleButton
          visible={show}
          onClick={() => setShow((value) => !value)}
          disabled={disabled}
          label="host PIN"
        />
      </div>
    </AdminField>
  );
}

export type AdminHostsEditorProps = {
  hosts: AdminHostFormRow[];
  onHostChange: AdminHostFieldChange;
  onHostAdd: () => void;
  onHostRemove: (index: number) => void;
  disabled?: boolean;
};

export function AdminHostsEditor({
  hosts,
  onHostChange,
  onHostAdd,
  onHostRemove,
  disabled = false,
}: AdminHostsEditorProps) {
  return (
    <>
      <div className={headerRowClass}>
        <h3 className={adminSubheadingClass}>host</h3>
        <button
          type="button"
          onClick={onHostAdd}
          disabled={disabled}
          className={adminSmallButtonClass}
        >
          hostを追加
        </button>
      </div>
      {hosts.map((host, index) => {
        const existing = Boolean(host.id);
        const inactive = existing && !host.isActive;
        return (
          <div key={host.rowKey} className={adminNestedPanelClass}>
            <div className={headerRowClass}>
              <p className={labelTone}>
                {existing ? `host ${index + 1}` : `new host ${index + 1}`}{' '}
                {inactive ? '（利用停止済み）' : ''}
              </p>
              {!existing ? (
                <button
                  type="button"
                  onClick={() => onHostRemove(index)}
                  disabled={disabled}
                  className={adminSmallButtonClass}
                >
                  削除
                </button>
              ) : host.isActive ? (
                <button
                  type="button"
                  onClick={() =>
                    onHostChange(index, 'deactivate', !host.deactivate)
                  }
                  disabled={disabled}
                  className={adminSmallButtonClass}
                >
                  {host.deactivate ? '利用停止を取り消す' : '利用停止'}
                </button>
              ) : null}
            </div>
            {host.deactivate && host.isActive ? (
              <p className="text-xs text-red-200">
                保存するとこのhostを利用停止し、Session・Login名・PIN認証情報を無効化します。
              </p>
            ) : null}
            <AdminField label="host user名">
              <AdminInput
                value={host.loginName}
                onChange={(event) =>
                  onHostChange(index, 'loginName', event.target.value)
                }
                autoCapitalize="none"
                spellCheck={false}
                required={!existing}
                disabled={disabled || inactive || host.deactivate}
              />
            </AdminField>
            <AdminField label="host表示名">
              <AdminInput
                value={host.displayName}
                onChange={(event) =>
                  onHostChange(index, 'displayName', event.target.value)
                }
                required={!existing}
                disabled={disabled || inactive || host.deactivate}
              />
            </AdminField>
            {!inactive && !host.deactivate ? (
              <PinField
                host={host}
                index={index}
                onHostChange={onHostChange}
                disabled={disabled}
                required={!existing}
                label={
                  existing ? 'host PIN変更（空欄なら変更しない）' : 'host PIN'
                }
              />
            ) : null}
          </div>
        );
      })}
    </>
  );
}
