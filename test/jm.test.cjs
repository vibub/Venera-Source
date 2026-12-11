const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createSource, plain } = require('./source-host.cjs');

const primary = 'https://www.cdntwice.org';
const secondary = 'https://www.cdnsha.org';
const photoHost = 'https://photos.example.invalid';
const altPhotoHost = 'https://alternate.example.invalid';
const comicId = '180001';
const epId = '250000';
const album = {
    name: 'Fixture album',
    description: 'Synthetic detail',
    author: ['Fixture author'],
    tags: ['Fixture tag'],
    likes: '12',
    addtime: 1700000000,
    series: [{ id: Number(epId), sort: 2, name: '  Second chapter  ' }, { id: 180002, sort: 1, name: ' ' }],
    related_list: [{ id: 180003, name: 'Another fixture' }],
};
const chapter = { images: ['02.jpg', '01.gif', '02.jpg'] };
const routes = [
    { path: `/album?id=${comicId}`, load: source => source.comic.loadInfo(`jm${comicId}`), data: album },
    { path: `/chapter?id=${epId}`, load: source => source.comic.loadEp(comicId, epId), data: chapter },
];
const json = inner => JSON.stringify({ data: JSON.stringify(inner) });
const requestedUrls = requests => requests.map(request => request.url);
const photoUrl = (id, filename) => `${photoHost}/media/photos/${id}/${filename}`;

function makeSource(respond, globals) {
    const harness = createSource('jm.js', respond, new Map(), globals);
    const { source } = harness;
    source.loadSetting = key => key === 'refreshDomainsOnStart' ? false : source.settings[key].default;
    source.getApiHeaders = () => ({});
    source.convertData = data => data;
    source.ensureImgUrl = async () => {};
    source.overwriteImgUrl(photoHost);
    return harness;
}

function assertLoaded(route, result) {
    if (route.data === album) {
        assert.equal(result.title, album.name);
        assert.equal(result.description, album.description);
        assert.equal(result.likesCount, 12);
        assert.deepEqual(plain(result.tags.Author), album.author);
        assert.deepEqual(plain([...result.chapters]), [['180002', '第1話'], [epId, 'Second chapter']]);
        assert.deepEqual(plain(result.recommend), [{
            id: '180003', title: 'Another fixture', subtitle: '',
            cover: `${photoHost}/media/albums/180003_3x4.jpg`, description: '',
        }]);
    } else {
        assert.deepEqual(plain(result), { images: chapter.images.map(filename => photoUrl(epId, filename)) });
    }
}

test('album details and chapter images load from the primary without retries', async () => {
    const { source, requests } = makeSource(url => json(routes.find(route => primary + route.path === url.href).data));
    for (const route of routes) assertLoaded(route, await route.load(source));
    assert.deepEqual(requestedUrls(requests), routes.map(route => primary + route.path));
});

test('album with missing related_list still supplies details and a default chapter', async () => {
    const { source, requests } = makeSource(() => json({ name: 'Single chapter fixture', addtime: 1700000000 }));
    const result = await source.comic.loadInfo(`jm${comicId}`);
    assert.equal(result.title, 'Single chapter fixture');
    assert.deepEqual(plain([...result.chapters]), [[comicId, '第1話']]);
    assert.deepEqual(plain(result.recommend), []);
    assert.deepEqual(requestedUrls(requests), [primary + routes[0].path]);
});

for (const route of routes) {
    const endpoint = route.path.split('?')[0];
    for (const [name, fail] of [
        ['HTTP 502', () => ({ status: 502, body: 'Bad gateway' })],
        ['a connection timeout', () => { throw new Error('Connection Timeout'); }],
        ['a TLS interruption', () => { throw new Error('RhttpConnectionException: tls handshake eof'); }],
    ]) {
        test(`${endpoint} retries ${name} on the next API host`, async () => {
            const { source, requests } = makeSource(url => url.origin === primary ? fail() : json(route.data));
            assertLoaded(route, await route.load(source));
            assert.deepEqual(requestedUrls(requests), [primary + route.path, secondary + route.path]);
        });
    }

    test(`${endpoint} stops after one retry when both API hosts return 5xx`, async () => {
        const { source, requests } = makeSource(() => ({ status: 502, body: 'Bad gateway' }));
        await assert.rejects(route.load(source), /502/);
        assert.deepEqual(requestedUrls(requests), [primary + route.path, secondary + route.path]);
    });

    for (const [name, fail, expected] of [
        ['HTTP 401', () => ({ status: 401, body: JSON.stringify({ errorMsg: '請先登入會員' }) }), /Login expired/],
        ['HTTP 404', () => ({ status: 404, body: 'Not found' }), /404/],
        ['cancellation', () => { throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' }); }, /cancel/i],
        ['an unrelated exception', () => { throw new Error('Fixture handler failed'); }, /Fixture handler failed/],
    ]) {
        test(`${endpoint} does not retry ${name}`, async () => {
            const { source, requests } = makeSource(url => url.origin === primary ? fail() : json(route.data));
            source.isLogged = true;
            await assert.rejects(route.load(source), expected);
            assert.deepEqual(requestedUrls(requests), [primary + route.path]);
        });
    }
}

for (const [imageEpId, scrambled] of [[epId, true], [comicId, false]]) {
    test(`photo failure uses the next shunt once for an ${scrambled ? 'image with descrambling' : 'unscrambled image'}`, async () => {
        const { source, requests } = makeSource(() => json({ img_host: altPhotoHost }));
        const image = photoUrl(imageEpId, '02.jpg');
        const initial = await source.comic.onImageLoad(image, comicId, imageEpId);
        assert.equal(typeof initial.onLoadFailed, 'function');
        assert.deepEqual(requestedUrls(requests), []);
        if (scrambled) {
            assert.equal(initial.headers['Sec-Fetch-Dest'], 'image');
            assert.match(initial.modifyImage, /\bconst num = 10\b/);
        }

        const alternate = await initial.onLoadFailed();
        assert.equal(alternate.url, `${altPhotoHost}/media/photos/${imageEpId}/02.jpg`);
        assert.deepEqual(alternate.headers && plain(alternate.headers), initial.headers && plain(initial.headers));
        assert.equal(alternate.modifyImage, initial.modifyImage);
        assert.equal(alternate.onLoadFailed, undefined);
        assert.deepEqual(requestedUrls(requests), [`${primary}/setting?app_img_shunt=2&express=`]);
    });
}

test('lazy domain discovery falls back on unreadable data and tolerates a short domain list', async () => {
    for (const [body, expectedHost] of [
        ['not json', 'https://www.cdnntr.cc'],
        [JSON.stringify({ Server: ['https://bad.example.invalid/'] }), 'https://www.cdnntr.cc'],
        [JSON.stringify({ Server: ['one.example.invalid'] }), 'https://one.example.invalid'],
    ]) {
        let discoveries = 0;
        const { source, requests } = makeSource(() => json(album), {
            fetch: async () => {
                discoveries++;
                return { status: 200, text: async () => body };
            },
        });
        source.loadSetting = key => key === 'apiDomain' ? '4' : source.settings[key].default;
        assert.equal(discoveries, 0);
        await Promise.all([source.comic.loadInfo(comicId), source.comic.loadInfo(comicId)]);
        assert.equal(discoveries, 1);
        assert.deepEqual(requestedUrls(requests), [expectedHost + routes[0].path, expectedHost + routes[0].path]);
    }
});

test('chapter uses the selected image stream and does not fail if stream lookup is unavailable', async () => {
    for (const fail of [false, true]) {
        const { source, requests } = createSource('jm.js', url => {
            if (url.pathname === '/chapter') return json(chapter);
            assert.equal(url.pathname, '/setting');
            assert.equal(url.searchParams.get('app_img_shunt'), '2');
            return fail ? { status: 502, body: 'Bad gateway' } : json({ img_host: altPhotoHost + '/' });
        });
        source.loadSetting = key => ({ refreshDomainsOnStart: false, imageStream: '2' })[key] ?? source.settings[key].default;
        source.getApiHeaders = () => ({});
        source.convertData = data => data;
        source.overwriteImgUrl(photoHost);
        const result = await source.comic.loadEp(comicId, epId);
        const expectedHost = fail ? photoHost : altPhotoHost;
        assert.deepEqual(plain(result.images), chapter.images.map(name => `${expectedHost}/media/photos/${epId}/${name}`));
        assert.equal(requests.length, fail ? 3 : 2);
    }
});

test('a UTF-8 BOM and numeric total_views do not break details', async () => {
    const { source } = makeSource(() => '\uFEFF' + json({ ...album, total_views: 1234 }));
    assert.deepEqual(plain((await source.comic.loadInfo(comicId)).tags.View), ['1234']);
});

test('an absent chapter ID uses the original comic ID and empty chapters report an error', async () => {
    const { source, requests } = makeSource(() => json({ images: [] }));
    await assert.rejects(source.comic.loadEp(`jm${comicId}`, null), /no images/);
    assert.deepEqual(requestedUrls(requests), [`${primary}/chapter?id=${comicId}`]);
});

test('alternate shunt returning the same image host stops without reloading the chapter', async () => {
    const { source, requests } = makeSource(() => json({ img_host: photoHost + '/' }));
    const config = source.comic.onImageLoad(photoUrl(epId, '01.gif'), comicId, epId);
    assert.equal(config.modifyImage, null);
    assert.equal(await config.onLoadFailed(), null);
    assert.deepEqual(requestedUrls(requests), [`${primary}/setting?app_img_shunt=2&express=`]);
});

test('concurrent photo failures share one alternate stream lookup', async () => {
    const { source, requests } = makeSource(() => json({ img_host: altPhotoHost }));
    const pages = ['01.jpg', '02.jpg'];
    const fallbacks = await Promise.all(pages.map(name => source.comic
        .onImageLoad(photoUrl(epId, name), comicId, epId).onLoadFailed()));
    assert.deepEqual(fallbacks.map(result => result.url), pages.map(name => `${altPhotoHost}/media/photos/${epId}/${name}`));
    assert.equal(requests.length, 1);
});

test('home and search can switch API lines without changing pagination or search terms', async () => {
    const { source, requests } = makeSource(url => {
        if (url.origin === primary) return { status: 502, body: 'Bad gateway' };
        return json(url.pathname === '/promote' ? [] : { total: 81, content: [] });
    });
    assert.deepEqual(plain(await source.explore[0].load()), []);
    assert.deepEqual(plain(await source.search.load('a b', ['mr'], 2)), { maxPage: 2, comics: [] });
    const search = '/search?search_query=a+b&o=mr&page=2';
    assert.deepEqual(requestedUrls(requests), [primary + '/promote?page=0', secondary + '/promote?page=0', primary + search, secondary + search]);
});

test('account, favorites, comments and check-in remain available; favorites GET does not fail over', async () => {
    const { source, requests } = makeSource(() => ({ status: 503, body: 'Service unavailable' }));
    for (const [hook, names] of [
        [source.account, ['login', 'logout']],
        [source.favorites, ['addOrDelFavorite', 'loadFolders', 'addFolder', 'deleteFolder', 'loadComics']],
        [source.comic, ['loadComments', 'sendComment']],
        [source, ['dailyCheckIn']],
    ]) {
        for (const name of names) assert.equal(typeof hook[name], 'function', name);
    }
    assert.equal(source.favorites.multiFolder, true);
    assert.equal(typeof source.settings.dailyCheckIn.callback, 'function');
    assert.equal(source.settings.dailyCheckInTask.type, 'switch');
    await assert.rejects(source.favorites.loadFolders(), /503/);
    assert.deepEqual(requestedUrls(requests), [`${primary}/favorite`]);
});
