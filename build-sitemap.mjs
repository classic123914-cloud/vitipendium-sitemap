import { copyFile, mkdir, readdir, rename, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const origin = 'https://www.vitipendium.de';
const api = origin + '/api.php';
const userAgent = 'VitipendiumSitemap/2.0 (+https://github.com/classic123914-cloud/vitipendium-sitemap)';
const output = new URL('./public/', import.meta.url);
const retryableStatus = new Set([408, 429, 500, 502, 503, 504]);
const retryableApiErrors = new Set(['maxlag', 'ratelimited', 'readonly']);
const maxBytes = 50 * 1024 * 1024;

function retryDelay(response, attempt) {
    const raw = response?.headers.get('retry-after');
    if (!raw) return 2000 * 2 ** attempt;
    const milliseconds = /^\d+$/.test(raw.trim())
        ? Number(raw.trim()) * 1000 : Date.parse(raw) - Date.now();
    return Number.isFinite(milliseconds) ? Math.max(1000, milliseconds) : 2000 * 2 ** attempt;
}

function details(response) {
    const headers = {};
    for (const name of ['content-type', 'server', 'via', 'retry-after', 'x-request-id', 'cf-ray', 'x-cache']) {
        const value = response.headers.get(name);
        if (value) headers[name] = value.slice(0, 200);
    }
    return JSON.stringify(headers);
}

export function createQuery({fetchImpl = fetch, sleep = delay, logger = console, attempts = 3} = {}) {
    return async function query(parameters) {
        const url = new URL(api);
        url.search = new URLSearchParams({action: 'query', format: 'json', maxlag: '5', ...parameters});
        for (let attempt = 0; attempt < attempts; attempt++) {
            let response;
            let failure;
            let transient = false;
            try {
                response = await fetchImpl(url, {
                    headers: {'User-Agent': userAgent, 'Accept': 'application/json'},
                    redirect: 'manual',
                    signal: AbortSignal.timeout(30000)
                });
            } catch (error) {
                failure = new Error('Wiki API: network/timeout ' + (error.cause?.code ?? error.name));
                transient = true;
            }
            if (response) {
                logger.log(new Date().toISOString() + ' GET ' + url.href + ' -> HTTP ' +
                    response.status + ' ' + details(response));
                if (!response.ok) {
                    const hint = response.status === 403
                        ? ' (Zugriff verweigert; Webserver-/Sicherheitsprotokoll prüfen, keine Umgehung)'
                        : response.status >= 300 && response.status < 400
                        ? ' (unerwartete Weiterleitung; kanonischen API-Endpunkt prüfen)' : '';
                    failure = new Error('Wiki API: HTTP ' + response.status + hint);
                    transient = retryableStatus.has(response.status);
                    await response.body?.cancel().catch(() => {});
                } else {
                    if (!/\bjson\b/i.test(response.headers.get('content-type') ?? '')) {
                        await response.body?.cancel().catch(() => {});
                        throw new Error('Wiki API: HTTP 200 without JSON; possible error or challenge page');
                    }
                    let data;
                    try { data = await response.json(); }
                    catch (error) { throw new Error('Wiki API: invalid or incomplete JSON', {cause: error}); }
                    if (data.error) {
                        failure = new Error('Wiki API: ' + data.error.code);
                        transient = retryableApiErrors.has(data.error.code);
                    } else {
                        if (!data.query || typeof data.query !== 'object') throw new Error('Wiki API: query missing');
                        return data;
                    }
                }
            }
            if (!transient || attempt + 1 >= attempts) throw failure;
            const wait = retryDelay(response, attempt);
            if (wait > 60000) throw new Error(failure.message + '; Retry-After exceeds 60 s; stop for this run');
            logger.warn(failure.message + '; retry in ' + wait + ' ms (' + (attempt + 2) + '/' + attempts + ')');
            await sleep(wait);
        }
        throw new Error('Wiki API: retry limit reached');
    };
}

export function canonicalUrl(page) {
    const url = new URL(page.canonicalurl);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash ||
        /^\/index\.php(?:\/|$)/i.test(url.pathname)) {
        throw new Error('Unexpected canonical URL for ' + page.title);
    }
    // A mistakenly imported external link is not a useful encyclopedia page.
    if (/^\/https?:\/\//i.test(decodeURIComponent(url.pathname))) return null;
    return url.href;
}

export async function collectUrls(query, {sleep = delay, logger = console} = {}) {
    const site = await query({meta: 'siteinfo', siprop: 'namespaces'});
    const portal = Object.values(site.query.namespaces ?? {}).find(ns => ns.canonical === 'Portal');
    if (!portal || !Number.isInteger(portal.id) || portal.id === 0) throw new Error('Portal namespace not found');
    const urls = new Set();
    const counts = {};
    const skipped = {noindex: 0, redirect: 0, malformed: 0};
    for (const namespace of [0, portal.id]) {
        let continuation = {};
        let count = 0;
        const seen = new Set();
        do {
            await sleep(500);
            const result = await query({
                generator: 'allpages', gapnamespace: namespace, gaplimit: '250',
                gapfilterredir: 'nonredirects', prop: 'info|pageprops', inprop: 'url',
                ppprop: 'noindex', ...continuation
            });
            if (!result.query.pages || typeof result.query.pages !== 'object') {
                throw new Error('Wiki API: page list missing in namespace ' + namespace);
            }
            for (const page of Object.values(result.query.pages)) {
                if (Object.hasOwn(page, 'missing') || Object.hasOwn(page, 'invalid') || page.ns !== namespace)
                    throw new Error('Unexpected page in namespace ' + namespace + ': ' + page.title);
                if (Object.hasOwn(page, 'redirect')) { skipped.redirect++; continue; }
                if (Object.hasOwn(page.pageprops ?? {}, 'noindex')) { skipped.noindex++; continue; }
                const url = canonicalUrl(page);
                if (url === null) {
                    skipped.malformed++;
                    logger.warn('Excluded malformed external-link title: ' + JSON.stringify(page.title));
                    continue;
                }
                if (!urls.has(url)) { urls.add(url); count++; }
                if (urls.size > 50000) throw new Error('Sitemap exceeds 50,000 URLs');
            }
            continuation = result.continue;
            if (continuation) {
                if (typeof continuation !== 'object' || !Object.keys(continuation).length ||
                    Object.keys(continuation).some(k => k !== 'continue' && !k.endsWith('continue'))) {
                    throw new Error('Invalid API continuation');
                }
                const key = JSON.stringify(Object.entries(continuation).sort());
                if (seen.has(key)) throw new Error('Repeated API continuation in namespace ' + namespace);
                seen.add(key);
                if (seen.size > 1000) throw new Error('Excessive API continuation');
            }
        } while (continuation);
        if (!count) throw new Error('No URLs in namespace ' + namespace);
        counts[namespace] = count;
        logger.log('Namespace ' + namespace + ': ' + count + ' canonical URLs');
    }
    return {urls, counts, skipped};
}

export function makeXml(urls) {
    if (!urls.size || urls.size > 50000) throw new Error('Invalid sitemap URL count');
    const entries = [...urls].sort().map(url => '  <url><loc>' +
        url.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
           .replaceAll('"', '&quot;').replaceAll("'", '&apos;') + '</loc></url>');
    const xml = ['<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...entries, '</urlset>', ''].join('\n');
    if (Buffer.byteLength(xml) > maxBytes) throw new Error('Sitemap exceeds 50 MiB');
    return xml;
}

async function main() {
    const {urls, counts, skipped} = await collectUrls(createQuery());
    const xml = makeXml(urls);
    const status = {generatedAt: new Date().toISOString(), urlCount: urls.size, namespaces: counts, skipped};
    await mkdir(output, {recursive: true});
    await writeFile(new URL('sitemap.xml.tmp', output), xml);
    await writeFile(new URL('status.json', output), JSON.stringify(status, null, 2) + '\n');
    await writeFile(new URL('index.html', output),
        '<!doctype html><html lang="de"><meta charset="utf-8"><meta name="robots" content="noindex"><title>Vitipendium-Sitemap</title><p><a href="sitemap.xml">XML-Sitemap für Vitipendium</a></p><p><a href="status.json">Letzter erfolgreicher Build</a></p></html>\n');
    const verification = new URL('./verification/', import.meta.url);
    const files = await readdir(verification).catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return [];
    });
    for (const name of files) {
        if (/^google[a-f0-9]+\.html$/.test(name)) await copyFile(new URL(name, verification), new URL(name, output));
    }
    await rename(new URL('sitemap.xml.tmp', output), new URL('sitemap.xml', output));
    console.log(JSON.stringify(status));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    main().catch(error => {
        console.error('Sitemap build failed: ' + error.message);
        process.exitCode = 1;
    });
}
