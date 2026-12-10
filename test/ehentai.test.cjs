const assert = require('node:assert/strict');
const { test } = require('node:test');
const { plain, createSource: createHost } = require('./source-host.cjs');

const base = 'https://e-hentai.org';
const ex = 'https://exhentai.org';
const api = 'https://api.e-hentai.org/api.php';
const gid = '424242';
const galleryPath = `/g/${gid}/abcdef0123/`;
const id = `${base}${galleryPath}`;
const secondId = `${base}/g/434343/0123fedcba/`;
const exId = `${ex}${galleryPath}`;
const cover = 'https://covers.invalid/fixture.webp';
const firstImage = 'https://node-a.invalid/2.webp?ticket=demo&size=full';
const backupImage = 'https://node-b.invalid/2.webp?ticket=other';
const imageKeys = ['a001bcdef1', 'b002bcdef2', 'c003bcdef3'];
const showkey = 'ab0123cd45';
const reloadKey = 's-key';
const keyword = '示例 + & #/?';
const createSource = respond => createHost('ehentai.js', respond);
const escapeAttribute = value => value.replace(/&/g, '&amp;');
const pagePath = index => `/s/${imageKeys[index]}/${gid}-${index + 1}`;
const thumbnail = index => `https://covers.invalid/thumb-${index + 1}.webp`;
const preview = (...indexes) => `<div id="gdt">${indexes.map(index =>
    `<a href="${pagePath(index)}"><img src="${thumbnail(index)}"></a>`).join('')}</div>`;
const gallery = (extra = preview(0, 1, 2)) => `<h1 id="gn">Synthetic &amp; Sample</h1>
    <h1 id="gj">架空のギャラリー</h1>
    <div id="gd1"><div style="width:250px;background:transparent url(${cover}) 0 0 no-repeat"></div></div>
    <div id="gdd"><table><tbody><tr><td class="gdt1">Size:</td><td class="gdt2">19.94 MB</td></tr>
    <tr><td class="gdt1">Length:</td><td class="gdt2">3 pages</td></tr></tbody></table></div>
    <div id="taglist"><table><tbody>
    <tr><td>artist:</td><td><div><a id="ta_artist:foo">foo</a></div></td></tr>
    <tr><td>character:</td><td><div><a id="ta_character:other_sample">other &amp; sample</a></div></td></tr>
    </tbody></table></div>${extra}`;
const card = (href, title) => `<tr><td class="gl1c"><a href="${href}"><img src="${cover}"></a></td>
    <td class="gl3c"><a href="${href}"><div class="glink">${title}</div></a></td></tr>`;
const listings = (href, title, next) => `<table class="itg gltc"><tbody>${card(href, title)}</tbody></table>
    ${next ? `<a id="dnext" href="${escapeAttribute(next)}">Next</a>` : '<span id="dnext">Next</span>'}`;
const comics = result => plain(result.comics.map(({ id, title }) => ({ id, title })));
const img = (url, key) => `<img id="img" src="${escapeAttribute(url)}"${key ? ` onerror="nl('${key}')"` : ''}>`;
const pageRequest = `${base}${pagePath(1)}`;
const reloadRequest = key => `${pageRequest}?nl=${key}`;

function normalReader({ response = JSON.stringify({ i3: img(firstImage, reloadKey) }), reload, pages } = {}) {
    return createSource((url, request) => {
        if (request.url === id) return pages ? gallery(pages[0]) : gallery();
        if (pages && request.url === `${id}?p=1`) return gallery(pages[1]);
        if (request.url === `${base}${pagePath(0)}`) return `<script>var showkey="${showkey}";</script>`;
        if (request.url === api) return response;
        if (url.searchParams.has('nl') && reload !== undefined) return reload;
        assert.fail(`Unexpected reader request: ${request.method || 'GET'} ${url}`);
    });
}

const openSecondImage = source => source.comic.onImageLoad('1', id, null);

function assertShowpage(requests) {
    assert.deepEqual(requests.slice(0, 3).map(request => [request.method || 'GET', request.url]), [
        ['GET', id], ['GET', `${base}${pagePath(0)}`], ['POST', api],
    ]);
    const post = requests[2];
    assert.match(post.headers['Content-Type'], /^application\/json\b/i);
    assert.equal(typeof post.data, 'string');
    assert.deepEqual(JSON.parse(post.data), { method: 'showpage', gid, page: 2, imgkey: imageKeys[1], showkey, nl: null });
}

function assertSingleReload(requests, key = reloadKey) {
    assert.equal(requests.length, 4);
    assert.equal(requests[3].method || 'GET', 'GET');
    assert.equal(requests[3].url, reloadRequest(key));
    assert.equal(requests[3].headers['cache-time'], 'no');
}

test('installation and links preserve the source key and absolute gallery IDs on both domains', () => {
    const { source, requests } = createSource();
    assert.deepEqual([source.key, source.minAppVersion, source.version], ['ehentai', '1.18.5', '1.2.1']);
    const { linkToId } = source.comic.link;
    assert.equal(linkToId(`${id}?p=2#thumbnail`), id);
    assert.equal(linkToId(exId), exId);
    for (const url of [`https://e-hentai.org.example.invalid${galleryPath}`, `${base}/g/no-number/abcdef0123/`,
        `${ex}/g/${gid}/token/`, `${base}${pagePath(0)}`, `${id}more`]) {
        assert.equal(linkToId(url), null);
    }
    assert.equal(requests.length, 0);
});

test('latest and popular use the exploration callbacks and preserve the gallery domains', async () => {
    const cursor = `${base}/?next=434343`;
    const { source, requests, documents } = createSource((url, request) => {
        switch (request.url) {
            case `${base}/`: return listings(`${id}?p=2#thumb`, 'Synthetic &amp; Latest', cursor);
            case cursor: return listings(secondId, 'Synthetic Next');
            case `${base}/popular`: return listings(exId, 'Synthetic Popular');
            default: assert.fail(`Unexpected exploration URL: ${url}`);
        }
    });
    const latest = await source.explore[0].loadNext(null);
    assert.deepEqual(comics(latest), [{ id, title: 'Synthetic & Latest' }]);
    assert.equal(latest.next, cursor);
    const next = await source.explore[0].loadNext(latest.next);
    assert.deepEqual(comics(next), [{ id: secondId, title: 'Synthetic Next' }]);
    assert.equal(next.next, null);
    const popular = await source.explore[1].loadNext(null);
    assert.deepEqual(comics(popular), [{ id: exId, title: 'Synthetic Popular' }]);
    assert.equal(popular.next, null);
    assert.deepEqual(requests.map(r => r.url), [`${base}/`, cursor, `${base}/popular`]);
    assert.equal(documents.size, 0);
});

test('keyword search encodes query data, follows the advertised cursor, and returns genuine emptiness', async () => {
    const cursor = `${base}/?f_search=${encodeURIComponent(keyword)}&next=434343`;
    const { source, requests, documents } = createSource(url => {
        assert.equal(url.origin, base);
        assert.equal(url.pathname, '/');
        switch (url.searchParams.get('f_search')) {
            case keyword: return url.searchParams.has('next') ? listings(secondId, 'Second Result') : listings(id, 'First Result', cursor);
            case 'no hits': return '<div id="dms">No hits found</div>';
            default: assert.fail(`Unexpected search URL: ${url}`);
        }
    });
    const search = (query, next = null) => source.search.loadNext(query, [], next);
    const first = await search(keyword);
    assert.deepEqual(comics(first), [{ id, title: 'First Result' }]);
    assert.equal(first.next, cursor);
    const second = await search(keyword, first.next);
    assert.deepEqual(comics(second), [{ id: secondId, title: 'Second Result' }]);
    assert.equal(second.next, null);
    assert.deepEqual(plain(await search('no hits')), { comics: [], next: null });
    assert.equal(requests.length, 3);
    assert.equal(requests[1].url, cursor);
    assert.equal(documents.size, 0);
});

test('search treats an unrecognized response and HTTP denial differently from an empty result', async () => {
    for (const [response, error] of [
        ['<h1>Unexpected layout</h1>', /gallery list/i],
        [{ status: 403, body: '<div id="dms">No hits found</div>' }, /403/],
    ]) {
        const { source, requests, documents } = createSource(() => response);
        await assert.rejects(source.search.loadNext(keyword, [], null), error);
        assert.equal(requests.length, 1);
        assert.equal(documents.size, 0);
    }
});

test('detail reads the titles, styled cover, and visible namespaced tags; reading keys stay zero-based', async () => {
    const { source, requests, documents } = createSource((_url, request) => {
        assert.equal(request.url, exId);
        return gallery();
    });
    const { title, subtitle, cover: galleryCover, chapters, tags, url, maxPage } = await source.comic.loadInfo(exId);
    assert.deepEqual(plain({ title, subtitle, cover: galleryCover, chapters, tags, url, maxPage }), {
        title: 'Synthetic & Sample', subtitle: '架空のギャラリー', cover, chapters: null,
        tags: { artist: ['foo'], character: ['other & sample'] }, url: exId, maxPage: 3,
    });
    assert.deepEqual(plain(await source.comic.loadEp(exId, null)), { images: ['0', '1', '2'] });
    assert.deepEqual(plain(await source.comic.loadEp(exId, null)), { images: ['0', '1', '2'] });
    assert.ok(requests.length > 0);
    assert.ok(requests.every(request => request.url === exId));
    assert.equal(documents.size, 0);
});

test('thumbnail page zero uses the comic ID without a query and follows the next gallery page', async () => {
    const pages = `<table class="ptb"><tbody><tr><td class="ptds"><a href="${id}">1</a></td>
        <td><a href="${id}?p=1">2</a></td><td><a href="${id}?p=1">&gt;</a></td></tr></tbody></table>`;
    const { source, requests, documents } = createSource((_url, request) => {
        if (request.url === id) return gallery(`${pages}${preview(0, 1)}`);
        if (request.url === `${id}?p=1`) return gallery(preview(2));
        assert.fail(`Unexpected thumbnail request: ${request.url}`);
    });
    const first = await source.comic.loadThumbnails(id, null);
    assert.deepEqual(plain(first.thumbnails), [thumbnail(0), thumbnail(1)]);
    assert.deepEqual(plain(first.urls), [`${base}${pagePath(0)}`, `${base}${pagePath(1)}`]);
    assert.equal(first.next, '1');
    const second = await source.comic.loadThumbnails(id, first.next);
    assert.deepEqual(plain(second.thumbnails), [thumbnail(2)]);
    assert.deepEqual(plain(second.urls), [`${base}${pagePath(2)}`]);
    assert.equal(second.next, null);
    assert.deepEqual(requests.map(request => request.url), [id, `${id}?p=1`]);
    assert.equal(documents.size, 0);
});

test('normal reading prepares showpage and defers one uncached, target-page reload until download fails', async () => {
    const { source, requests, documents } = normalReader({ reload: img(backupImage, 'another-key') });
    const config = await openSecondImage(source);
    assert.equal(config.url, firstImage);
    assert.equal(config.headers.referer, base);
    assert.equal(typeof config.onLoadFailed, 'function');
    assertShowpage(requests);
    assert.equal(requests.length, 3);
    assert.equal(documents.size, 0);
    const fallback = await config.onLoadFailed();
    assert.equal(fallback.url, backupImage);
    assert.equal(fallback.headers.referer, base);
    assert.equal(fallback.onLoadFailed, undefined);
    assertSingleReload(requests);
    assert.equal(documents.size, 0);
});

test('reader resolves a later thumbnail page and sends its one-based page number and image key', async () => {
    const { source, requests, documents } = normalReader({ pages: [
        `${preview(0, 1)}<table class="ptb"><tbody><tr><td><a href="${id}?p=1">2</a></td></tr></tbody></table>`,
        preview(2),
    ] });
    const config = await source.comic.onImageLoad('2', id, null);
    assert.equal(config.url, firstImage);
    assert.deepEqual(requests.map(request => request.url), [id, `${base}${pagePath(0)}`, `${id}?p=1`, api]);
    assert.deepEqual(JSON.parse(requests[3].data), {
        method: 'showpage', gid, page: 3, imgkey: imageKeys[2], showkey, nl: null,
    });
    assert.equal(documents.size, 0);
});

test('the optional showpage reload anchor works when the image has no reload handler', async () => {
    const anchorKey = 'anchor-key';
    const response = JSON.stringify({ i3: img(firstImage),
        i6: `<a id="loadfail" href="#" onclick="return nl('${anchorKey}')">Reload</a>` });
    const { source, requests, documents } = normalReader({ response, reload: img(backupImage) });
    const config = await openSecondImage(source);
    assert.equal(config.url, firstImage);
    assert.equal(requests.length, 3);
    assert.equal((await config.onLoadFailed()).url, backupImage);
    assertSingleReload(requests, anchorKey);
    assert.equal(documents.size, 0);
});

test('a valid image without a reload key does not make a fallback request', async () => {
    const { source, requests, documents } = normalReader({ response: JSON.stringify({ i3: img(firstImage) }) });
    const config = await openSecondImage(source);
    assert.equal(config.url, firstImage);
    assert.equal(config.onLoadFailed, undefined);
    assertShowpage(requests);
    assert.equal(requests.length, 3);
    assert.equal(documents.size, 0);
});

test('a reload with the same authority, no real image, or HTTP failure gives up after one request', async t => {
    for (const [name, reload, error] of [
        ['same authority, different path', img('https://node-a.invalid/other.webp?ticket=changed')],
        ['no reader image', `<img src="${backupImage}">`, /image/i],
        ['HTTP error despite a reader image in the body', { status: 503, body: img(backupImage) }, /503/],
    ]) await t.test(name, async () => {
        const { source, requests, documents } = normalReader({ reload });
        const config = await openSecondImage(source);
        assert.equal(requests.length, 3);
        if (error) await assert.rejects(config.onLoadFailed(), error);
        else assert.equal(await config.onLoadFailed(), null);
        assertSingleReload(requests);
        assert.equal(documents.size, 0);
    });
});

test('initial showpage rejects missing images, limit placeholders, and HTTP errors without trying a reload', async t => {
    for (const [name, response, error] of [
        ['not a reader image', JSON.stringify({ i3: `<img src="${firstImage}">`, i6: `<a onclick="nl('${reloadKey}')">Reload</a>` }), /image/i],
        ['site image limit placeholder', JSON.stringify({ i3: img('https://node-a.invalid/img/509.gif', reloadKey) }), /limit/i],
        ['HTTP 503', { status: 503, body: JSON.stringify({ i3: img(firstImage, reloadKey) }) }, /503/],
    ]) await t.test(name, async () => {
        const { source, requests, documents } = normalReader({ response });
        await assert.rejects(openSecondImage(source), error);
        assertShowpage(requests);
        assert.equal(requests.length, 3);
        assert.equal(documents.size, 0);
    });
});

test('MPV dispatch uses imagelist keys and makes one second POST only after a token-backed failure', async t => {
    const mpvPath = `/mpv/${gid}/abcdef0123/`;
    const mpvkey = 'demo-mpv';
    const mpvToken = 'next-mpv';
    const preview = `<div id="gdt"><a href="${mpvPath}"><img src="${thumbnail(0)}"></a></div>`;
    const dispatch = { method: 'imagedispatch', gid, page: 2, imgkey: imageKeys[1], mpvkey, nl: null };
    for (const [name, token] of [['without a token', undefined], ['with a token', mpvToken]]) await t.test(name, async () => {
        const { source, requests, documents } = createSource((_url, request) => {
            if (request.url === id) return gallery(preview);
            if (request.url === `${base}${mpvPath}`) {
                return `<script>var mpvkey="${mpvkey}"; var imagelist=${JSON.stringify(imageKeys.map(k => ({ k })))};</script>`;
            }
            assert.equal(request.url, api);
            assert.equal(request.method, 'POST');
            assert.match(request.headers['Content-Type'], /^application\/json\b/i);
            const data = JSON.parse(request.data);
            if (data.nl === null) return JSON.stringify({ i: firstImage, s: token });
            assert.deepEqual(data, { ...dispatch, nl: mpvToken });
            return JSON.stringify({ i: backupImage, s: 'should-not-chain' });
        });
        const initial = await openSecondImage(source);
        assert.equal(initial.url, firstImage);
        assert.deepEqual(requests.map(r => r.url), [id, `${base}${mpvPath}`, api]);
        assert.deepEqual(JSON.parse(requests[2].data), dispatch);
        if (token) {
            const fallback = await initial.onLoadFailed();
            assert.equal(fallback.url, backupImage);
            assert.equal(fallback.onLoadFailed, undefined);
            assert.equal(requests.length, 4);
        } else {
            assert.equal(initial.onLoadFailed, undefined);
            assert.equal(requests.length, 3);
        }
        assert.equal(documents.size, 0);
    });
});
