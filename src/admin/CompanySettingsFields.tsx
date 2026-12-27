import { AdminField, AdminSelect } from './AdminLayout';
import { metaTone } from '../constants';
import {
  isCompanyPlanCode,
  listCompanyPlans,
  type CompanyPlanCode,
} from '../utils/companyPlans';

const companyPlanOptions = listCompanyPlans();

const yesNoOptions = [
  { value: '1', label: 'あり' },
  { value: '0', label: 'なし' },
];

const selectBoolValue = (value: boolean): string => (value ? '1' : '0');

type AdminCompanySettingValues = {
  planCode: CompanyPlanCode;
  closingDayEnabled: boolean;
  timeRoundingEnabled: boolean;
  overtimeFeatureEnabled: boolean;
};

type AdminCompanySettingChange = {
  (name: 'planCode', value: CompanyPlanCode): void;
  (name: 'closingDayEnabled', value: boolean): void;
  (name: 'timeRoundingEnabled', value: boolean): void;
  (name: 'overtimeFeatureEnabled', value: boolean): void;
};

export type AdminCompanySettingsFieldsProps = AdminCompanySettingValues & {
  onChange: AdminCompanySettingChange;
  disabled?: boolean;
};

export function AdminCompanySettingsFields({
  planCode,
  closingDayEnabled,
  timeRoundingEnabled,
  overtimeFeatureEnabled,
  onChange,
  disabled = false,
}: AdminCompanySettingsFieldsProps) {
  return (
    <>
      <AdminField label="プラン">
        <AdminSelect
          value={planCode}
          onChange={(event) => {
            const nextPlanCode = event.target.value;
            if (isCompanyPlanCode(nextPlanCode)) {
              onChange('planCode', nextPlanCode);
            }
          }}
          disabled={disabled}
        >
          {companyPlanOptions.map((plan) => (
            <option key={plan.code} value={plan.code}>
              {plan.code} /{' '}
              {plan.userLimit === null ? '無制限' : `${plan.userLimit}人まで`}
            </option>
          ))}
        </AdminSelect>
      </AdminField>
      <p className={`-mt-2 px-1 ${metaTone} text-white/45`}>
        人数上限を決めます。各設定機能の許可は下で個別に指定します。
      </p>

      <AdminField label="締め日設定">
        <AdminSelect
          value={selectBoolValue(closingDayEnabled)}
          onChange={(event) =>
            onChange('closingDayEnabled', event.target.value === '1')
          }
          disabled={disabled}
        >
          {yesNoOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </AdminSelect>
      </AdminField>
      <p className={`-mt-2 px-1 ${metaTone} text-white/45`}>
        ありにした会社だけ、host設定に締め日設定を表示します。なしの場合は月末締めです。
      </p>

      <AdminField label="勤怠記録の単位">
        <AdminSelect
          value={selectBoolValue(timeRoundingEnabled)}
          onChange={(event) =>
            onChange('timeRoundingEnabled', event.target.value === '1')
          }
          disabled={disabled}
        >
          {yesNoOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </AdminSelect>
      </AdminField>
      <p className={`-mt-2 px-1 ${metaTone} text-white/45`}>
        ありにした会社だけ、host設定に勤怠記録の単位を表示します。なしの場合は1分単位で固定です。
      </p>

      <AdminField label="残業設定">
        <AdminSelect
          value={selectBoolValue(overtimeFeatureEnabled)}
          onChange={(event) =>
            onChange('overtimeFeatureEnabled', event.target.value === '1')
          }
          disabled={disabled}
        >
          {yesNoOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </AdminSelect>
      </AdminField>
      <p className={`-mt-2 px-1 ${metaTone} text-white/45`}>
        ありにした会社だけ、host設定に残業設定を表示します。開始時刻はhost側で設定します。
      </p>
    </>
  );
}
