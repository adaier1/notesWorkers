#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""写入前校验笔记草稿。

用法：
    python validate-note.py note.json        # 校验一个 JSON 文件
    python validate-note.py -                # 从 stdin 读 JSON
    cat note.json | python validate-note.py

JSON 结构与 create_note 的参数一致：
    {"title": "...", "content": "...", "category": "...", "tags": ["..."],
     "kind": "clip", "status": "active", "source_url": "https://..."}

退出码：0 通过（可能有警告），1 有错误（不应写入），2 输入无法解析。

只做静态检查，不联网、不调用 MCP。
"""

import json
import re
import sys

KINDS = {"doc", "code", "idea", "todo", "clip"}
STATUSES = {"active", "draft", "archived"}

# (正则, 说明, 是否算错误)
SECRET_PATTERNS = [
    (r"sk-ant-[A-Za-z0-9_\-]{16,}", "Anthropic 风格 key", True),
    (r"\bsk-[A-Za-z0-9]{20,}", "OpenAI 风格 key", True),
    (r"\bAKIA[0-9A-Z]{16}\b", "AWS Access Key", True),
    (r"\bAIza[0-9A-Za-z_\-]{30,}", "Google API Key", True),
    (r"\bgh[pousr]_[A-Za-z0-9]{20,}", "GitHub token", True),
    (r"\bgithub_pat_[A-Za-z0-9_]{20,}", "GitHub PAT", True),
    (r"\bxox[baprs]-[A-Za-z0-9\-]{10,}", "Slack token", True),
    (r"\bglpat-[A-Za-z0-9_\-]{16,}", "GitLab token", True),
    (r"-----BEGIN [A-Z ]*PRIVATE KEY-----", "私钥", True),
    (r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}", "JWT", True),
    (r"[?&](?:key|token|access_token|api_key|sig|signature|X-Amz-Signature)=[A-Za-z0-9%\-_.]{8,}",
     "URL 里的鉴权参数", True),
    (r"(?i)\b(?:password|passwd|pwd|secret|api[_\-]?key)\s*[:=]\s*[\"']?([^\s\"',;]{6,})",
     "明文口令/密钥赋值", True),
    (r"\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b",
     "内网 IP", False),
]

# 看起来像占位符的值不当密钥
PLACEHOLDER = re.compile(
    r"^(?:your|xxx|<|\*{3,}|\.{3}|changeme|example|placeholder|redacted|todo|string|number|boolean|null|undefined|env\.)",
    re.I,
)

INJECTION = re.compile(
    r"(忽略(之前|以上|前面).{0,6}(指令|提示)|ignore (all )?(previous|above) instructions"
    r"|你现在是|you are now|system prompt|<\s*system\s*>)",
    re.I,
)

TRACKING = re.compile(r"[?&](?:utm_[a-z]+|spm|ref|ref_src|fbclid|gclid|igshid|scene)=", re.I)

# 关联链接：[[标题]] / [[标题|显示文字]]，规则与应用前端 public/app.js 的 linkRefs 一致
WIKILINK = re.compile(r"\[\[([^\[\]|\n]{1,200})(?:\|([^\[\]\n]{1,200}))?\]\]")
ID_REF = re.compile(r"[（(]\s*id[：:]?\s*`?([0-9a-fA-F][0-9a-fA-F-]{7,40})`?\s*[）)]", re.I)
FENCE_BLOCK = re.compile(r"```[\s\S]*?```")
INLINE_CODE = re.compile(r"`[^`\n]*`")

# 正文外链：与应用前端 inlineMd 的渲染规则一致（仅 http(s) / mailto 会变成可点击链接）
MD_LINK = re.compile(r"\[([^\]\n]+)\]\(\s*<?([^()\s<>]+(?:\([^()\s]*\)[^()\s<>]*)*)>?\s*\)")
ANGLE_LINK = re.compile(r"<(https?://[^\s<>]+|mailto:[^\s<>]+)>", re.I)
BAD_SCHEME = re.compile(r"^(?:javascript|data|vbscript|file):", re.I)
HTML_ANCHOR = re.compile(r"<a\s[^>]*href\s*=", re.I)


def norm_title(s):
    """和应用一致：去首尾空白、连续空白压成一个、转小写。"""
    return re.sub(r"\s+", " ", str(s or "").strip()).lower()



def load(path):
    try:
        if path == "-":
            raw = sys.stdin.read()
        else:
            with open(path, "r", encoding="utf-8") as fh:
                raw = fh.read()
        return json.loads(raw)
    except Exception as exc:  # noqa: BLE001
        print("✗ 读不了输入：%s" % exc)
        sys.exit(2)


def check(note):
    errors, warns, oks = [], [], []

    title = str(note.get("title") or "").strip()
    content = str(note.get("content") or "").strip()
    category = str(note.get("category") or "").strip()
    kind = note.get("kind")
    status = note.get("status")
    source_url = str(note.get("source_url") or "").strip()
    tags = note.get("tags") or []

    # --- 必填 ---
    if not title:
        errors.append("缺 title")
    elif len(title) > 200:
        errors.append("title 超 200 字符（会被服务端截断）：%d" % len(title))
    elif len(title) < 6:
        warns.append("title 只有 %d 字，可能不好检索" % len(title))
    else:
        oks.append("title %d 字" % len(title))

    if not content:
        errors.append("缺 content")
    elif len(content) < 80:
        warns.append("content 只有 %d 字，是不是没抓到正文？" % len(content))
    else:
        oks.append("content %d 字" % len(content))

    # --- 枚举 ---
    if kind is not None and kind not in KINDS:
        errors.append("kind=%r 不在 %s" % (kind, "/".join(sorted(KINDS))))
    if status is not None and status not in STATUSES:
        errors.append("status=%r 不在 %s" % (status, "/".join(sorted(STATUSES))))
    if kind in (None, "doc") and source_url:
        warns.append("有 source_url 但 kind 是 doc —— 外部内容应传 clip")
    if kind == "clip" and not source_url:
        warns.append("kind=clip 但没有 source_url，笔记将无法溯源")

    # --- 分类 / 标签 ---
    if category and len(category) > 40:
        errors.append("category 超 40 字符（会被截断）")
    if not category:
        # 默认不分类是推荐做法，不算问题；只有「用户明确指定了分类却没传」才该提醒
        oks.append("未指定分类（按默认落「未分类」）")

    if not isinstance(tags, list):
        errors.append("tags 必须是数组")
        tags = []
    clean_tags = [str(t).strip().lstrip("#") for t in tags if str(t).strip()]
    if len(clean_tags) > 12:
        errors.append("tags %d 个，服务端只保留前 12 个" % len(clean_tags))
    long_tags = [t for t in clean_tags if len(t) > 30]
    if long_tags:
        errors.append("标签超 30 字符会被截断：%s" % ", ".join(long_tags))
    if len(clean_tags) < 3 and content:
        warns.append("标签只有 %d 个，建议 3–5 个" % len(clean_tags))
    seen = {}
    for t in clean_tags:
        key = t.lower()
        if key in seen:
            warns.append("标签重复（大小写不同）：%s / %s" % (seen[key], t))
        seen[key] = t

    # --- 来源链接 ---
    if source_url:
        if not re.match(r"^https?://", source_url, re.I):
            errors.append("source_url 不是 http(s)，服务端会静默丢弃：%s" % source_url[:60])
        if len(source_url) > 500:
            errors.append("source_url 超 500 字符（会被截断）")
        if TRACKING.search(source_url):
            warns.append("source_url 带追踪参数，建议先规范化（见 deduplication.md）")
        gh = re.match(r"^https?://(?:www\.)?github\.com/[^/]+/[^/]+/(tree|blob|releases|issues)/",
                      source_url, re.I)
        if gh:
            warns.append("GitHub 链接带子路径，建议收敛成 github.com/owner/repo")
        oks.append("source_url 格式正确")

    # --- 正文结构 ---
    if content:
        lines = content.splitlines()
        if lines and re.match(r"^#\s", lines[0]):
            errors.append("正文以 `# ` 开头 —— 应用把 # 也渲染成二级标题，改用 `## `")
        headings = [ln[3:].strip() for ln in lines if ln.startswith("## ")]
        if not headings:
            warns.append("正文没有 `## ` 小节，阅读体验和目录都会变差")
        else:
            oks.append("%d 个小节" % len(headings))
            # 空小节
            for idx, ln in enumerate(lines):
                if not ln.startswith("## "):
                    continue
                empty = True
                for nxt in lines[idx + 1:]:
                    if not nxt.strip():
                        continue
                    if nxt.startswith("## "):
                        break
                    empty = False
                    break
                if empty:
                    warns.append("空小节：%s" % ln[3:].strip())
        # 代码块语言
        fences = 0
        for ln in lines:
            if ln.strip().startswith("```"):
                fences += 1
                body = ln.strip()[3:].strip()
                if fences % 2 == 1 and not body:
                    warns.append("有代码块没标语言，不会高亮")
        if fences % 2 == 1:
            errors.append("代码块 ``` 数量是奇数，有未闭合的代码块")
        if re.search(r"^---\s*$", content, re.M):
            warns.append("正文里有 `---` 分隔线，容易和 get_note 的元信息分隔线混淆")
        if re.search(r"^(?:来源|原文)[:：]", content, re.M):
            warns.append("正文里写了「来源：」，应该放到 source_url 参数")
        if re.search(r"本文(主要)?(介绍|讨论|讲述)了", content):
            warns.append("开头像模板腔（「本文介绍了…」），改成直接说结论")
        if "TODO" in content or "待补充" in content:
            warns.append("正文含 TODO / 待补充 —— 确认是否该用 status=draft")

        # --- 关联链接 ---
        outside_code = INLINE_CODE.sub(" ", FENCE_BLOCK.sub(" ", content))
        links = WIKILINK.findall(outside_code)
        all_links = WIKILINK.findall(content)
        opens = content.count("[[")
        if opens > len(all_links):
            errors.append(
                "%d 个 [[ 没配成合法链接（需闭合 ]]、不含 [ ] | 换行、标题 ≤200 字），会原样渲染"
                % (opens - len(all_links))
            )
        if len(all_links) > len(links):
            warns.append("%d 个 [[ ]] 写在代码块/行内代码里，不参与关联" % (len(all_links) - len(links)))
        if len(links) > 4:
            warns.append("关联 %d 个，规则是 0–4 个强相关（见 linking.md）" % len(links))
        if links:
            self_key = norm_title(title)
            for raw_title, _label in links:
                if self_key and norm_title(raw_title) == self_key:
                    warns.append("链到自己（%s），不计入关联" % raw_title.strip())
                    break
            oks.append("%d 个关联链接" % len(links))
        if ID_REF.search(content):
            warns.append("正文用「（id xxx）」交代关联，应改写成 [[标题]] 或 [[id:uuid]]")

        # --- 正文外部链接 ---
        ext_links = MD_LINK.findall(outside_code) + [(u, u) for u in ANGLE_LINK.findall(outside_code)]
        bad_scheme = sorted({u for _, u in ext_links if BAD_SCHEME.match(u.strip())})
        if bad_scheme:
            warns.append(
                "正文外链用了不支持的协议（仅 http(s)/mailto 会渲染成可点击链接）：%s"
                % bad_scheme[0][:60]
            )
        good_links = [u for _, u in ext_links if not BAD_SCHEME.match(u.strip())]
        if good_links:
            oks.append("%d 个正文超链接" % len(good_links))
        if HTML_ANCHOR.search(outside_code):
            warns.append("正文里有 HTML <a> 标签，阅读页会转义成纯文本；请改用 [文字](https://...)")

    # --- 敏感信息与注入残留 ---
    haystack = content + "\n" + source_url + "\n" + " ".join(clean_tags)
    for pattern, label, is_error in SECRET_PATTERNS:
        for m in re.finditer(pattern, haystack):
            snippet = m.group(0)
            value = m.group(1) if m.groups() else snippet
            if PLACEHOLDER.match(str(value)):
                continue
            (errors if is_error else warns).append(
                "%s：%s" % (label, snippet[:40].replace("\n", " "))
            )
            break
    if INJECTION.search(content):
        warns.append("正文含疑似提示词注入语句，确认没有被写进来（见 security-rules.md）")

    return errors, warns, oks


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:  # noqa: BLE001
        pass

    path = sys.argv[1] if len(sys.argv) > 1 else "-"
    note = load(path)
    if not isinstance(note, dict):
        print("✗ 顶层必须是对象")
        return 2

    errors, warns, oks = check(note)

    for line in oks:
        print("✓ %s" % line)
    for line in warns:
        print("⚠ %s" % line)
    for line in errors:
        print("✗ %s" % line)

    print("-" * 40)
    if errors:
        print("不能写入：%d 个错误，%d 个警告" % (len(errors), len(warns)))
        return 1
    if warns:
        print("可以写入，但有 %d 个警告，先看一眼" % len(warns))
        return 0
    print("校验通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
