import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  adminCompanyEditFormSchema,
  adminNewCompanyFormSchema,
  type AdminCompanyEditForm,
  type AdminNewCompanyForm,
} from '../../../admin/companyTypes';
import {
  createInitialAdminCompanyEditForm,
  createInitialAdminNewCompanyForm,
} from './adminCompanyForms';

export const useAdminNewCompanyForm = () =>
  useForm<AdminNewCompanyForm>({
    resolver: zodResolver(adminNewCompanyFormSchema),
    defaultValues: createInitialAdminNewCompanyForm(),
  });

export const useAdminCompanyEditForm = () =>
  useForm<AdminCompanyEditForm>({
    resolver: zodResolver(adminCompanyEditFormSchema),
    defaultValues: createInitialAdminCompanyEditForm(),
  });
