import { Component, useEffect, type ReactNode } from 'react';
import { useApp } from './context';
import { href, navigate, useRoute, type Route } from './router';
import { AddSong, handOverFile } from './screens/AddSong';
import { Library } from './screens/Library';
import { Lyrics } from './screens/Lyrics';
import { Player } from './screens/Player';
import { Process } from './screens/Process';
import { Settings } from './screens/Settings';
import { Check } from './screens/Check';
import { Edit } from './screens/Edit';

class ErrorBoundary extends Component<{ message: (e: string) => string; children: ReactNode }, { error?: Error }> {
  override state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    return this.state.error ? (
      <p className="error" role="alert">
        {this.props.message(this.state.error.message)}
      </p>
    ) : (
      this.props.children
    );
  }
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'library':
      return <Library />;
    case 'add':
      return <AddSong />;
    case 'process':
      return <Process id={route.id} />;
    case 'player':
      return <Player id={route.id} />;
    case 'lyrics':
      return <Lyrics id={route.id} />;
    case 'settings':
      return <Settings />;
    case 'check':
      return <Check id={route.id} />;
    case 'edit':
      return <Edit id={route.id} />;
  }
}

export function App() {
  const { t } = useApp();
  const route = useRoute();

  // A song file dropped anywhere opens the Add song screen with it.
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      e.preventDefault();
      handOverFile(file);
      if (location.hash !== href({ name: 'add' })) navigate({ name: 'add' });
      else window.dispatchEvent(new Event('canta:file'));
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const tab = (name: Route['name'], label: string) => (
    <a href={href({ name } as Route)} aria-current={route.name === name ? 'page' : undefined}>
      {label}
    </a>
  );

  return (
    <>
      <header className="topbar">
        <a className="brand" href={href({ name: 'library' })}>
          Canta
        </a>
        <nav aria-label={t('nav.main')}>
          {tab('library', t('nav.library'))}
          {tab('add', t('nav.add'))}
          {tab('settings', t('nav.settings'))}
        </nav>
      </header>
      <main id="main">
        <ErrorBoundary key={location.hash} message={(error) => t('app.error', { error })}>
          <Screen route={route} />
        </ErrorBoundary>
      </main>
      <footer className="footer muted small">{t('app.privacy')}</footer>
    </>
  );
}
