export type CopyFeedbackProps = {
  text: string;
  failed?: boolean;
};

export function CopyFeedback({ text, failed = false }: CopyFeedbackProps) {
  return (
    <div className="min-h-[1.2rem] px-1">
      <p
        role={text ? (failed ? 'alert' : 'status') : undefined}
        aria-live={text ? (failed ? 'assertive' : 'polite') : undefined}
        className={`text-[0.6875rem] leading-[1.5] tracking-[0.02em] transition-opacity duration-150 motion-reduce:transition-none ${text ? 'opacity-100' : 'opacity-0'} ${failed ? 'tna-text-danger' : 'text-white/45'}`}
      >
        {text || '\u00a0'}
      </p>
    </div>
  );
}
