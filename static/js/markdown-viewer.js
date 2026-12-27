/*!
 * markdown-viewer.js
 * 一个无需构建工具的前端 Markdown 查看器。
 *
 * 用法：
 *   <div data-markdown-src="./笔记.md"></div>
 *   <div data-markdown>## 直接写在标签里的 Markdown</div>
 *   <script src="./markdown-viewer.js"></script>
 *
 * data-markdown-src 从文件读取；data-markdown 把标签的 innerHTML 当作 Markdown。
 * 两者同时存在时优先 data-markdown-src。
 *
 * 也可以在脚本中调用：
 *   MarkdownViewer.renderFile("./笔记.md", "#container");
 *   MarkdownViewer.renderText("**你好**", "#container");
 *
 * 默认从脚本同目录的 vendor/ 加载 marked、DOMPurify、MathJax 和 Mermaid。
 * 如需自定义依赖路径，可在加载本脚本前设置：
 *   window.MarkdownViewerDependencies = {
 *     marked: "/path/to/marked.min.js",
 *     dompurify: "/path/to/purify.min.js",
 *     mathjax: "/path/to/mathjax/es5/tex-mml-chtml.js",
 *     mermaid: "/path/to/mermaid.min.js"
 *   };
 */
(function (global) {
  "use strict";

  function resolveDependency(relativePath) {
    if (
      typeof document !== "undefined" &&
      document.currentScript &&
      document.currentScript.src
    ) {
      return new URL(relativePath, document.currentScript.src).href;
    }
    return relativePath;
  }

  var DEPENDENCIES = Object.assign(
    {
      marked: resolveDependency("./vendor/marked.min.js"),
      dompurify: resolveDependency("./vendor/purify.min.js"),
      mathjax: resolveDependency("./vendor/mathjax/es5/tex-mml-chtml.js"),
      mermaid: resolveDependency("./vendor/mermaid.min.js")
    },
    global.MarkdownViewerDependencies || {}
  );

  var scriptCache = new Map();
  var mathJaxPromise = null;
  var mermaidPromise = null;
  var mermaidInitialized = false;

  function loadScript(url) {
    if (scriptCache.has(url)) {
      return scriptCache.get(url);
    }

    var promise = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = url;
      script.async = true;
      script.setAttribute("data-markdown-viewer-dependency", "true");
      script.onload = function () {
        resolve();
      };
      script.onerror = function () {
        script.remove();
        reject(new Error("无法加载依赖：" + url));
      };
      (document.head || document.documentElement).appendChild(script);
    });

    scriptCache.set(url, promise);
    return promise;
  }

  async function ensureMarked() {
    if (!global.marked || typeof global.marked.parse !== "function") {
      await loadScript(DEPENDENCIES.marked);
    }
    if (!global.marked || typeof global.marked.parse !== "function") {
      throw new Error("marked 加载成功，但没有找到指定的全局对象。");
    }
    return global.marked;
  }

  async function ensurePurify() {
    if (!global.DOMPurify || typeof global.DOMPurify.sanitize !== "function") {
      await loadScript(DEPENDENCIES.dompurify);
    }
    if (!global.DOMPurify || typeof global.DOMPurify.sanitize !== "function") {
      throw new Error("DOMPurify 加载成功，但没有找到指定的全局对象。");
    }
    return global.DOMPurify;
  }

  function addDelimiter(list, delimiter) {
    if (!Array.isArray(list)) {
      return;
    }
    var exists = list.some(function (item) {
      return Array.isArray(item) && item[0] === delimiter && item[1] === delimiter;
    });
    if (!exists) {
      list.push([delimiter, delimiter]);
    }
  }

  function prepareMathJaxConfig() {
    if (!global.MathJax) {
      global.MathJax = {
        tex: {
          inlineMath: [["$", "$"], ["\\(", "\\)"]],
          displayMath: [["$$", "$$"], ["\\[", "\\]"]],
          processEscapes: true
        },
        options: {
          skipHtmlTags: ["script", "noscript", "style", "textarea", "pre", "code"]
        }
      };
      return;
    }

    var config = global.MathJax;
    config.tex = config.tex || {};
    config.tex.inlineMath = Array.isArray(config.tex.inlineMath) ? config.tex.inlineMath : [];
    config.tex.displayMath = Array.isArray(config.tex.displayMath) ? config.tex.displayMath : [];
    addDelimiter(config.tex.inlineMath, "$");
    addDelimiter(config.tex.displayMath, "$$");
    if (config.tex.processEscapes === undefined) {
      config.tex.processEscapes = true;
    }
  }

  function ensureMathJax() {
    if (global.MathJax && typeof global.MathJax.typesetPromise === "function") {
      return Promise.resolve(global.MathJax);
    }
    if (mathJaxPromise) {
      return mathJaxPromise;
    }

    prepareMathJaxConfig();
    mathJaxPromise = loadScript(DEPENDENCIES.mathjax)
      .then(function () {
        var mathJax = global.MathJax;
        if (!mathJax) {
          throw new Error("MathJax 加载成功，但没有找到全局 MathJax 对象。");
        }
        if (mathJax.startup && mathJax.startup.promise) {
          return mathJax.startup.promise.then(function () {
            return mathJax;
          });
        }
        return mathJax;
      })
      .catch(function (error) {
        mathJaxPromise = null;
        throw error;
      });

    return mathJaxPromise;
  }

  function initializeMermaid(mermaid) {
    if (mermaidInitialized) {
      return;
    }

    var config = Object.assign(
      {
        startOnLoad: false,
        securityLevel: "strict"
      },
      global.MarkdownViewerMermaidConfig || {}
    );
    if (config.securityLevel === undefined) {
      config.securityLevel = "strict";
    }

    mermaid.initialize(config);
    mermaidInitialized = true;
  }

  async function ensureMermaid() {
    if (global.mermaid && typeof global.mermaid.run === "function") {
      initializeMermaid(global.mermaid);
      return global.mermaid;
    }
    if (mermaidPromise) {
      return mermaidPromise;
    }

    mermaidPromise = loadScript(DEPENDENCIES.mermaid)
      .then(function () {
        var mermaid = global.mermaid;
        if (!mermaid || typeof mermaid.run !== "function") {
          throw new Error("Mermaid 加载成功，但没有找到全局 mermaid 对象。");
        }
        initializeMermaid(mermaid);
        return mermaid;
      })
      .catch(function (error) {
        mermaidPromise = null;
        throw error;
      });

    return mermaidPromise;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[character];
    });
  }

  function isEscaped(text, index) {
    var backslashes = 0;
    var cursor = index - 1;
    while (cursor >= 0 && text.charAt(cursor) === "\\") {
      backslashes += 1;
      cursor -= 1;
    }
    return backslashes % 2 === 1;
  }

  function findUnescapedSequence(text, sequence, start) {
    var cursor = start;
    while (cursor <= text.length - sequence.length) {
      if (text.startsWith(sequence, cursor) && !isEscaped(text, cursor)) {
        return cursor;
      }
      cursor += 1;
    }
    return -1;
  }

  function findUnescapedDollar(text, start) {
    var cursor = start;
    while (cursor < text.length) {
      if (text.charAt(cursor) === "$" && !isEscaped(text, cursor)) {
        if (text.charAt(cursor + 1) === "$") {
          cursor += 2;
          continue;
        }
        return cursor;
      }
      cursor += 1;
    }
    return -1;
  }

  /**
   * 在交给 Marked 解析前，把数学公式替换成不可被 Markdown 语法破坏的占位符。
   * 同时跳过围栏代码块和行内代码。
   */
  function protectMath(markdown, prefix) {
    var text = String(markdown);
    var tokens = [];
    var output = "";
    var index = 0;
    var fenceChar = "";
    var fenceLength = 0;

    while (index < text.length) {
      if (index === 0 || text.charAt(index - 1) === "\n") {
        var lineEnd = text.indexOf("\n", index);
        var end = lineEnd === -1 ? text.length : lineEnd;
        var line = text.slice(index, end);

        if (fenceChar) {
          var closePattern = new RegExp(
            "^ {0,3}" + fenceChar + "{" + fenceLength + ",}[ \\t]*$"
          );
          if (closePattern.test(line)) {
            fenceChar = "";
            fenceLength = 0;
          }
          output += line;
          index = end;
          continue;
        }

        var opening = /^ {0,3}(`{3,}|~{3,})/.exec(line);
        if (opening) {
          fenceChar = opening[1].charAt(0);
          fenceLength = opening[1].length;
          output += line;
          index = end;
          continue;
        }
      }

      if (fenceChar) {
        output += text.charAt(index);
        index += 1;
        continue;
      }

      var current = text.charAt(index);

      if (current === "`") {
        var runLength = 1;
        while (index + runLength < text.length && text.charAt(index + runLength) === "`") {
          runLength += 1;
        }

        var delimiter = "`".repeat(runLength);
        var searchFrom = index + runLength;
        var closingCode = -1;

        while (searchFrom < text.length) {
          var candidate = text.indexOf(delimiter, searchFrom);
          if (candidate === -1) {
            break;
          }
          var before = candidate > 0 ? text.charAt(candidate - 1) : "";
          var after = text.charAt(candidate + runLength);
          if (before !== "`" && after !== "`") {
            closingCode = candidate;
            break;
          }
          searchFrom = candidate + 1;
        }

        if (closingCode !== -1) {
          output += text.slice(index, closingCode + runLength);
          index = closingCode + runLength;
          continue;
        }

        output += delimiter;
        index += runLength;
        continue;
      }

      if (current === "\\") {
        var next = text.charAt(index + 1);

        if (next === "(" || next === "[") {
          var closingOuter = findUnescapedSequence(
            text,
            next === "(" ? "\\)" : "\\]",
            index + 2
          );
          if (closingOuter !== -1) {
            tokens.push({
              tex: text.slice(index + 2, closingOuter),
              display: next === "["
            });
            output += prefix + (tokens.length - 1) + "X";
            index = closingOuter + 2;
            continue;
          }
        }

        if (next !== "") {
          output += text.slice(index, index + 2);
          index += 2;
        } else {
          output += current;
          index += 1;
        }
        continue;
      }

      if (current === "$") {
        if (text.charAt(index + 1) === "$") {
          var closingDisplay = findUnescapedSequence(text, "$$", index + 2);
          if (closingDisplay !== -1 && closingDisplay > index + 2) {
            tokens.push({
              tex: text.slice(index + 2, closingDisplay),
              display: true
            });
            output += prefix + (tokens.length - 1) + "X";
            index = closingDisplay + 2;
            continue;
          }
        } else {
          var closingInline = findUnescapedDollar(text, index + 1);
          if (closingInline !== -1 && closingInline > index + 1) {
            var inlineTex = text.slice(index + 1, closingInline);
            if (inlineTex.trim() && !/\n[ \t]*\n/.test(inlineTex)) {
              tokens.push({ tex: inlineTex, display: false });
              output += prefix + (tokens.length - 1) + "X";
              index = closingInline + 1;
              continue;
            }
          }
        }
      }

      output += current;
      index += 1;
    }

    return { markdown: output, tokens: tokens };
  }

  function restoreMath(html, tokens, prefix) {
    var pattern = new RegExp(prefix + "(\\d+)X", "g");

    return html.replace(pattern, function (match, tokenIndexText) {
      var token = tokens[Number(tokenIndexText)];
      if (!token) {
        return match;
      }

      var delimiter = token.display ? "$$" : "$";
      var className = token.display ? "md-math-display" : "md-math-inline";
      return (
        '<span class="md-math ' +
        className +
        '">' +
        escapeHtml(delimiter + token.tex + delimiter) +
        "</span>"
      );
    });
  }

  function resolveResourceUrls(container, baseUrl) {
    if (!baseUrl) {
      return;
    }

    container.querySelectorAll("img[src], a[href]").forEach(function (element) {
      var attribute = element.tagName.toLowerCase() === "a" ? "href" : "src";
      var value = element.getAttribute(attribute);
      if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) {
        return;
      }

      try {
        element.setAttribute(attribute, new URL(value, baseUrl).href);
      } catch (error) {
        // 保留原始地址，让浏览器继续尝试加载。
      }
    });
  }

  function prepareMermaidDiagrams(container) {
    var blocks = Array.prototype.slice.call(
      container.querySelectorAll("pre > code.language-mermaid, pre > code.mermaid")
    );
    var pending = [];

    blocks.forEach(function (code) {
      var pre = code.parentNode;
      if (!pre || pre.nodeName !== "PRE") {
        return;
      }

      var placeholder = document.createElement("div");
      placeholder.className = "mermaid-placeholder";
      placeholder.setAttribute("role", "status");
      placeholder.setAttribute("aria-live", "polite");
      placeholder.textContent = "[Mermaid] 少女祈祷中...";

      pre.parentNode.replaceChild(placeholder, pre);
      pending.push({
        placeholder: placeholder,
        original: pre,
        source: code.textContent
      });
    });

    return pending;
  }

  async function renderMermaidDiagrams(container, pending) {
    if (!pending || !pending.length) {
      return;
    }

    var mermaid;
    try {
      mermaid = await ensureMermaid();
    } catch (error) {
      console.warn("[MarkdownViewer] Mermaid 组件加载失败：", error);
      pending.forEach(function (item) {
        if (item.placeholder.parentNode) {
          item.placeholder.parentNode.replaceChild(
            item.original,
            item.placeholder
          );
        }
      });
      var warning = document.createElement("p");
      warning.className = "md-viewer-mermaid-warning";
      warning.textContent = "Mermaid 组件加载失败，已恢复代码块。";
      container.appendChild(warning);
      return;
    }

    var nodes = [];
    pending.forEach(function (item) {
      var diagram = document.createElement("div");
      diagram.className = "mermaid";
      diagram.textContent = item.source;
      if (item.placeholder.parentNode) {
        item.placeholder.parentNode.replaceChild(diagram, item.placeholder);
      }
      nodes.push(diagram);
    });

    try {
      await mermaid.run({ nodes: nodes });
    } catch (error) {
      console.warn("[MarkdownViewer] Mermaid 渲染失败：", error);
      var renderWarning = document.createElement("p");
      renderWarning.className = "md-viewer-mermaid-warning";
      renderWarning.textContent = "Mermaid 图表渲染失败，请检查图表语法。";
      container.appendChild(renderWarning);
    }
  }

  function resolveTarget(target) {
    if (typeof target === "string") {
      var element = document.querySelector(target);
      if (!element) {
        throw new Error("找不到 Markdown 容器：" + target);
      }
      return element;
    }

    if (!target || typeof target.appendChild !== "function") {
      throw new Error("请传入有效的 Markdown 容器元素或 CSS 选择器。");
    }

    return target;
  }

  /**
   * 取出 data-markdown 标签里的 Markdown 源。
   *
   * 不能直接把 element.innerHTML 交给 Marked：浏览器会把文本里的
   * ">"、"&"、"<" 等序列化成 &gt;、&amp;、&lt;，导致 Mermaid 的
   * "A --> B" 变成 "A --&gt; B"，blockquote 等 Markdown 语法也会失效。
   * 用一个 textarea 先还原 HTML 实体，同时保留内层 HTML 标签。
   */
  function readInlineMarkdown(element) {
    var textarea = element.ownerDocument.createElement("textarea");
    // 避免正文中字面出现的 </textarea> 提前结束这个临时解析器。
    textarea.innerHTML = element.innerHTML.replace(
      /<\/textarea/gi,
      "&lt;/textarea"
    );
    return textarea.value;
  }

  function showLoading(container) {
    container.innerHTML = '<div class="md-viewer-status">[Markdown] 少女祈祷中...</div>';
  }

  function showError(container, error) {
    var message = error && error.message ? error.message : String(error);
    container.innerHTML = "";
    var panel = document.createElement("div");
    panel.className = "md-viewer-error";
    panel.textContent = message;
    container.appendChild(panel);
  }

  function buildFileErrorMessage(error) {
    var message = error && error.message ? error.message : String(error);

    if (typeof location !== "undefined" && location.protocol === "file:") {
      message +=
        "\n\n浏览器不允许通过 file:// 直接读取本地 Markdown 文件。" +
        "请在文件所在目录启动本地 HTTP 服务，" +
        "例如运行 `python -m http.server 8000`，再访问 http://localhost:8000/。";
    }

    return message;
  }

  async function renderContent(markdown, container, options) {
    var marked = await ensureMarked();
    var purify = await ensurePurify();
    var prefix = "MDVIEWMATH" + Math.random().toString(36).slice(2, 10).toUpperCase();
    var protectedDocument = protectMath(markdown, prefix);

    var html = marked.parse(protectedDocument.markdown, {
      gfm: true,
      breaks: false
    });

    if (html && typeof html.then === "function") {
      html = await html;
    }

    html = purify.sanitize(html, {
      ADD_TAGS: ["mark"],
      ADD_ATTR: ["style", "target"]
    });
    html = restoreMath(html, protectedDocument.tokens, prefix);
    container.innerHTML = html;

    resolveResourceUrls(container, options.baseUrl);
    var pendingMermaid = prepareMermaidDiagrams(container);

    if (protectedDocument.tokens.length > 0) {
      try {
        var mathJax = await ensureMathJax();
        if (mathJax.typesetPromise) {
          await mathJax.typesetPromise([container]);
        }
      } catch (error) {
        console.warn("[MarkdownViewer] 公式渲染失败：", error);
        var warning = document.createElement("p");
        warning.className = "md-viewer-math-warning";
        warning.textContent = "公式渲染组件加载失败，已保留 LaTeX 原文。";
        container.appendChild(warning);
      }
    }

    await renderMermaidDiagrams(container, pendingMermaid);
    container.classList.add("md-viewer-ready");
  }

  async function renderText(markdown, target, options) {
    var actualOptions = options || {};
    var container;
    try {
      container = resolveTarget(target);
    } catch (error) {
      console.error("[MarkdownViewer]", error);
      throw error;
    }

    container.classList.add("md-viewer");
    container.dataset.markdownMounted = "true";
    showLoading(container);

    try {
      await renderContent(markdown, container, actualOptions);
    } catch (error) {
      console.error("[MarkdownViewer]", error);
      showError(container, error);
    }

    return container;
  }

  async function renderFile(source, target, options) {
    var actualOptions = options || {};
    var container;
    try {
      container = resolveTarget(target);
    } catch (error) {
      console.error("[MarkdownViewer]", error);
      throw error;
    }

    container.classList.add("md-viewer");
    container.dataset.markdownMounted = "true";
    showLoading(container);

    try {
      var sourceUrl = new URL(source, document.baseURI);
      var response = await fetch(sourceUrl.href, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(
          "加载 Markdown 失败：HTTP " +
            response.status +
            " " +
            (response.statusText || "")
        );
      }

      var markdown = await response.text();
      var baseUrl = actualOptions.baseUrl
        ? new URL(actualOptions.baseUrl, document.baseURI).href
        : sourceUrl.href;

      await renderContent(markdown, container, {
        baseUrl: baseUrl
      });
    } catch (error) {
      console.error("[MarkdownViewer]", error);
      showError(container, buildFileErrorMessage(error));
    }

    return container;
  }

  function mountAll() {
    if (typeof document === "undefined") {
      return;
    }

    document
      .querySelectorAll("[data-markdown-src], [data-markdown]")
      .forEach(function (element) {
        if (element.dataset.markdownMounted === "true") {
          return;
        }

        var source = element.getAttribute("data-markdown-src");
        if (source) {
          var baseUrl = element.getAttribute("data-markdown-base") || undefined;
          renderFile(source, element, { baseUrl: baseUrl }).catch(function (error) {
            console.error("[MarkdownViewer]", error);
          });
          return;
        }

        if (!element.hasAttribute("data-markdown")) {
          return;
        }

        // 必须在 showLoading 覆盖内容前把源文本取出来，并还原被 HTML 转义的字符。
        var markdown = readInlineMarkdown(element);
        var inlineBase = element.getAttribute("data-markdown-base");
        var inlineBaseUrl = inlineBase
          ? new URL(inlineBase, document.baseURI).href
          : document.baseURI;

        renderText(markdown, element, { baseUrl: inlineBaseUrl }).catch(function (error) {
          console.error("[MarkdownViewer]", error);
        });
      });
  }

  var api = {
    renderFile: renderFile,
    renderText: renderText,
    mountAll: mountAll,
    dependencies: DEPENDENCIES,
    // 供自动化测试或高级用法使用。
    _protectMath: protectMath,
    _restoreMath: restoreMath
  };

  global.MarkdownViewer = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mountAll, { once: true });
    } else {
      mountAll();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
