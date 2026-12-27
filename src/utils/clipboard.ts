export async function copyTextToClipboard(value: string): Promise<void> {
  if (!value) throw new Error('コピーする内容がありません');

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Fall through to the DOM fallback below.
    }
  }

  if (typeof document === 'undefined' || !document.body) {
    throw new Error('この環境ではコピーできません');
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.setAttribute('aria-hidden', 'true');
  textarea.className = 'tna-clipboard-fallback';

  document.body.appendChild(textarea);
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    if (!document.execCommand('copy')) {
      throw new Error('コピーに失敗しました');
    }
  } finally {
    textarea.remove();
  }
}
