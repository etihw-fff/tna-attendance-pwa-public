export type RecoveryCodeListProps = {
  codes: string[];
};

export function RecoveryCodeList({ codes }: RecoveryCodeListProps) {
  return (
    <div className="max-h-52 space-y-1 overflow-y-auto">
      {codes.map((code, index) => (
        <div key={code} className="flex min-w-0 items-center gap-2 py-2">
          <span className="w-5 shrink-0 text-right text-[0.625rem] font-semibold text-white/30">
            {index + 1}
          </span>
          <code className="min-w-0 flex-1 text-[0.75rem] font-semibold tracking-[0.035em] break-all text-white/75 select-text">
            {code}
          </code>
        </div>
      ))}
    </div>
  );
}
