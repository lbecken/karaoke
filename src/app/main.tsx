import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { recoverAfterStartup } from '../core/library';
import { retrainCalibration } from '../core/calibration';
import { getEnvInfo } from '../metrics/env';
import { App } from './App';
import { AppProvider } from './context';
import './app.css';

async function start(): Promise<void> {
  const root = createRoot(document.getElementById('root')!);
  // Before anything runs in this tab: stages still marked running were cut off by a reload/crash.
  const [env] = await Promise.all([getEnvInfo(), recoverAfterStartup().catch(() => 0)]);
  void retrainCalibration(); // lyrics-check classifier, from the stored decisions
  root.render(
    <StrictMode>
      <AppProvider env={env}>
        <App />
      </AppProvider>
    </StrictMode>,
  );
}

void start();
