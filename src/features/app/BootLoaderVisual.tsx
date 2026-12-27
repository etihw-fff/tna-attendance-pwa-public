// Shared static startup markup/styles: the production shell and Storybook use
// exactly the same boot presentation. No JavaScript startup timing is changed.
export const bootLoaderCss = `
#tna-boot-loader {
            position: fixed;
            top: 0;
            right: 0;
            left: 0;
            height: 100lvh;
            z-index: 1000;
            display: block;
            box-sizing: border-box;
            background: #0a0a0a;
            color: #fff;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            opacity: 1;
            pointer-events: none;
            overflow: hidden;
            transform: none;
            transition: opacity 260ms cubic-bezier(.22,1,.36,1);
            animation: none;
          }
          body[data-tna-app-ready="true"] #tna-boot-loader,
          body[data-tna-app-ready="removed"] #tna-boot-loader {
            opacity: 0;
          }
          body[data-tna-app-ready="removed"] #tna-boot-loader { display: none; }
          .tna-boot-card {
            position: absolute;
            bottom: 108px;
            left: 20px;
            display: block;
            box-sizing: border-box;
            width: min(calc(100% - 40px), 23rem);
            height: 150px;
            margin: 0;
            transform: none;
            transition: none;
            animation: tna-boot-fade-in 260ms ease-out both;
          }
          /* The static loader is already visible: never restart the card fade. */
          html[data-tna-arrived-from-launch="true"] .tna-boot-card {
            animation: none;
            opacity: 1;
          }
          .tna-boot-eyebrow {
            margin: 0 0 14px;
            height: 14px;
            color: rgba(255,255,255,.42);
            font-size: 10px;
            font-weight: 800;
            letter-spacing: .22em;
            line-height: 14px;
          }
          .tna-boot-title {
            margin: 0;
            height: 49px;
            font-size: 50px;
            font-weight: 800;
            letter-spacing: -.085em;
            line-height: 49px;
          }
          .tna-boot-panel {
            margin-top: 15px;
            display: flex;
            box-sizing: border-box;
            align-items: center;
            gap: 12px;
            width: 100%;
            height: 58px;
            border: 0;
            border-radius: 0 1.35rem 0 1.35rem;
            background: rgba(255,255,255,.075);
            padding: 0 16px;
          }
          .tna-boot-spinner {
            box-sizing: border-box;
            flex: 0 0 16px;
            width: 16px;
            height: 16px;
            border-radius: 999px;
            border: 2px solid rgba(255,255,255,.28);
            border-right-color: #fff;
            animation: tna-boot-spin .75s linear infinite;
            animation-delay: var(--tna-spinner-phase, 0ms);
          }
          .tna-boot-text {
            color: rgba(255,255,255,.68);
            font-size: 12px;
            font-weight: 700;
            letter-spacing: .08em;
            line-height: 16px;
          }
@keyframes tna-boot-spin { to { transform: rotate(360deg); } }
          @keyframes tna-boot-fade-in {
            from { opacity: 0; }
            to { opacity: 1; }
          }
          @media (prefers-reduced-motion: reduce) {
            .tna-boot-spinner, .tna-boot-card { animation: none; }
            #tna-boot-loader { transition: none; }
          }
`;

export function BootLoaderVisual({
  previewReady = false,
}: {
  previewReady?: boolean;
}) {
  return (
    <div
      id="tna-boot-loader"
      aria-live="polite"
      aria-label="起動中"
      style={previewReady ? { opacity: 0 } : undefined}
    >
      <div className="tna-boot-card">
        <p className="tna-boot-eyebrow">ATTENDANCE</p>
        <h1 className="tna-boot-title">TNA</h1>
        <div className="tna-boot-panel">
          <span className="tna-boot-spinner" aria-hidden="true" />
          <span className="tna-boot-text">起動中</span>
        </div>
      </div>
    </div>
  );
}
