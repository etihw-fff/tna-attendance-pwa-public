'use client';

import { useState } from 'react';
import { copyTextToClipboard } from '../../utils/clipboard';

export const useCopyFeedback = () => {
  const [copyMessage, setCopyMessage] = useState('');
  const [copyFailed, setCopyFailed] = useState(false);

  const resetCopyFeedback = () => {
    setCopyMessage('');
    setCopyFailed(false);
  };

  const copyValue = async (value: string, label: string): Promise<void> => {
    resetCopyFeedback();
    try {
      await copyTextToClipboard(value);
      setCopyMessage(`${label}をコピーしました`);
    } catch {
      setCopyFailed(true);
      setCopyMessage(`${label}をコピーできませんでした`);
    }
  };

  return { copyMessage, copyFailed, copyValue, resetCopyFeedback };
};
