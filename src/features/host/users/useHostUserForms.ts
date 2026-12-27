import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  hostUserCreateFormSchema,
  hostUserEditFormSchema,
  type HostUserCreateFormValues,
  type HostUserEditFormValues,
} from './hostUserForms';

export function useHostUserForms() {
  const create = useForm<HostUserCreateFormValues>({
    resolver: zodResolver(hostUserCreateFormSchema),
    defaultValues: { displayName: '', loginName: '', pin: '' },
  });
  const edit = useForm<HostUserEditFormValues>({
    resolver: zodResolver(hostUserEditFormSchema),
    defaultValues: { displayName: '', loginName: '', pin: '' },
  });
  return { create, edit };
}
