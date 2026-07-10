const ROUTE_CHANGE_EVENT = 'agent-studio-prototype:route-change';

export const ROUTES = Object.freeze({
  agents: '/',
  configureAgent: (agentId) => `/agents/${encodeURIComponent(agentId)}/configure`,
});

function normalizePathname(pathname) {
  if (!pathname || pathname === '/') {
    return '/';
  }

  const withLeadingSlash = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return withLeadingSlash.replace(/\/+$/, '') || '/';
}

export function matchRoute(pathname = window.location.pathname) {
  const normalizedPathname = normalizePathname(pathname);

  if (normalizedPathname === ROUTES.agents) {
    return Object.freeze({ name: 'agents', pathname: ROUTES.agents });
  }

  const match = normalizedPathname.match(/^\/agents\/([^/]+)\/configure$/);
  if (match) {
    try {
      return Object.freeze({
        name: 'agent-config',
        pathname: normalizedPathname,
        agentId: decodeURIComponent(match[1]),
      });
    } catch {
      // A malformed encoded identifier is treated as an unknown route.
    }
  }

  return Object.freeze({ name: 'not-found', pathname: normalizedPathname });
}

function announceRouteChange() {
  window.dispatchEvent(new Event(ROUTE_CHANGE_EVENT));
}

export function navigate(pathname) {
  const normalizedPathname = normalizePathname(pathname);
  const currentPathname = normalizePathname(window.location.pathname);

  if (
    normalizedPathname === currentPathname &&
    !window.location.search &&
    !window.location.hash
  ) {
    return;
  }

  window.history.pushState(null, '', normalizedPathname);
  announceRouteChange();
}

export function subscribeToRouteChanges(listener) {
  const handleRouteChange = () => listener(matchRoute());

  window.addEventListener('popstate', handleRouteChange);
  window.addEventListener(ROUTE_CHANGE_EVENT, handleRouteChange);

  return () => {
    window.removeEventListener('popstate', handleRouteChange);
    window.removeEventListener(ROUTE_CHANGE_EVENT, handleRouteChange);
  };
}
