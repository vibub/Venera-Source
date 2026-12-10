# Venera-Next 图库源

本仓库提供八个 Venera-Next 图库源，只分发源脚本和索引，不存放图片，也不需要部署服务器。部分源含成人内容。

| 漫画源 | 入口与功能 |
| --- | --- |
| [CosplayTele](cosplaytele.js) | 最新、分时排行、搜索、分类、作者目录、详情推荐、图库阅读 |
| [V2PH](v2ph.js) | 最新、热门精选、搜索、分类与地区、模特／发行方／标签跳转、详情推荐（源站有提供时）、分页图库阅读 |
| [Kiutaku](kiutaku.js) | 最新、热门、关键词搜索、标签图集、详情推荐、按原顺序合并多页图集 |
| [CosplayRule34](cosplayrule34.js) | 最新、排行、搜索和分类；在详情按模特、角色、作品跳转 |
| [OSOSEDKI](ososedki.js) | 最新、热门、关键词或模特／角色／作品搜索、详情标签跳转、图集阅读 |
| [Hentai Cosplay](hentaicosplay.js) | 最新、热门、关键词搜索、标签排行、详情标签跳转、相关推荐和单册图库 |
| [JJCOS](jjcos.js) | Cosplay 标签归档、关键词搜索、详情标签跳转、单册图集；没有独立的最新或分时榜入口 |
| [ehentai](ehentai.js) | E-Hentai 最新、热门、关键词搜索和图库阅读；普通页下载失败时尝试换一次图片节点 |

## 从本地文件安装

1. 使用 [Venera-Next v1.18.5](https://github.com/CyrilPeng/Venera-Next/releases/tag/v1.18.5) 或更新版。首版声明最低版本为 `1.18.5`，原版 Venera 与更早版本未验证。
2. 打开 **漫画源 → 添加来源 → 选择文件**，选择上表对应的脚本。确认预览中的源名称后，点击 **安装漫画源**。各源可独立安装、并存。

本地试用不用先导入 [index.json](index.json)。索引中的脚本路径相对索引地址解析，发布后可按 [Venera-Next 仓库指南](https://github.com/CyrilPeng/Venera-Next/blob/v1.18.5/doc/user/source_repositories.zh.md) 添加仓库。

## 在线安装

打开 **漫画源 → 原仓库 → 添加仓库**，填写链接 `https://cdn.jsdelivr.net/gh/vibub/Venera-Source@main/index.json` 或 `https://raw.githubusercontent.com/vibub/Venera-Source/main/index.json`。

## CosplayTele

1. 在「发现」打开最新与近七日热门，或用搜索入口选择 `CosplayTele`。打开图集即可阅读。点详情「信息」里的分类或标签名称，可在应用内打开对应作品列表；最新、搜索、分类、标签和作者作品列表从源站分页栏读取总页数；有末页数字时，第一页就能显示完整总数。热门排行接口没有总数，只会在确认有下一条作品时开放下一页。详情下方还会显示源站提供的 **Recommend For You**（相关推荐）。
2. 在分类页打开 **Best Cosplayer**，可按短名切换源站目录前 30 位作者（选项超过 8 个时，Venera-Next 会用下拉框显示）；退出后重新进入可更新这组选项。完整名单在 **发现 → CosplayTele · 作者目录**，滚动时每批并行加载最多 6 位，每位下方展示其分类首页的第一部作品。成功的作品预览仅缓存图集 ID、标题和封面地址，可跨重启复用 6 小时；刷新仍会重新读取作者名单。点作品卡打开详情，或点「查看更多」进入对应作者的图集页；刚请求过的作者首页可直接复用。个别作者的预览加载失败时，仍可通过「查看更多」重试；点发现页的刷新按钮重新读取[源站目录](https://cosplaytele.com/best-cosplayer/)。从 1.3.0 或更早版本更新后，若旧作者目录仍在报错或入口消失，请完全退出并重新打开应用，再到发现页设置中重新启用「CosplayTele · 作者目录」；无需清除应用数据。
3. 在 **Top Cosplay** 下查看 24 小时、3 天或 7 天榜。**Video Cosplay** 列出归入视频分类的帖子；源仍只读取图集图片，视频可用详情中的原网页链接查看。

## V2PH

- 在「发现」选择 **V2PH · 最新** 或 **V2PH · 热门**；后者对应源站「精选」，不是按时间统计的排行榜。在「分类」按题材或地区浏览。
- 搜索有关键词时使用站内搜索；留空时按分类或地区浏览，两项同时选中时分类优先。点详情里的模特、发行方或标签，可以进入对应作品列表。详情若有源站推荐卡片，也会显示在应用内。
- 图集以单册显示，阅读时按源站页序加载图片。访客遇到登录限制时，可从漫画源的账号入口使用「网页登录」，在打开的 V2PH 页面手动登录。会员内容和访问限额仍由源站控制。
- 代理在客户端或系统中配置，脚本不包含代理地址。遇到 Cloudflare 验证时，使用客户端提供的验证入口；普通 403 不会显示成空列表。

## E-Hentai

- **完整版本（本地安装）**：在仓库目录运行 `node build-ehentai-full.cjs`（Node.js 22+）。[补丁工具](build-ehentai-full.cjs)从固定提交下载并校验上游 `1.2.0`，只修改普通页的图片失败恢复和本地安装元数据，输出 `.local/ehentai.js`（`1.2.2`）。它保留上游的账号操作、站点收藏、评论、归档和多页查看器。也可将原始上游文件路径作为唯一参数离线生成；工具不会覆盖已有输出。
- 在 Venera-Next 选 **漫画源 → 添加来源 → 选择文件**，导入生成的脚本。已装同 key 的源就选 **重新加载**，不用卸载。仓库在线索引仍列出独立实现的 `1.2.1`：上游仓库未声明再分发许可证，因此本仓库只发布补丁，不提交生成的上游完整文件。
- 正常图片仍由站点 API 分配；某页图片下载失败后，脚本通过该页的网页重载入口尝试一次。只有站点返回不同的图片节点时才再次下载；如果仍是原节点，就保留原错误。此改动不改变客户端的代理或 TLS 设置，无法保证每张图片都能读到。

## 验证情况

开发依赖仅用于本地测试。用 Node.js 22+ 安装并运行：

```powershell
npm ci
npm test
```

离线测试使用合成页面和 JSON，覆盖索引、分页、搜索筛选、作者入口、详情推荐、图片顺序、请求头和错误。

- **CosplayTele**：另用源站的 HTML 和 JSON 验证了最新翻页、搜索、详情推荐、图片列表和分类入口；未完成客户端界面验收。
- **V2PH**：按上游 V2PH 扩展移植；已在 Venera-Next v1.18.5 随附的 QuickJS 中验证脚本实例化和基础接口。当前测试网络直接访问超时，经代理访问首页、精选和搜索均返回 Cloudflare HTTP 403 验证页；真实列表、网页登录和图集阅读尚未在客户端完成验收。

- **Kiutaku、OSOSEDKI、JJCOS**：用实际 HTML／JSON 验证了列表、翻页、搜索、详情、标签跳转和图片地址解析。JJCOS 首次关键词搜索会加载源站 JSON 索引，短时间内翻页和改关键词会复用它。
- **Hentai Cosplay**：用实际网页验证了最新、热门、翻页、搜索、热门标签及其归档、详情、相关推荐和图片地址解析；抽查的详情没有作品标签，详情标签跳转由合成测试覆盖。
- **CosplayRule34**：开发网络收到了 Cloudflare 返回的 HTTP 403；列表、详情、照片接口和排序按上游实现并用合成响应测试。
- Kiutaku、OSOSEDKI、JJCOS、Hentai Cosplay 和 CosplayRule34 在 Venera-Next v1.18.5 随附的 QuickJS 中完成了加载检查。没有下载实图，未完成客户端界面验收。
- **E-Hentai**：用合成响应验证普通页、网页换节点、重复节点停止和异常响应。完整版本的补丁另有离线测试，核对变更只落在读取回调和版本元数据。真实站点及原故障页尚未在客户端复测。

若客户端请求失败，可在「设置 → 调试 → 打开日志」核对具体 HTTP 状态或网络错误。

## 来源与许可

Cosplay 系列源由 [Keiyoushi 的 Kotlin 扩展](https://github.com/keiyoushi/extensions-source)移植；E-Hentai 源参考 [venera-configs 上游实现](https://github.com/venera-app/venera-configs/blob/78c87f00aa708b4740fd5ccae4e9bced5b8ae583/ehentai.js)和 [EHWiki 的图片重载说明](https://ehwiki.org/wiki/Technical_Issues#E-Hentai_Galleries)，按 [Venera-Next 漫画源 API](https://github.com/CyrilPeng/Venera-Next/blob/v1.18.5/doc/api/comic_source.zh.md)独立实现。各脚本头部标明对应的参考路径。本仓库使用 [Apache License 2.0](LICENSE)，不是上述项目的官方仓库。
