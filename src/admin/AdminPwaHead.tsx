'use client';

import { useEffect } from 'react';

export function AdminPwaHead({ title = 'TNA - admin' }: { title?: string }) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return null;
}
