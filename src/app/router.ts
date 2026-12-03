import { useEffect, useState } from 'react';

export type Route =
  | { name: 'library' }
  | { name: 'add' }
  | { name: 'process'; id: string }
  | { name: 'player'; id: string }
  | { name: 'lyrics'; id: string }
  | { name: 'settings' }
  | { name: 'check'; id: string }
  | { name: 'edit'; id: string };

export function parseHash(hash: string): Route {
  const [, a, b] = hash.replace(/^#/, '').split('/');
  if (a === 'add') return { name: 'add' };
  if (a === 'settings') return { name: 'settings' };
  if (a === 'process' && b) return { name: 'process', id: decodeURIComponent(b) };
  if (a === 'song' && b) return { name: 'player', id: decodeURIComponent(b) };
  if (a === 'lyrics' && b) return { name: 'lyrics', id: decodeURIComponent(b) };
  if (a === 'check' && b) return { name: 'check', id: decodeURIComponent(b) };
  if (a === 'edit' && b) return { name: 'edit', id: decodeURIComponent(b) };
  return { name: 'library' };
}

export function href(route: Route): string {
  switch (route.name) {
    case 'library':
      return '#/';
    case 'add':
      return '#/add';
    case 'settings':
      return '#/settings';
    case 'process':
      return `#/process/${encodeURIComponent(route.id)}`;
    case 'player':
      return `#/song/${encodeURIComponent(route.id)}`;
    case 'lyrics':
      return `#/lyrics/${encodeURIComponent(route.id)}`;
    case 'check':
      return `#/check/${encodeURIComponent(route.id)}`;
    case 'edit':
      return `#/edit/${encodeURIComponent(route.id)}`;
  }
}

export function navigate(route: Route): void {
  location.hash = href(route);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
