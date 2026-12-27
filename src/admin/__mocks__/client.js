import {
  adminCompany,
  adminSession,
  securityEvent,
  operations,
  recoveryCodes,
} from '../../storybook/fixtures';

// Storybook-only in-memory admin backend. No network, real auth, or database.
let companies = new Map();
let sessions = [];
let events = [];
let operationsSnapshot = {};
let scenario = 'normal';

export const seedStorybookAdmin = (nextScenario = 'normal') => {
  scenario = nextScenario;
  companies = new Map(
    nextScenario === 'empty' ? [] : [[adminCompany.id, { ...adminCompany }]],
  );
  sessions = [
    { ...adminSession },
    { ...adminSession, id: 'session-other', current: false },
  ];
  events = [{ ...securityEvent }];
  operationsSnapshot = { ...operations };
};

const listCompany = (company) => ({
  id: company.id,
  name: company.name,
  status: company.status,
  activeUserCount: company.activeUserCount,
  userLimit: company.userLimit,
  planCode: company.planCode,
  closingDayEnabled: company.closingDayEnabled,
  timeRoundingEnabled: company.timeRoundingEnabled,
  overtimeFeatureEnabled: company.overtimeFeatureEnabled,
  dbName: company.status === 'active' ? company.id + '-db' : null,
  provisionedBy: company.provisionedBy,
  suspendedReason: company.suspendedReason,
});

const companyResponse = (id) => {
  const company = companies.get(id);
  if (!company) throw new Error('Storybookデモ：会社が見つかりません');
  return { ok: true, company };
};

const nextCompany = (company, patch) => {
  const updated = { ...company, ...patch, updatedAt: Date.now() };
  companies.set(company.id, updated);
  return { ok: true, company: updated };
};

export const adminRequest = async (url, options = {}, validate) => {
  const method = options.method || 'GET';
  const body = options.body || {};
  if (scenario === 'error' && method === 'GET') {
    throw new Error('Storybookデモ：最新情報を取得できませんでした');
  }
  let result;
  const companyMatch = /^\/api\/admin\/companies\/([^/?]+)$/.exec(url);
  if (url === '/api/admin/companies' && method === 'GET') {
    result = { ok: true, companies: [...companies.values()].map(listCompany) };
  } else if (url === '/api/admin/companies' && method === 'POST') {
    const id = body.companyId;
    if (!id || companies.has(id)) {
      throw new Error('Storybookデモ：会社IDを確認してください');
    }
    companies.set(id, {
      ...adminCompany,
      id,
      name: body.name,
      planCode: body.planCode,
      closingDayEnabled: body.closingDayEnabled,
      timeRoundingEnabled: body.timeRoundingEnabled,
      overtimeFeatureEnabled: body.overtimeEnabled,
      hosts: body.hosts.map((host, index) => ({
        id: id + '-host-' + index,
        displayName: host.displayName,
        loginName: host.loginName,
        isActive: true,
      })),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    result = { ok: true, company: { id } };
  } else if (companyMatch) {
    const id = decodeURIComponent(companyMatch[1]);
    const current = companies.get(id);
    if (method === 'GET') result = companyResponse(id);
    else if (!current) {
      throw new Error('Storybookデモ：会社が見つかりません');
    } else if (method === 'PATCH') {
      const hosts = body.hosts.map((host, index) => ({
        id: host.id || id + '-host-new-' + index,
        displayName: host.displayName,
        loginName: host.loginName,
        isActive: !host.deactivate,
      }));
      result = nextCompany(current, {
        name: body.name,
        planCode: body.planCode,
        closingDayEnabled: body.closingDayEnabled,
        timeRoundingEnabled: body.timeRoundingEnabled,
        overtimeFeatureEnabled: body.overtimeEnabled,
        hosts,
      });
    } else if (method === 'POST') {
      const suspended = body.action === 'suspend';
      result = nextCompany(current, {
        status: suspended ? 'inactive' : 'active',
        suspendedReason: suspended ? body.reason || 'manual_suspend' : null,
        suspendedAt: suspended ? Date.now() : null,
      });
    } else if (method === 'DELETE') {
      companies.delete(id);
      result = {
        ok: true,
        deleted: true,
        companyId: id,
        deletedCompanyDatabase: null,
      };
    }
  } else if (url === '/api/admin/sessions') {
    if (method === 'GET') {
      result = { ok: true, sessions };
    } else if (method === 'DELETE' && body.sessionId) {
      sessions = sessions.filter(
        (item) => item.current || item.id !== body.sessionId,
      );
      result = { ok: true };
    } else if (method === 'POST' && body.action === 'logout_others') {
      sessions = sessions.filter((item) => item.current);
      result = { ok: true };
    } else {
      throw new Error('Storybook: 未登録のセッション操作です');
    }
  } else if (url === '/api/admin/security-events') {
    result = { ok: true, events };
  } else if (url === '/api/admin/mfa/recovery-codes') {
    result = { ok: true, recoveryCodes: [...recoveryCodes] };
  } else if (url === '/api/admin/mfa/reset') {
    result = { ok: true };
  } else if (url === '/api/admin/auth/password') {
    result = { ok: true };
  } else if (url === '/api/admin/operations' && method === 'GET') {
    result = { ok: true, health: operationsSnapshot };
  } else if (url.startsWith('/api/admin/operations?section=')) {
    const section = decodeURIComponent(url.split('=')[1]);
    if (!(section in operationsSnapshot)) {
      throw new Error('Storybookデモ：対象セクションが見つかりません');
    }
    result = {
      ok: true,
      section,
      items: operationsSnapshot[section],
    };
  } else if (url === '/api/admin/operations' && method === 'POST') {
    result = {
      ok: true,
      result: { status: 'success', ok: true, failures: [], warnings: [] },
    };
  } else {
    throw new Error('Storybook: 未登録Admin APIへの接続は禁止されています');
  }

  if (validate && !validate(result)) {
    throw new Error('Storybook: Adminモックの応答が本番契約と一致しません');
  }
  return result;
};

export const adminLogin = async ({ password, mfaCode, recoveryCode }) => {
  if (password === 'wrong') throw new Error('管理者パスワードが違います');
  if (!mfaCode && !recoveryCode) return { ok: true, mfaRequired: true };
  return { ok: true, recoveryCodes: null };
};

export const adminLogout = async () => {
  if (scenario === 'logout-error') {
    throw new Error('Storybookデモ：ログアウトできませんでした');
  }
  return { ok: true };
};

export const goAdmin = (href) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('tna-storybook-admin-navigation', {
        detail: { href },
      }),
    );
  }
};

export const setAdminNavigator = () => () => {};
