# 本地前端依赖

这些文件用于替代原先的在线依赖，可在无网络环境下运行。

| 目录/文件 | 版本 | 来源 |
|---|---|---|
| `marked.min.js` | 12.0.2 | https://registry.npmjs.org/marked/-/marked-12.0.2.tgz |
| `purify.min.js` | 3.1.6 | https://registry.npmjs.org/dompurify/-/dompurify-3.1.6.tgz |
| `mathjax/es5/` | 3.2.2 | https://registry.npmjs.org/mathjax/-/mathjax-3.2.2.tgz |
| `mermaid.min.js` | 11.17.2 | https://registry.npmjs.org/mermaid/-/mermaid-11.17.2.tgz |

许可证位于 `licenses/`。

`markdown-viewer.js` 默认按自身所在位置解析：

- `./vendor/marked.min.js`
- `./vendor/purify.min.js`
- `./vendor/mathjax/es5/tex-mml-chtml.js`
- `./vendor/mermaid.min.js`

如果希望改用 CDN，可在加载 `markdown-viewer.js` 前设置 `window.MarkdownViewerDependencies`。
