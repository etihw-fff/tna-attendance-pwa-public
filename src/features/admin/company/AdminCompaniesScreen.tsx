'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AdminLayout,
  AdminPageHeader,
  AdminSection,
} from '../../../admin/AdminLayout';
import { HostBottomSheet } from '../../../components/HostBottomSheet';
import { FloatingSheetTrigger } from '../../../components/FloatingSheetTrigger';
import { CompactToolButton } from '../../../components/featureUi';
import { goAdmin } from '../../../admin/client';
import { labelTone } from '../../../constants';
import { adminCompaniesQueryOptions } from '../queries/adminCompaniesQuery';
import { adminSecurityQueryOptions } from '../queries/adminSecurityQuery';
import { adminOperationsQueryOptions } from '../queries/adminOperationsQuery';
import { AdminNewCompanyScreen } from './AdminNewCompanyScreen';
import { AdminCompaniesList } from './AdminCompaniesList';
import { AdminCompanyDetailScreen } from './AdminCompanyDetailScreen';

type CompanySheet =
  { kind: 'new' } | { kind: 'edit'; id: string; name: string };

export function AdminCompaniesScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const companiesQuery = useQuery(adminCompaniesQueryOptions());
  const [sheet, setSheet] = useState<CompanySheet | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [sheetInstance, setSheetInstance] = useState(0);

  useEffect(() => {
    if (!companiesQuery.isSuccess) return;
    router.prefetch('/admin/security');
    router.prefetch('/admin/operations');
  }, [companiesQuery.isSuccess, router]);

  const companies = companiesQuery.data ?? [];
  const isLoading = companiesQuery.isPending;
  const companyQueryError =
    companiesQuery.error instanceof Error
      ? companiesQuery.error.message
      : companiesQuery.error
        ? '会社一覧を取得できませんでした'
        : '';

  const openSheet = (next: CompanySheet) => {
    if (sheetOpen) return;
    setSheetInstance((current) => current + 1);
    setSheetBusy(false);
    setSheet(next);
    setSheetOpen(true);
  };
  const closeSheet = () => {
    if (!sheetBusy) setSheetOpen(false);
  };
  const completeSheet = () => {
    setSheetBusy(false);
    setSheetOpen(false);
  };

  const activeCompany =
    sheet?.kind === 'edit'
      ? companies.find((company) => company.id === sheet.id)
      : null;
  const sheetTitle =
    sheet?.kind === 'new'
      ? '会社を追加'
      : activeCompany?.name ||
        (sheet?.kind === 'edit' ? sheet.name : '会社を編集');

  return (
    <AdminLayout
      title="TNA - admin companies"
      contentInert={sheetOpen}
      floatingAction={
        <FloatingSheetTrigger
          role="admin"
          expanded={sheetOpen && sheet?.kind === 'new'}
          disabled={sheetOpen}
          onClick={() => openSheet({ kind: 'new' })}
        />
      }
      overlay={
        <HostBottomSheet
          open={sheetOpen}
          title={sheetTitle}
          onClose={closeSheet}
          dismissDisabled={sheetBusy}
          initialHeight={660}
        >
          {sheet?.kind === 'new' ? (
            <AdminNewCompanyScreen
              key={sheetInstance}
              inSheet
              onCreated={completeSheet}
              onBusyChange={setSheetBusy}
            />
          ) : sheet?.kind === 'edit' ? (
            <AdminCompanyDetailScreen
              key={`${sheet.id}-${sheetInstance}`}
              companyIdOverride={sheet.id}
              inSheet
              onDeleted={completeSheet}
              onBusyChange={setSheetBusy}
            />
          ) : null}
        </HostBottomSheet>
      }
    >
      <AdminSection>
        <AdminPageHeader
          eyebrow="COMPANIES"
          title="会社一覧"
          description="会社を選択して編集します。"
          icon="refresh"
          onIconClick={() => void companiesQuery.refetch()}
          iconLabel="会社一覧を再読み込み"
          iconLoading={companiesQuery.isFetching}
        />
      </AdminSection>

      <nav aria-label="Admin管理ツール" className="px-1">
        <p className={labelTone}>管理ツール</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <CompactToolButton
            title="セキュリティ管理"
            icon="key"
            onClick={() => {
              void queryClient.prefetchQuery(adminSecurityQueryOptions());
              goAdmin('/admin/security');
            }}
          />
          <CompactToolButton
            title="運用・復旧"
            icon="refresh"
            onClick={() => {
              void queryClient.prefetchQuery(adminOperationsQueryOptions());
              goAdmin('/admin/operations');
            }}
          />
        </div>
      </nav>

      <AdminCompaniesList
        companies={companies}
        isLoading={isLoading}
        isError={companiesQuery.isError}
        companyQueryError={companyQueryError}
        onSelect={(company) =>
          openSheet({ kind: 'edit', id: company.id, name: company.name })
        }
      />
    </AdminLayout>
  );
}
