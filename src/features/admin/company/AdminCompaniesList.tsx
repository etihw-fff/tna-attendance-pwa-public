import {
  AdminCard,
  AdminSection,
  StatusMessage,
} from '../../../admin/AdminLayout';
import { Icon } from '../../../components/Icon';
import {
  adminStatusBadgeClass,
  flatCardStackClass,
  headerTopRowClass,
  plainStatusTextClass,
} from '../../../components/layoutClassNames';
import { formatCompanyUserLimit } from '../../../admin/companyFormatters';
import type { AdminCompanyListResponse } from '../../../admin/companyContracts';
type Company = AdminCompanyListResponse['companies'][number];
export type AdminCompaniesListProps = {
  companies: Company[];
  isLoading: boolean;
  isError: boolean;
  companyQueryError: string;
  onSelect: (company: Company) => void;
};
export function AdminCompaniesList({
  companies,
  isLoading,
  isError,
  companyQueryError,
  onSelect,
}: AdminCompaniesListProps) {
  return (
    <>
      <StatusMessage error={companyQueryError} />
      <AdminSection>
        {isLoading ? (
          <p className={plainStatusTextClass}>会社一覧を読み込み中です。</p>
        ) : null}
        {!isLoading && !isError && companies.length === 0 ? (
          <p className={plainStatusTextClass}>会社がありません。</p>
        ) : null}
        <div data-tna-admin-company-list className={flatCardStackClass}>
          {companies.map((company) => (
            <button
              key={company.id}
              type="button"
              onClick={() => onSelect(company)}
              className="block w-full text-left active:scale-[0.99]"
            >
              <AdminCard className="p-4 transition-colors active:bg-white/[0.08]">
                <div className={headerTopRowClass}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="min-w-0 truncate text-[1rem] leading-[1.35] font-bold tracking-[-0.03em]">
                        {company.name}
                      </h3>
                      <span className={adminStatusBadgeClass(company.status)}>
                        {company.status}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[0.75rem] leading-[1.6] font-semibold tracking-[0.03em] text-white/45">
                      {company.id}
                    </p>
                  </div>
                  <Icon
                    name="edit"
                    className="mt-1 h-4 w-4 shrink-0 text-white/45"
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.6875rem] text-white/55">
                  <span>
                    user {company.activeUserCount} /{' '}
                    {formatCompanyUserLimit(company.userLimit)}
                  </span>
                  <span>{company.planCode}</span>
                  <span>{company.dbName ? 'DB登録済み' : 'DB未登録'}</span>
                  {company.suspendedReason ? (
                    <span>停止: {company.suspendedReason}</span>
                  ) : null}
                </div>
              </AdminCard>
            </button>
          ))}
        </div>
      </AdminSection>
    </>
  );
}
