import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { SITE_LOCALE } from '../constants';
import { isStandaloneDisplay } from '../utils/pwa';
import { DeviceAccessNotice } from './DeviceAccessNotice';

const DEVICE_ACCESS_CHECK_EVENTS = ['resize', 'orientationchange'] as const;

type DeviceAccessState =
  | { status: 'checking' | 'allowed'; title?: never; message?: never }
  | {
      status: 'blocked-browser' | 'blocked-device' | 'blocked-landscape';
      title: string;
      message: string;
    };

let cachedDeviceAccessState: DeviceAccessState | null = null;

const safeMatchMedia = (query: string): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function')
    return false;
  return window.matchMedia(query).matches;
};

const getDeviceAccessState = (): DeviceAccessState => {
  if (typeof window === 'undefined') return { status: 'checking' };

  if (!isStandaloneDisplay()) {
    return {
      status: 'blocked-browser',
      title: 'ホーム画面から開いてください',
      message:
        'この勤怠管理はPWA専用です。ブラウザでは利用できません。ホーム画面に追加したアイコンから開いてください。',
    };
  }

  const nav = window.navigator;
  const ua = nav.userAgent || '';
  const uaDataMobile = nav.userAgentData?.mobile;
  const maxTouchPoints = Number(nav.maxTouchPoints || 0);
  const hasTouch = maxTouchPoints > 0;
  const hasCoarsePointer =
    safeMatchMedia('(any-pointer: coarse)') ||
    safeMatchMedia('(pointer: coarse)');
  const hasPrimaryFineHover = safeMatchMedia(
    '(hover: hover) and (pointer: fine)',
  );
  const screenWidth = Number(window.screen?.width || window.innerWidth || 0);
  const screenHeight = Number(window.screen?.height || window.innerHeight || 0);
  const maxScreenSide = Math.max(screenWidth, screenHeight);
  const minScreenSide = Math.min(screenWidth, screenHeight);
  const isReasonableTabletSize = maxScreenSide <= 1366 && minScreenSide <= 1024;
  const isIpadLike =
    /iPad/i.test(ua) || (nav.platform === 'MacIntel' && maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isPhoneUa =
    /iPhone|iPod|Windows Phone/i.test(ua) || /Android.+Mobile/i.test(ua);
  const isExplicitMobile = uaDataMobile === true || isPhoneUa;
  const isTabletSize = minScreenSide >= 600 && maxScreenSide <= 1366;
  const isTabletLike =
    isIpadLike || (hasTouch && hasCoarsePointer && isTabletSize);
  const isAllowedByTouchProfile =
    hasTouch &&
    hasCoarsePointer &&
    isReasonableTabletSize &&
    (!hasPrimaryFineHover ||
      isIpadLike ||
      isAndroid ||
      isExplicitMobile ||
      isTabletLike);
  const isAllowedDevice =
    isExplicitMobile || isTabletLike || isAllowedByTouchProfile;

  if (!isAllowedDevice) {
    return {
      status: 'blocked-device',
      title: 'スマホ・タブレットでご利用ください',
      message:
        'このアプリはタッチ操作のスマホ・タブレット専用です。PCでは利用できません。',
    };
  }

  const isLandscape = safeMatchMedia('(orientation: landscape)');
  const isPhoneSize = maxScreenSide <= 960 && minScreenSide < 600;
  const isPhoneLike = !isTabletLike && (isPhoneUa || isPhoneSize);

  if (isLandscape && isPhoneLike) {
    return {
      status: 'blocked-landscape',
      title: '縦向きでご利用ください',
      message:
        'スマートフォンでは縦向きでの利用を前提にしています。端末を縦向きに戻してください。',
    };
  }

  return { status: 'allowed' };
};

function DeviceAccessGuard({ state }: { state: DeviceAccessState }) {
  if (state.status === 'allowed' || state.status === 'checking') return null;
  return (
    <DeviceAccessNotice
      status={state.status}
      title={state.title ?? 'この環境では利用できません'}
      message={state.message ?? '対応する端末をご利用ください'}
    />
  );
}

export type AppShellProps = {
  children?: ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  const [deviceAccess, setDeviceAccess] = useState<DeviceAccessState>(
    () => cachedDeviceAccessState || { status: 'checking' },
  );
  const shouldRenderContent = deviceAccess.status === 'allowed';

  useEffect(() => {
    const refresh = () => {
      const nextState = getDeviceAccessState();
      cachedDeviceAccessState = nextState;
      setDeviceAccess(nextState);
    };
    refresh();
    DEVICE_ACCESS_CHECK_EVENTS.forEach((eventName) =>
      window.addEventListener(eventName, refresh),
    );
    return () => {
      DEVICE_ACCESS_CHECK_EVENTS.forEach((eventName) =>
        window.removeEventListener(eventName, refresh),
      );
    };
  }, []);

  return (
    <div
      lang={SITE_LOCALE.lang}
      translate={SITE_LOCALE.translate}
      className="notranslate h-[100lvh] w-[100dvw] overflow-hidden bg-neutral-950 text-white selection:bg-white selection:text-neutral-950"
    >
      {shouldRenderContent ? (
        <div className="relative flex h-[100lvh] w-full flex-col overflow-hidden bg-neutral-950">
          {children}
        </div>
      ) : null}
      <DeviceAccessGuard state={deviceAccess} />
    </div>
  );
}
