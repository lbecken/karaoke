import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { EnvInfo } from '../metrics/env';
import { chooseTier, type TierChoice, type TierSetting } from '../core/tiers';
import { detectLang, formatBytes, translate, type Key, type Lang } from './i18n';

export interface Settings {
  lang?: Lang;
  tier: TierSetting;
  /** Lyrics-check speech model: 'auto' (or unset) or a models.json id (core/transcriber.ts). */
  transcriber?: string;
  /** Lyrics timing offset in ms (Bluetooth speaker delay); positive = lyrics later. */
  offsetMs?: number;
}

const SETTINGS_KEY = 'canta-settings';

function loadSettings(): Settings {
  try {
    return { tier: 'auto', ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return { tier: 'auto' };
  }
}

interface AppContextValue {
  env: EnvInfo;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  lang: Lang;
  t: (key: Key, vars?: Record<string, string | number>) => string;
  bytes: (n: number) => string;
  tier: TierChoice;
}

const Ctx = createContext<AppContextValue | null>(null);

export function AppProvider({ env, children }: { env: EnvInfo; children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((previous) => {
      const next = { ...previous, ...patch };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        /* private mode: settings last for this visit only */
      }
      return next;
    });
  }, []);
  const lang = settings.lang ?? detectLang();
  const value = useMemo<AppContextValue>(
    () => ({
      env,
      settings,
      updateSettings,
      lang,
      t: (key, vars) => translate(lang, key, vars),
      bytes: (n) => formatBytes(n, lang),
      tier: chooseTier(env, settings.tier),
    }),
    [env, settings, updateSettings, lang],
  );
  document.documentElement.lang = lang;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppContextValue {
  const value = useContext(Ctx);
  if (!value) throw new Error('useApp outside AppProvider');
  return value;
}
