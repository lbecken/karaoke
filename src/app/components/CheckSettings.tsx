/** Settings for the lyrics check: speech model, and the stored corrections (export, delete). */

import { useEffect, useState } from 'react';
import { buildCorrectionsExport, exportFileName } from '../../check/export';
import { calibration, retrainCalibration } from '../../core/calibration';
import { allResolutions, clearResolutions, countResolutions } from '../../core/corrections';
import { autoTranscriber, availableTranscribers } from '../../core/transcriber';
import { modelById } from '../../models';
import { useCalibration } from '../check-hooks';
import { useApp } from '../context';

const MIN_SAMPLES = 30; // train() in check/calibrate.ts returns the prior below this

export function CheckSettings() {
  const { t, bytes, env, settings, updateSettings } = useApp();
  const cal = useCalibration();
  const [count, setCount] = useState<number>();
  const [message, setMessage] = useState<string>();
  const auto = modelById(autoTranscriber(env).modelId);

  useEffect(() => {
    void countResolutions()
      .then(setCount)
      .catch(() => setCount(0));
  }, [cal]);

  const exportAll = async () => {
    const records = await allResolutions();
    const data = buildCorrectionsExport(records, calibration.getSnapshot().model, { version: __APP_VERSION__, commit: __APP_COMMIT__ }, Date.now());
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName(Date.now());
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <>
      <div className="card">
        <label className="field">
          <span>{t('settings.transcriber')}</span>
          <select value={settings.transcriber ?? 'auto'} onChange={(e) => updateSettings({ transcriber: e.target.value })}>
            <option value="auto">{t('transcriber.auto', { current: `${auto.name} (${bytes(auto.bytes)})` })}</option>
            {availableTranscribers(env).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({bytes(m.bytes)})
              </option>
            ))}
          </select>
        </label>
        <p className="muted small">{t('settings.transcriberHelp')}</p>
      </div>

      <div className="card">
        <h2>{t('settings.corrections')}</h2>
        <p className="muted small">{t('settings.correctionsHelp')}</p>
        <p id="corrections-count">{t('settings.correctionsCount', { count: count ?? '…' })}</p>
        <p>{cal.model.samples > 0 ? t('settings.calibrationLearned', { count: cal.model.samples }) : t('settings.calibrationPrior', { needed: MIN_SAMPLES, count: cal.labelled })}</p>
        <div className="buttons">
          <button type="button" disabled={!count} onClick={() => void exportAll()}>
            {t('settings.exportCorrections')}
          </button>
          <button
            type="button"
            className="quiet"
            disabled={!count}
            onClick={async () => {
              if (!confirm(t('settings.deleteCorrectionsConfirm', { count: count ?? 0 }))) return;
              await clearResolutions();
              await retrainCalibration();
              setMessage(t('settings.correctionsDeleted'));
            }}
          >
            {t('settings.deleteCorrections')}
          </button>
        </div>
        {message && <p role="status">{message}</p>}
      </div>
    </>
  );
}
