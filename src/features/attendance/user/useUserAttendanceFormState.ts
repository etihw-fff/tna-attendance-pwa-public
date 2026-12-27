import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { NormalizedAttendanceRecord } from '../../../client/api/types';
import { todayISO } from '../../../utils/dateTime';
import {
  userAttendanceFormSchema,
  type UserAttendanceFormValues,
} from './attendanceForm';

export function useUserAttendanceFormState(
  records: NormalizedAttendanceRecord[],
) {
  const formRef = useRef<HTMLDivElement>(null);
  const initialDate = todayISO();
  const initialRecord = records.find((record) => record.date === initialDate);
  const form = useForm<UserAttendanceFormValues>({
    resolver: zodResolver(userAttendanceFormSchema),
    defaultValues: {
      date: initialDate,
      clockIn: initialRecord?.clockIn || '09:00',
      clockOut: initialRecord?.clockOut || '',
      breakMinutes: String(initialRecord?.breakMinutes ?? 0),
    },
  });
  const date = useWatch({ control: form.control, name: 'date' });
  const currentRecord = records.find((record) => record.date === date);
  const currentClockIn = currentRecord?.clockIn || '09:00';
  const currentClockOut = currentRecord?.clockOut || '';
  const currentBreakMinutes = String(currentRecord?.breakMinutes ?? 0);
  const { dirtyFields } = form.formState;
  const draftFieldsDirty = Boolean(
    dirtyFields.clockIn || dirtyFields.clockOut || dirtyFields.breakMinutes,
  );
  const reset = form.reset;
  const syncedDateRef = useRef(date);

  useEffect(() => {
    const dateChanged = syncedDateRef.current !== date;
    if (!dateChanged && draftFieldsDirty) return;
    reset({
      date,
      clockIn: currentClockIn,
      clockOut: currentClockOut,
      breakMinutes: currentBreakMinutes,
    });
    syncedDateRef.current = date;
  }, [
    currentBreakMinutes,
    currentClockIn,
    currentClockOut,
    date,
    draftFieldsDirty,
    reset,
  ]);

  return { formRef, form };
}
