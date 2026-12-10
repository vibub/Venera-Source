// SPDX-License-Identifier: Apache-2.0
// Standalone Venera-Next source; compatible IDs and reading flow with venera-configs (ehentai v1.1.8).
// Protocol reference: https://github.com/venera-app/venera-configs/blob/78c87f00aa708b4740fd5ccae4e9bced5b8ae583/ehentai.js
// Site reload behavior: https://ehwiki.org/wiki/Technical_Issues#E-Hentai_Galleries
class EhentaiSource extends ComicSource {
    name = "ehentai";
    key = "ehentai";
    version = "1.2.1";
    minAppVersion = "1.18.5";
    url = "";

    settings = {
        domain: {
            title: "Domain",
            type: "select",
            options: [{ value: "e-hentai.org" }, { value: "exhentai.org" }],
            default: "e-hentai.org",
        },
    };

    get baseUrl() {
        return this.loadSetting?.("domain") === "exhentai.org" ? "https://exhentai.org" : "https://e-hentai.org";
    }

    galleryId(value, origin = this.baseUrl) {
        const match = /^(?:https?:\/\/(e-hentai\.org|exhentai\.org))?(\/g\/\d+\/[a-f0-9]{10})\/?(?:[?#].*)?$/i.exec(value);
        if (!match) return null;
        return `${match[1] ? `https://${match[1].toLowerCase()}` : origin}${match[2]}/`;
    }

    pageUrl(value, origin) {
        const match = /^(?:https?:\/\/(e-hentai\.org|exhentai\.org))?(\/(?:s\/[a-f0-9]{10}\/\d+-[1-9]\d*|mpv\/\d+\/[a-f0-9]{10}\/?))\/?(?:[?#].*)?$/i.exec(value);
        if (!match) return null;
        return `${match[1] ? `https://${match[1].toLowerCase()}` : origin}${match[2]}`;
    }

    async html(url, headers, parse) {
        const response = await Network.get(url, headers);
        if (response.status !== 200) throw new Error(`E-Hentai: HTTP ${response.status}`);
        const doc = new HtmlDocument(response.body);
        try {
            return parse(doc);
        } finally {
            doc.dispose();
        }
    }

    galleryHeaders = { "cache-time": "long", cookie: "nw=1" };

    coverStyle(value) {
        return /url\(\s*["']?(https:\/\/[^"')\s]+)/i.exec(value)?.[1] ?? "";
    }

    list(url) {
        return this.html(url, {}, doc => {
            const list = doc.querySelector(".itg");
            if (!list) {
                if (doc.querySelector("#dms")?.text.includes("No hits found")) return { comics: [], next: null };
                throw new Error("E-Hentai: gallery list not found");
            }
            const comics = [];
            const cards = list.localName === "table" ? list.querySelectorAll("tr") : list.querySelectorAll(".gl1t");
            for (const card of cards) {
                const title = card.querySelector(".glink");
                if (!title) continue;
                const link = card.querySelector('a[href*="/g/"]');
                const id = this.galleryId(link?.attributes.href);
                if (!id) continue;
                const img = card.querySelector("img[data-src]") ?? card.querySelector(".gl1e img, .gl2c img, .gl2m img, .gl3t img, a img");
                const cover = img?.attributes["data-src"] ?? img?.attributes.src ?? "";
                comics.push(new Comic({ id, title: title.text.trim(), cover }));
            }
            const next = doc.querySelector("a#dnext[href]")?.attributes.href;
            return { comics, next: this.listUrl(next) };
        });
    }

    listUrl(value) {
        if (typeof value !== "string") return null;
        if (/^\/(?!\/)/.test(value)) return this.baseUrl + value;
        return /^https:\/\/(?:e-hentai\.org|exhentai\.org)(?=\/|\?|$)/i.test(value) ? value : null;
    }

    explore = [
        { title: "E-Hentai · Latest", type: "multiPageComicList", loadNext: next => this.list(this.listUrl(next) ?? `${this.baseUrl}/`) },
        { title: "E-Hentai · Popular", type: "multiPageComicList", loadNext: next => this.list(this.listUrl(next) ?? `${this.baseUrl}/popular`) },
    ];

    search = {
        optionList: [],
        loadNext: (keyword, options, next) => this.list(this.listUrl(next) ?? `${this.baseUrl}/?f_search=${encodeURIComponent(keyword)}`),
    };

    galleryDetails(id) {
        return this.html(id, this.galleryHeaders, doc => {
            const title = doc.querySelector("#gn")?.text.trim();
            const pages = doc.querySelectorAll("#gdd td.gdt2")
                .map(e => e.text.match(/^\s*([1-9]\d*(?:,\d{3})*)\s+pages?\s*$/i)?.[1])
                .find(Boolean);
            if (!title || !pages) throw new Error("E-Hentai: gallery title or page count not found");
            const tags = new Map();
            for (const row of doc.querySelectorAll("#taglist tr")) {
                const group = row.querySelector("td:first-child")?.text.trim().replace(/:$/, "");
                const names = row.querySelectorAll("td:nth-child(2) a").map(e => e.text.trim()).filter(Boolean);
                if (group && names.length) tags.set(group, names);
            }
            return {
                title,
                subtitle: doc.querySelector("#gj")?.text.trim() || null,
                cover: this.coverStyle(doc.querySelector("#gd1 div[style]")?.attributes.style),
                tags: Object.fromEntries(tags),
                chapters: null,
                maxPage: Number(pages.replace(/,/g, "")),
                url: id,
            };
        });
    }

    galleryThumbnails(id, next) {
        const origin = /^(https:\/\/[^/]+)/.exec(id)[1];
        const page = Number(next ?? 0);
        return this.html(page ? `${id}?p=${page}` : id, this.galleryHeaders, doc => {
            const urls = [];
            const thumbnails = [];
            for (const link of doc.querySelectorAll("#gdt a[href]")) {
                const href = this.pageUrl(link.attributes.href, origin);
                if (!href) continue;
                urls.push(href);
                const image = link.querySelector("img");
                if (image) {
                    thumbnails.push(image.attributes["data-src"] ?? image.attributes.src ?? "");
                    continue;
                }
                const style = link.querySelector("div[style]")?.attributes.style ?? "";
                const src = this.coverStyle(style);
                const width = /\bwidth:\s*(\d+)px/.exec(style)?.[1];
                const height = /\bheight:\s*(\d+)px/.exec(style)?.[1];
                const offset = /\)\s*(-?\d+)px\b/.exec(style)?.[1];
                if (!src) thumbnails.push("");
                else if (width && height && offset != null) {
                    const x = Math.abs(Number(offset));
                    thumbnails.push(`${src}@x=${x}-${x + Number(width)}&y=0-${height}`);
                } else thumbnails.push(src);
            }
            if (!urls.length) throw new Error("E-Hentai: gallery image pages not found");
            const hasNext = doc.querySelectorAll("table.ptb a[href], table.ptt a[href]").some(a => {
                const p = /[?&]p=(\d+)(?:[&#]|$)/.exec(a.attributes.href)?.[1];
                return p != null && Number(p) > page;
            });
            return { urls, thumbnails, next: hasNext ? String(page + 1) : null };
        });
    }

    imageKey(pageUrl) {
        return /\/s\/([a-f0-9]{10})\//i.exec(pageUrl)?.[1];
    }

    imageKeys(first) {
        return this.html(first, { "cache-time": "long" }, doc => {
            const code = doc.querySelectorAll("script").map(script => script.text).join("\n");
            const showkey = /\bshowkey\s*=\s*["']([^"']+)["']/.exec(code)?.[1];
            if (showkey) return { showkey };
            const mpvkey = /\bmpvkey\s*=\s*["']([^"']+)["']/.exec(code)?.[1];
            const list = /\bimagelist\s*=\s*(\[.*?\])\s*;/s.exec(code)?.[1];
            if (mpvkey && list) return { mpvkey, imageKeys: JSON.parse(list).map(entry => entry.k) };
            throw new Error("E-Hentai: image viewer key not found");
        });
    }

    imageNode(url) {
        const authority = /^https:\/\/([a-z0-9.-]+(?::\d+)?)(?=\/)/i.exec(url)?.[1];
        return authority?.toLowerCase().replace(/:443$/, "") ?? null;
    }

    imageConfig(url, origin) {
        if (!this.imageNode(url)) throw new Error("E-Hentai: invalid image URL");
        if (/\/(?:509s?|sadpanda)\.gif(?:[?#]|$)/i.test(url)) {
            throw new Error("E-Hentai: site returned an image access/limit placeholder");
        }
        return { url, headers: { referer: origin } };
    }

    async imageApi(origin, data) {
        const api = origin === "https://exhentai.org" ? origin : "https://api.e-hentai.org";
        const response = await Network.post(`${api}/api.php`, { "Content-Type": "application/json" }, JSON.stringify(data));
        if (response.status !== 200) throw new Error(`E-Hentai: image API HTTP ${response.status}`);
        const result = JSON.parse(response.body);
        if (result?.error) throw new Error("E-Hentai: image API rejected the request");
        return result;
    }

    async imageLoad(image, id) {
        const [, origin, gid] = /^(https:\/\/[^/]+)\/g\/(\d+)\//.exec(id);
        const page = Number(image) + 1;
        const first = await this.galleryThumbnails(id, null);
        const key = await this.imageKeys(first.urls[0]);
        if (key.mpvkey) {
            const imgkey = key.imageKeys[page - 1];
            if (!imgkey) throw new Error("E-Hentai: MPV page not found");
            const params = { gid, imgkey, method: "imagedispatch", page, mpvkey: key.mpvkey, nl: null };
            const result = await this.imageApi(origin, params);
            const config = this.imageConfig(result?.i, origin);
            if (result.s) config.onLoadFailed = async () => {
                const alternate = await this.imageApi(origin, { ...params, nl: String(result.s) });
                const retry = this.imageConfig(alternate?.i, origin);
                return this.imageNode(retry.url) === this.imageNode(config.url) ? null : retry;
            };
            return config;
        }

        const index = Math.floor((page - 1) / first.urls.length);
        const previews = index ? await this.galleryThumbnails(id, String(index)) : first;
        const pageUrl = previews.urls.find(url => url.endsWith(`/${gid}-${page}`));
        if (!pageUrl) throw new Error("E-Hentai: requested gallery image page not found");
        const result = await this.imageApi(origin, {
            gid, imgkey: this.imageKey(pageUrl), method: "showpage", page, showkey: key.showkey, nl: null,
        });
        const doc = new HtmlDocument(result?.i3 ?? "");
        let config, reloadKey;
        try {
            const image = doc.querySelector("img#img");
            config = this.imageConfig(image?.attributes.src, origin);
            const keyPattern = /\bnl\(\s*["']([^"']+)["']\s*\)/;
            reloadKey = keyPattern.exec(image?.attributes.onerror)?.[1] ?? keyPattern.exec(result.i6)?.[1];
        } finally {
            doc.dispose();
        }
        if (reloadKey) config.onLoadFailed = () => {
            // showpage can return the same failed node for repeated nl requests.
            // Use the site's single-page reload action once; no chained retry.
            return this.html(`${pageUrl}?nl=${encodeURIComponent(reloadKey)}`, { "cache-time": "no", referer: id }, document => {
                const alternate = this.imageConfig(document.querySelector("img#img")?.attributes.src, origin);
                return this.imageNode(alternate.url) === this.imageNode(config.url) ? null : alternate;
            });
        };
        return config;
    }

    comic = {
        loadInfo: id => this.galleryDetails(id),
        loadEp: async id => {
            const { maxPage } = await this.galleryDetails(id);
            return { images: Array.from({ length: maxPage }, (_, i) => String(i)) };
        },
        loadThumbnails: (id, next) => this.galleryThumbnails(id, next),
        onImageLoad: (image, id) => this.imageLoad(image, id),
        onThumbnailLoad: url => ({ url, headers: { referer: this.baseUrl } }),
        link: {
            domains: ["e-hentai.org", "exhentai.org"],
            linkToId: url => this.galleryId(url),
        },
    };
}
