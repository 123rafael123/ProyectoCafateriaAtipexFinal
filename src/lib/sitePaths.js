const base = import.meta.env.BASE_URL || '/';
export const publicDemo = import.meta.env.VITE_PUBLIC_DEMO === 'true';

export const sitePath = (path) => base + path.replace(/^\//, '');
export const assetPath = (path) => path?.startsWith('/assets/') ? sitePath(path) : path;
export function currentRoute() {
  const pathname = location.pathname.startsWith(base)
    ? '/' + location.pathname.slice(base.length)
    : location.pathname;
  return pathname.replace(/\/+$/, '') || '/';
}
