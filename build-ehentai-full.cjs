// SPDX-License-Identifier: Apache-2.0
'use strict';

const { createHash } = require('node:crypto');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const { join } = require('node:path');

const upstream = 'https://raw.githubusercontent.com/venera-app/venera-configs/586880821a654a3dc34d15331135ab12bdbf321e/ehentai.js';
const upstreamHash = 'ef15f80d8090cb9ec1fcb18b502017a47694484e81d51c85e6b06ea162c58e4a';

function replaceOnce(source, before, after) {
    const start = source.indexOf(before);
    if (start === -1 || source.indexOf(before, start + before.length) !== -1) {
        throw new Error(`Expected exactly one E-Hentai patch anchor: ${before}`);
    }
    return source.slice(0, start) + after + source.slice(start + before.length);
}

function patchEhentai(source) {
    // Leave the source key, IDs, account, favorites, comments, archive and MPV untouched.
    source = replaceOnce(source, '    version = "1.2.0"', '    version = "1.2.2"');
    source = replaceOnce(source, '    minAppVersion = "1.5.3"', '    minAppVersion = "1.18.5"');
    source = replaceOnce(source, '    url = "https://cdn.jsdelivr.net/gh/venera-app/venera-configs@main/ehentai.js"', '    url = ""');

    const start = source.indexOf('                    let i6 = json.i6');
    const end = source.indexOf('\n                }\n            }', start);
    if (start === -1 || end === -1) throw new Error('E-Hentai showpage block not found');
    source = replaceOnce(source, source.slice(start, end), String.raw`                    const doc = new HtmlDocument(json.i3 ?? "")
                    try {
                        const img = doc.querySelector("img#img")
                        const src = img?.attributes.src
                        if (!src) throw new Error("E-Hentai: no image in showpage response")
                        const reloadKey = /\bnl\(\s*['"]([^'"]+)['"]\s*\)/
                        return {
                            url: src,
                            pageUrl: url,
                            nl: reloadKey.exec(img.attributes.onerror ?? "")?.[1]
                                ?? reloadKey.exec(json.i6 ?? "")?.[1],
                        }
                    } finally {
                        doc.dispose()
                    }`);

    return replaceOnce(source, '            if(res.nl) {', String.raw`            if (res.nl && res.pageUrl) {
                onLoadFailed = async () => {
                    // Repeated showpage calls can return the same failing node.
                    // Use the website's page reload once, with no chained retry.
                    const pageUrl = res.pageUrl.split('#')[0]
                    const sep = pageUrl.includes('?') ? '&' : '?'
                    const reload = await Network.get(
                        pageUrl + sep + 'nl=' + encodeURIComponent(res.nl),
                        { 'cache-time': 'no', referer: comicId },
                    )
                    if (reload.status !== 200) {
                        throw new Error('E-Hentai: image page reload HTTP ' + reload.status)
                    }
                    const doc = new HtmlDocument(reload.body)
                    try {
                        const url = doc.querySelector('img#img')?.attributes.src
                        const node = value => /^https:\/\/([a-z0-9.-]+(?::\d+)?)(?=\/)/i.exec(value)?.[1]
                            .toLowerCase().replace(/:443$/, '')
                        const newNode = node(url)
                        if (!newNode || /\/(?:509s?|sadpanda)\.gif(?:[?#]|$)/i.test(url)) {
                            throw new Error('E-Hentai: no usable image in reloaded page')
                        }
                        if (newNode === node(res.url)) return null
                        return { url, headers: { referer: this.baseUrl } }
                    } finally {
                        doc.dispose()
                    }
                }
            } else if(res.nl) {`);
}

function publishedScript(source) {
    return [
        '// Upstream: https://github.com/venera-app/venera-configs/blob/586880821a654a3dc34d15331135ab12bdbf321e/ehentai.js',
        '// Local changes: version metadata and one alternate image-node attempt for a failed ordinary page.',
        "// The repository's Apache-2.0 notice does not grant rights to the upstream portions of this file.",
        patchEhentai(source).replace(/[\t ]+(?=\r?$)/gm, ''),
    ].join('\n');
}

async function main() {
    const [input, ...extra] = process.argv.slice(2);
    if (extra.length) throw new Error('Usage: node build-ehentai-full.cjs [path-to-original-ehentai.js]');
    let bytes;
    if (input) {
        bytes = await readFile(input);
    } else {
        const response = await fetch(upstream, { signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error(`Upstream download HTTP ${response.status}`);
        bytes = Buffer.from(await response.arrayBuffer());
    }
    if (createHash('sha256').update(bytes).digest('hex') !== upstreamHash) {
        throw new Error('Input does not match the pinned upstream ehentai.js');
    }
    const dir = join(__dirname, '.local');
    const output = join(dir, 'ehentai.js');
    const script = publishedScript(bytes.toString('utf8'));
    await mkdir(dir, { recursive: true });
    await writeFile(output, script, { encoding: 'utf8', flag: 'wx' });
    console.log(output);
}

if (require.main === module) main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});

module.exports = { patchEhentai, publishedScript };
