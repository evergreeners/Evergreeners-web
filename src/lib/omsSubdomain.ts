export function isOmsSubdomainHost(hostname?: string): boolean {
    const host =
        hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
    return host === 'oms.evergreeners.dev' || host.startsWith('oms.');
}

export function isMainEvergreenersHost(hostname?: string): boolean {
    const host =
        hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
    return host === 'evergreeners.dev' || host === 'www.evergreeners.dev';
}

export function getOmsRoutePath(omsPath: string, hostname?: string): string {
    if (!isOmsSubdomainHost(hostname)) {
        return omsPath;
    }
    if (omsPath === '/oms' || omsPath === '/oms/') {
        return '/';
    }
    if (omsPath.startsWith('/oms/')) {
        return omsPath.slice(4);
    }
    return omsPath;
}

export function getMainSiteUrl(path = '/', hostname?: string): string {
    if (!isOmsSubdomainHost(hostname)) {
        return path;
    }
    const normalized = path.startsWith('/') ? path : `/${path}`;
    return `https://evergreeners.dev${normalized}`;
}
