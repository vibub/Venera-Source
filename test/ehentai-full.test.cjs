const assert = require('node:assert/strict');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const { createSource } = require('./source-host.cjs');
const { load } = require('cheerio');
const { patchEhentai } = require('../build-ehentai-full.cjs');

// Synthetic anchor layout; does not embed or fetch the upstream script.
const fixture = String.raw`class Fixture {
    version = "1.2.0"
    minAppVersion = "1.5.3"
    url = "https://cdn.jsdelivr.net/gh/venera-app/venera-configs@main/ehentai.js"
    key = "ehentai"
    baseUrl = "https://reader.invalid"
    account = { login: 'original' }
    favorites = { load: 'original' }
    comic = {
        loadComments: 'original',
        archive: { download: 'original' },
        onImageLoad: async (image, comicId, epId, nl) => {
            let getImageFromApi = async (nl) => {
                if (image === 'mpv') {
                    return { url: 'https://mpv.invalid/image.webp', nl: 'mpv-key' }
                } else {
                    let json = fixtureResponse
                    let url = 'https://reader.invalid/s/example/2-1?existing=1#fragment'
                    let i6 = json.i6
                    return { url: 'unpatched', nl: i6 }
                }
            }
            let res = await getImageFromApi(nl)
            let onLoadFailed = null
            if(res.nl) {
                onLoadFailed = async () => this.comic.onImageLoad(image, comicId, epId, res.nl)
            }
            return { url: res.url, onLoadFailed }
        },
    }
}`;
const initial = 'https://node-a.invalid/img.webp?sig=1&x=2';
const imageHtml = `<img id="img" src="${initial.replace('&', '&amp;')}" onerror="nl('a-b')">`;

function reader(fixtureResponse, response) {
    const requests = [];
    const documents = new Set();
    const source = runInNewContext(patchEhentai(fixture) + '\nnew Fixture()', {
        fixtureResponse,
        Network: { get: async (...args) => { requests.push(args); return response; } },
        HtmlDocument: class {
            constructor(html) { this.$ = load(html); documents.add(this); }
            querySelector(selector) {
                assert.ok(documents.has(this));
                const attributes = this.$(selector).attr();
                return attributes ? { attributes } : null;
            }
            dispose() { assert.ok(documents.delete(this)); }
        },
    });
    const details = 'https://reader.invalid/g/2/a-token/';
    return { source, requests, documents, details, open: (image = '0') => source.comic.onImageLoad(image, details) };
}

test('full patch keeps account, favorites, comments, archive and MPV outside the normal-page patch', async () => {
    const { source, requests, open } = reader();
    assert.equal(source.version, '1.2.2');
    assert.equal(source.minAppVersion, '1.18.5');
    assert.equal(source.url, '');
    assert.equal(source.key, 'ehentai');
    assert.equal(source.account.login, 'original');
    assert.equal(source.favorites.load, 'original');
    assert.equal(source.comic.loadComments, 'original');
    assert.equal(source.comic.archive.download, 'original');
    const mpv = await open('mpv');
    assert.equal((await mpv.onLoadFailed()).url, mpv.url);
    assert.equal(requests.length, 0);
    assert.throws(() => patchEhentai(fixture.replace('1.2.0', '9.9.9')), /patch anchor/);
});

test('ordinary page resolves a replacement once and skips cached HTML', async () => {
    const url = 'https://node-b.invalid:4496/alternate.webp';
    const { open, requests, documents, details } = reader({ i3: imageHtml }, {
        status: 200,
        body: `<img src="${url}" id="img">`,
    });
    const original = await open();
    assert.equal(original.url, initial);
    assert.equal(requests.length, 0);
    const alternate = await original.onLoadFailed();
    assert.equal(alternate.url, url);
    assert.equal(alternate.onLoadFailed, undefined);
    assert.equal(alternate.headers.referer, 'https://reader.invalid');
    assert.equal(requests.length, 1);
    assert.equal(requests[0][0], 'https://reader.invalid/s/example/2-1?existing=1&nl=a-b');
    assert.equal(requests[0][1]['cache-time'], 'no');
    assert.equal(requests[0][1].referer, details);
    assert.equal(documents.size, 0);
});

test('optional key is not required; same node and unusable responses stop', async () => {
    const noKey = reader({ i3: '<img id="img" src="https://node-a.invalid/img.webp">' });
    assert.equal((await noKey.open()).onLoadFailed, null);
    const anchor = { i3: '<img id="img" src="https://node-a.invalid/img.webp">', i6: "<a onclick=\"nl('anchor')\">Reload</a>" };
    const same = reader(anchor, { status: 200, body: '<img id="img" src="https://NODE-A.invalid:443/new.webp">' });
    assert.equal(await (await same.open()).onLoadFailed(), null);
    assert.match(same.requests[0][0], /[&]nl=anchor$/);
    assert.equal(same.documents.size, 0);
    for (const [response, error] of [
        [{ status: 503, body: '' }, /503/],
        [{ status: 200, body: '<div>not a reader page</div>' }, /no usable image/],
        [{ status: 200, body: '<img id="img" src="https://node-b.invalid/509.gif">' }, /no usable image/],
    ]) {
        const broken = reader({ i3: imageHtml }, response);
        await assert.rejects((await broken.open()).onLoadFailed(), error);
        assert.equal(broken.requests.length, 1);
        assert.equal(broken.documents.size, 0);
    }
});

test('the online script exposes the original account, favorites, comments and archive callbacks', () => {
    const { source, requests, documents } = createSource('ehentai.js');
    for (const callback of [source.account.loginWithWebview.onLoginSuccess,
        source.account.loginWithCookies.validate, source.account.logout, source.favorites.loadFolders,
        source.favorites.addOrDelFavorite, source.favorites.loadNext, source.comic.loadComments,
        source.comic.sendComment, source.comic.voteComment, source.comic.archive.getArchives,
        source.comic.archive.getDownloadUrl]) {
        assert.equal(typeof callback, 'function');
    }
    assert.equal(requests.length, 0);
    assert.equal(documents.size, 0);
});

test('the online script reschedules the failed page only, without reloading gallery metadata', async () => {
    const id = 'https://e-hentai.org/g/424242/a123456789/';
    const first = 'https://e-hentai.org/s/a123456789/424242-1';
    const page = 'https://e-hentai.org/s/b123456789/424242-2';
    const next = 'https://node-b.invalid/img.webp';
    const { source, requests, documents } = createSource('ehentai.js', (_url, request) => {
        if (request.method === 'POST') {
            assert.equal(request.url, 'https://api.e-hentai.org/api.php');
            assert.equal(request.data.method, 'showpage');
            assert.equal(request.data.page, 2);
            assert.equal(request.data.imgkey, 'b123456789');
            return JSON.stringify({ i3: imageHtml });
        }
        assert.equal(request.url, `${page}?nl=a-b`);
        return `<img id="img" src="${next}">`;
    });
    source.loadSetting = key => source.settings[key].default;
    // Supply the baseline gallery metadata independently of the changed callback.
    source.comic.loadThumbnails = async () => ({ thumbnails: ['first', 'second'], urls: [first, page] });
    source.comic.getKey = async () => ({ showkey: 'synthetic' });
    const config = await source.comic.onImageLoad('1', id, null);
    assert.equal(config.url, initial);
    assert.equal(requests.length, 1);
    const alternate = await config.onLoadFailed();
    assert.equal(alternate.url, next);
    assert.equal(alternate.onLoadFailed, undefined);
    assert.equal(requests.length, 2);
    assert.equal(documents.size, 0);
});
