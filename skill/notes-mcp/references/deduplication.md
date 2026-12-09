# 判重与重复处理

## 为什么不能「搜 URL」

**两个搜索工具都搜不到 `source_url`**（`search_notes` 只 LIKE 标题+正文；`search_notes_advanced` 的 FTS 索引里也没有 URL）。所以「拿 URL 去搜」永远搜不到，这不是搜索没做好，是索引范围如此。

可行的判重链是：**规范化的标题关键词 → 候选列表 → `get_note` 核对 `source_url`**。

## 第一步：把 URL 规范化成 key

用来比较「是不是同一个来源」，不是用来搜索。

```
输入                                    key
──────────────────────────────────────  ───────────────────────────
https://github.com/owner/repo/tree/main  github.com/owner/repo
https://github.com/Owner/Repo.git        github.com/owner/repo
https://github.com/owner/repo?tab=readme github.com/owner/repo
http://www.github.com/owner/repo/        github.com/owner/repo
https://raw.githubusercontent.com/o/r/HEAD/README.md   github.com/o/r
https://example.com/post/?utm_source=x&utm_medium=y    example.com/post
https://example.com/post#section-2       example.com/post
https://example.com:443/post/            example.com/post
```

规则，按顺序做：

1. 展开短链。`t.co` / `bit.ly` / `xhslink` 这类先跟随重定向拿到真实地址，再规范化。拿不到就退化成标题判重，并在回报里说「短链未能展开」。
2. 协议归一：一律当 `https`，不参与比较。
3. host 小写，去掉 `www.`、去掉默认端口（`:80` / `:443`）。
4. GitHub 专项：
   - `github.com/{owner}/{repo}/...` 只保留前两段，owner 和 repo 都转小写（GitHub 不区分大小写）。
   - 丢掉 `/tree/*`、`/blob/*`、`/releases*`、`/issues*`、`/pulls*`、`/commits*`、`/stargazers`、`?tab=*`。
   - 去掉 `.git` 后缀。
   - `raw.githubusercontent.com/{o}/{r}/*` 和 `codeload.github.com` 都映射回 `github.com/{o}/{r}`。
   - `gist.github.com/{user}/{id}` 保留完整路径。
5. 去 query 里的追踪参数：`utm_*`、`ref`、`ref_src`、`spm`、`from`、`share`、`fbclid`、`gclid`、`_hsenc`、`igshid`、`scene`。**其余 query 保留**（很多站点用 `?p=123`、`?id=456` 定位文章）。
6. 去 fragment（`#...`）。锚点不影响身份。
7. 去末尾 `/`。
8. 文章类保留完整 path；`/index.html`、`/index.php` 结尾的去掉。

判等：key 完全一致 = 同一来源。

## 第二步：造搜索词

因为搜不到 URL，只能靠**标题里通常带着的标识**。每组内容最多 3 次检索（有 `search_notes_advanced` 就用它，能顺带按标签/类型收窄），`limit` 传 10；命中后 `get_note` 核对 `source_url` 再下结论。

| 内容 | 搜索词（按优先级） |
| --- | --- |
| GitHub 仓库 | ① `owner/repo` ② `repo` 名 ③ owner 名 |
| 文章 | ① 标题里 2–4 个字的实词 ② 站点名 + 主题词 |
| 产品 | ① 产品名 ② 产品名 + 用途词 |
| 视频 | ① 标题关键词 ② UP 主/频道名 |
| 代码片段 | ① 函数名 / 关键 API ② 语言 + 用途 |
| 想法 | ① 核心名词 ② 已写过的相近标题 |

搜索词要短。`search_notes` 走 `LIKE` 子串匹配、`search_notes_advanced` 走 FTS（中文按字序短语、英文按词），**两边整句都难命中**；英文也别带标点。

## 第三步：核对候选

对命中的前 3 篇逐篇 `get_note`，从返回的元信息里读 `原文：` 那一行，用第一步的规则规范化后对比。

- 命中里只有标题像、没有 `source_url` → 不能判定重复，把标题和 id 报给用户，让他决定。
- 候选超过 3 篇 → 只核对前 3，剩下的在回报里点名。

## 第四步：按结论处理

| 情况 | 判定 | 动作 |
| --- | --- | --- |
| key 相同，正文结构也差不多 | 完全重复 | 不写。报「已存在《标题》，id xxx，更新于 yyy」，问「合并更新 / 跳过」 |
| key 相同，但仓库出了新版本 / 有新特性 | 需要更新 | 走修订流程：`get_note` → 在原文里合并新信息 → `update_note`（追加 `## 更新（YYYY-MM）` 小节，不删旧内容） |
| key 不同，但标题几乎一样（转载、镜像站） | 同文异源 | 只建一篇，`source_url` 用**原始来源**；已有那篇要补一句转载出处就 `update_note` 追加。别建两篇 |
| 同一仓库，一个是仓库页一个是 README raw 链接 | 完全重复 | 都归一到 `github.com/owner/repo`，不新建 |
| 标题相似但主题不同（同系列第 2 篇） | 不重复 | 正常新建，标题带区分词 |
| 没命中 | 新内容 | 正常新建 |

用户明确说「就要存第二篇」时照做，但回报里必须带上已有那篇的 id，并建议之后合并 —— 决定权在用户。

## 判重顺带做关联

同一批判重搜索的结果有两个用途，别浪费，也别为关联再全库翻一遍：

| 命中情况 | 判重结论 | 关联上的用法 |
| --- | --- | --- |
| key 相同 | 重复，要合并 | **不是关联对象**。要合并的是同一篇，链过去会变成自我循环 |
| key 不同但主题相近（同类工具、上下游、同系列） | 不重复 | **候选关联对象**，记下标题和 id |
| key 不同且无关 | 不重复 | 丢掉 |
| 没命中任何东西 | 新内容 | 判重搜索词通常太窄，可再补 1–2 次主题词搜索找关联对象（`linking.md`） |

- 关联看的是**内容主题**，不是规范化的 key —— URL 归一那套规则只服务判重。
- 搜索预算：判重的 2–3 次已经花掉了，关联最多再补 2 次，总数别超过 5 次。
- 挑出来的标题要**原样留着**（大小写、空格、` —— ` 都别改），写正文时直接搬进 `[[ ]]`；改一个字就变「未找到」。

## 批内判重（一次多个链接）

同一轮里给出的链接，写之前先在会话里维护一张表：

```
key                          → 已建 id / 状态
github.com/owner/repo        → 07a7d9b6…（已建）
example.com/post             → 待建
```

- 每写一篇立刻登记，后一篇先查表再搜库。
- 同一批里同一个仓库的不同链接（`/tree/main`、`/blob/...`、带 `?tab=`）→ 合并成一篇，用仓库主页做 `source_url`。
- 一个链接指向另一个链接的内容（README 里推荐的子项目）→ 只按用户给的那个建，另一个当正文里的引用提一句。
- 批内互相关联：**后写的链前面已建好的**（标题确定、id 也有了）。前面那篇不预链还没写入的笔记 —— 中间态会显示「未找到」。双向不用管，应用按反链自动显示。

## 搜不到但用户坚持「我存过」

两个搜索接口都有盲区（**都不搜 URL**），所以「搜不到」不等于「没有」。老实说清：

> 搜「xxx」没命中。可能因为笔记标题不是这个说法 —— 你记得大概是哪类内容吗（分类或标签），我再搜一次。

再给一次带分类的搜索，仍没有就按新内容建，并在回报里提一句「如果之前存过，可能是标题不同，可以把 id 发我合并」。

## 不要做的

- 不要拉全库再自己比对（`list_notes` 虽然能翻页，判重也不该这么干）—— 又慢又烧上下文，且只能发现「标题一样」这种最粗的重复。
- 不要在没 `get_note` 核对的情况下宣布「这是重复的」。
- 不要为了「避免重复」而跳过判重直接覆盖 —— 覆盖前必须先读。
