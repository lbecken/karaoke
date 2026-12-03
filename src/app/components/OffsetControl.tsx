import { useApp } from '../context';

const STEP = 50;
const LIMIT = 2000;

/** Global lyrics offset (ms), for speakers that delay the sound. Positive = lyrics later. */
export function OffsetControl({ compact = false }: { compact?: boolean }) {
  const { t, settings, updateSettings } = useApp();
  const value = settings.offsetMs ?? 0;
  const set = (ms: number) => updateSettings({ offsetMs: Math.max(-LIMIT, Math.min(LIMIT, Math.round(ms))) });
  return (
    <div className={`offset${compact ? ' compact' : ''}`}>
      <span id="offset-label" className="offset-label">
        {t('offset.label')}
      </span>
      <button type="button" onClick={() => set(value - STEP)} aria-label={t('offset.earlier')} title={t('offset.earlier')}>
        −{STEP}
      </button>
      <output className="offset-value" aria-labelledby="offset-label" aria-live="polite">
        {t('offset.value', { ms: value > 0 ? `+${value}` : value })}
      </output>
      <button type="button" onClick={() => set(value + STEP)} aria-label={t('offset.later')} title={t('offset.later')}>
        +{STEP}
      </button>
      {value !== 0 && (
        <button type="button" className="quiet" onClick={() => set(0)}>
          {t('offset.reset')}
        </button>
      )}
      {!compact && <p className="muted small offset-help">{t('offset.help')}</p>}
    </div>
  );
}
