import { motion } from 'motion/react';
import {
  blockAnimate,
  blockInitial,
  blockTransition,
} from '../../../constants';
import { MenuButton, SectionCardHeader } from '../../../components/featureUi';

export type HostSettingsSection =
  'basic' | 'closingDay' | 'timeRounding' | 'break' | 'overtime';

export type HostSettingsMenuProps = {
  closingDayEnabled: boolean;
  timeRoundingEnabled: boolean;
  overtimeFeatureEnabled: boolean;
  onSelect: (section: HostSettingsSection) => void;
};

export function HostSettingsMenu({
  closingDayEnabled,
  timeRoundingEnabled,
  overtimeFeatureEnabled,
  onSelect,
}: HostSettingsMenuProps) {
  return (
    <motion.section
      key="settings-menu"
      data-tna-host-settings-menu
      className="space-y-4"
      initial={blockInitial('left')}
      animate={blockAnimate}
      transition={{ ...blockTransition, delay: 0.08 }}
    >
      <div className="px-1 pt-2 pb-1">
        <SectionCardHeader
          surface="flat"
          title="設定"
          description="変更する項目を選択してください。各設定は別画面で保存します。"
          icon="key"
        />
      </div>
      <div className="grid gap-3">
        <MenuButton
          surface="flat"
          data-tna-host-settings-entry
          title="基本情報変更"
          description="会社ID・会社名・hostログイン情報を変更します。"
          icon="key"
          onClick={() => onSelect('basic')}
        />
        {closingDayEnabled ? (
          <MenuButton
            surface="flat"
            data-tna-host-settings-entry
            title="締め日設定"
            description="月末締め、または1〜30日締めを設定します。"
            icon="calendar"
            onClick={() => onSelect('closingDay')}
          />
        ) : null}
        {timeRoundingEnabled ? (
          <MenuButton
            surface="flat"
            data-tna-host-settings-entry
            title="勤怠記録の単位"
            description="出勤・退勤時刻を何分単位で扱うかを設定します。"
            icon="clock"
            onClick={() => onSelect('timeRounding')}
          />
        ) : null}
        <MenuButton
          surface="flat"
          data-tna-host-settings-entry
          title="休憩設定"
          description="userの休憩入力を、手入力・選択・両方から選びます。"
          icon="clock"
          onClick={() => onSelect('break')}
        />
        {overtimeFeatureEnabled ? (
          <MenuButton
            surface="flat"
            data-tna-host-settings-entry
            title="残業設定"
            description="何時以降を残業時間として分けるかを設定します。"
            icon="clock"
            onClick={() => onSelect('overtime')}
          />
        ) : null}
      </div>
    </motion.section>
  );
}
