import { useEffect, useState } from 'react';
import { storageUse } from '../../core/library';
import { autoTier, availableTiers, type TierSetting } from '../../core/tiers';
import { clearModelCache } from '../../lib/model-cache';
import { useApp } from '../context';
import { CheckSettings } from '../components/CheckSettings';
import { OffsetControl } from '../components/OffsetControl';
import { OfflineCard } from '../components/OfflineCard';
import { LANGS, type Key, type Lang } from '../i18n';
import { LANGUAGES, SONG_LANGUAGES } from '../../languages';

const LANG_NAMES: Record<Lang, string> = { en: 'English', 'pt-BR': 'Português (Brasil)' };

export function Settings() {
  const { t, bytes, env, settings, updateSettings, songLanguages } = useApp();
  const [storage, setStorage] = useState<{ usage?: number; quota?: number; persisted?: boolean }>({});
  const [message, setMessage] = useState<string>();
  useEffect(() => void storageUse().then(setStorage), []);
  const auto = autoTier(env);
  const yes = (b: boolean | undefined) => t(b ? 'settings.yes' : 'settings.no');

  return (
    <section aria-labelledby="settings-title">
      <h1 id="settings-title">{t('settings.title')}</h1>

      <div className="card">
        <label className="field">
          <span>{t('settings.language')}</span>
          <select value={settings.lang ?? ''} onChange={(e) => updateSettings({ lang: (e.target.value || undefined) as Lang | undefined })}>
            <option value="">{t('settings.languageAuto')}</option>
            {LANGS.map((l) => (
              <option key={l} value={l} lang={l}>
                {LANG_NAMES[l]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="card">
        <legend>{t('settings.songLanguages')}</legend>
        {SONG_LANGUAGES.map((code) => (
          <label key={code} className="check" lang={code}>
            <input
              type="checkbox"
              checked={songLanguages.includes(code)}
              disabled={songLanguages.length === 1 && songLanguages.includes(code)}
              onChange={(e) => updateSettings({ songLanguages: e.target.checked ? [...songLanguages, code] : songLanguages.filter((c) => c !== code) })}
            />{' '}
            {LANGUAGES[code].name}
          </label>
        ))}
        <p className="muted small">{t('settings.songLanguagesHelp')}</p>
      </fieldset>

      <div className="card">
        <label className="field">
          <span>{t('settings.processing')}</span>
          <select value={settings.tier} onChange={(e) => updateSettings({ tier: e.target.value as TierSetting })}>
            <option value="auto">{t('tier.auto', { current: t(`tier.${auto.tier}` as Key) })}</option>
            {availableTiers(env).map((tier) => (
              <option key={tier} value={tier}>
                {t(`tier.${tier}` as Key)}
              </option>
            ))}
          </select>
        </label>
        <p className="muted small">{t('settings.processingHelp')}</p>
      </div>

      <div className="card">
        <h2>{t('settings.device')}</h2>
        <dl className="facts">
          <dt>{t('settings.webgpu')}</dt>
          <dd>{yes(env.gpu.available && !env.gpu.isFallbackAdapter)}</dd>
          <dt>{t('settings.f16')}</dt>
          <dd>{yes(env.gpu.features?.includes('shader-f16'))}</dd>
          <dt>{t('settings.isolated')}</dt>
          <dd>{yes(env.crossOriginIsolated)}</dd>
        </dl>
      </div>

      <OfflineCard />

      <div className="card">
        <h2>{t('settings.storage')}</h2>
        {storage.usage !== undefined && storage.quota !== undefined && <p>{t('library.storage', { used: bytes(storage.usage), quota: bytes(storage.quota) })}</p>}
        <p>{t(storage.persisted ? 'settings.persisted' : 'settings.notPersisted')}</p>
        <div className="buttons">
          {!storage.persisted && (
            <button type="button" onClick={() => void navigator.storage?.persist?.().then(() => storageUse().then(setStorage))}>
              {t('settings.persist')}
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              if (!confirm(t('settings.deleteModelsConfirm'))) return;
              await clearModelCache();
              await caches.delete('transformers-cache').catch(() => false);
              setMessage(t('settings.modelsDeleted'));
              void storageUse().then(setStorage);
            }}
          >
            {t('settings.deleteModels')}
          </button>
        </div>
        {message && <p role="status">{message}</p>}
      </div>

      <div className="card">
        <OffsetControl />
      </div>

      <CheckSettings />

      <div className="card">
        <h2>{t('settings.about')}</h2>
        <p>
          Canta {__APP_VERSION__} ({__APP_COMMIT__}) · <a href="https://github.com/lbecken/karaoke">{t('settings.source')}</a> · <a href="./bench/">{t('settings.bench')}</a>
        </p>
        <p className="muted small">{t('app.privacy')}</p>
      </div>
    </section>
  );
}
