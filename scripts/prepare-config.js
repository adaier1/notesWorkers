#!/usr/bin/env node
/**
 * 部署前配置注入 + 自检（在 GitHub Actions 和本地都可以跑）
 *
 *   node scripts/prepare-config.js        # 本地：占位符 -> 环境变量 D1_DATABASE_ID
 *   node scripts/prepare-config.js --ci   # CI：额外强制校验 API Token / Account ID / SESSION_SECRET
 *
 * 做的事：
 *   1. 把 wrangler.jsonc 里的 __D1_DATABASE_ID__ 换成真实 D1 数据库 id（只改运行环境里的文件）
 *   2. 校验配置本身：D1 绑定 DB、database_name、migrations_dir、静态资源目录
 *   3. 校验迁移目录：至少一个迁移、文件名符合 Wrangler 的「数字前缀」约定
 *   4. --ci 时校验三个部署密钥是否就位且长度合理
 *
 * 任何一项不通过就以退出码 1 结束，让流水线在「部署前」停住，而不是部署完才发现跑不起来。
 */

import fs from "node:fs";
import path from "node:path";

const CONFIG_PATH = "wrangler.jsonc";
const PLACEHOLDER = "__D1_DATABASE_ID__";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIGRATION_FILE_RE = /^(\d+)[_-].+\.sql$/i;

const isCI = process.argv.includes("--ci") || process.env.CI === "true";
const problems = [];
const done = [];

function fail(message, hint) {
  problems.push(hint ? `${message}\n      ↳ ${hint}` : message);
}

/** JSONC -> JSON（处理 // 与 块注释，且不会误伤字符串里的斜杠） */
function stripJsonComments(text) {
  let out = "";
  let inString = false;
  let inLine = false;
  let inBlock = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inLine) {
      if (ch === "\n") {
        inLine = false;
        out += ch;
      }
      continue;
    }
    if (inBlock) {
      if (ch === "*" && next === "/") {
        inBlock = false;
        i++;
      }
      continue;
    }
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      inLine = true;
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlock = true;
      i++;
      continue;
    }
    out += ch;
  }
  return out;
}

function parseConfig(raw) {
  const cleaned = stripJsonComments(raw);
  try {
    return JSON.parse(cleaned);
  } catch {
    // 容忍 JSONC 常见的尾逗号，再解析一次
    return JSON.parse(cleaned.replace(/,\s*([}\]])/g, "$1"));
  }
}

// ---------------------------------------------------------------- 1. D1 id
function resolveDatabaseId(raw) {
  const envId = (process.env.D1_DATABASE_ID || "").trim();
  const hasPlaceholder = raw.includes(PLACEHOLDER);

  if (hasPlaceholder) {
    if (!envId) {
      fail(
        "wrangler.jsonc 里还是占位符 __D1_DATABASE_ID__，但没有提供 D1_DATABASE_ID",
        isCI
          ? "GitHub → Settings → Secrets and variables → Actions → Variables 里加 D1_DATABASE_ID"
          : "本地发布：D1_DATABASE_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx npm run deploy"
      );
      return raw; // 继续跑其余检查，一次把问题都报出来
    }
    if (!UUID_RE.test(envId)) {
      fail(
        `D1_DATABASE_ID 格式不对：「${envId}」`,
        "形如 1a2b3c4d-1111-2222-3333-444455556666，用 npx wrangler d1 list 可查"
      );
      return raw;
    }
    const next = raw.split(PLACEHOLDER).join(envId);
    fs.writeFileSync(CONFIG_PATH, next);
    done.push(`D1 database_id 已注入（${envId.slice(0, 8)}…，仅写入本次运行环境）`);
    return next;
  }

  // 已经是真实 id（本地开发常见）：校验但不改动文件
  const m = raw.match(/"database_id"\s*:\s*"([^"]*)"/);
  const existing = m ? m[1] : "";
  if (!UUID_RE.test(existing)) {
    fail(
      `wrangler.jsonc 里没有占位符，且 database_id 不是合法 id：「${existing}」`,
      `改回 "${PLACEHOLDER}"，由脚本注入`
    );
    return raw;
  }
  done.push(`wrangler.jsonc 已是真实 database_id（${existing.slice(0, 8)}…），跳过替换`);
  return raw;
}

// ---------------------------------------------------------------- 2. 配置结构
function checkConfig(raw) {
  if (!raw) return null;

  let config;
  try {
    config = parseConfig(raw);
  } catch (err) {
    fail(`wrangler.jsonc 解析失败：${err.message}`, "检查是否有漏掉的逗号或括号");
    return null;
  }

  const list = Array.isArray(config.d1_databases) ? config.d1_databases : [];
  const db = list.find((item) => item && item.binding === "DB");
  if (!db) {
    fail(
      "wrangler.jsonc 缺少 binding 为 DB 的 D1 配置",
      "Worker 里用 env.DB 拿数据库，binding 不能改名"
    );
  } else {
    if (db.database_id === PLACEHOLDER) {
      // 占位符没替换的问题上面已报过，这里不重复刷屏
    } else if (!UUID_RE.test(String(db.database_id || ""))) {
      fail(`D1 database_id 未就绪：「${db.database_id}」`);
    } else {
      done.push(`D1 绑定 env.DB → ${db.database_name || "(未命名)"}`);
    }
    if (!db.database_name) fail("D1 配置缺少 database_name");

    const migrationsDir = db.migrations_dir;
    if (!migrationsDir) {
      fail(
        "D1 配置缺少 migrations_dir",
        '补上 "migrations_dir": "migrations"，否则 wrangler d1 migrations apply 找不到迁移'
      );
    } else if (!fs.existsSync(migrationsDir)) {
      fail(`migrations_dir 指向的目录不存在：${migrationsDir}`);
    } else {
      const files = fs
        .readdirSync(migrationsDir)
        .filter((name) => name.toLowerCase().endsWith(".sql"))
        .sort();
      if (files.length === 0) {
        fail(`迁移目录 ${migrationsDir}/ 里没有 .sql 文件`);
      } else {
        done.push(`迁移目录 ${migrationsDir}/：${files.length} 个文件（${files[0]} … ${files[files.length - 1]}）`);
        const bad = files.filter((name) => !MIGRATION_FILE_RE.test(name));
        if (bad.length) {
          fail(
            `迁移文件名不符合 Wrangler 约定：${bad.join("、")}`,
            "必须是「数字前缀 + 下划线 + 名字.sql」，例如 0002_add_source.sql"
          );
        }
      }
    }
  }

  const assetsDir = config.assets && config.assets.directory;
  if (!assetsDir) fail("wrangler.jsonc 缺少 assets.directory（前端静态资源）");
  else if (!fs.existsSync(assetsDir)) fail(`静态资源目录不存在：${assetsDir}`);
  else done.push(`静态资源目录 ${assetsDir} 就绪`);

  if (!config.main) fail("wrangler.jsonc 缺少 main（Worker 入口）");

  return config;
}

// ---------------------------------------------------------------- 3. CI 密钥
function checkSecrets(config) {
  if (!isCI) return;

  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
  if (!apiToken) {
    fail(
      "缺少 CLOUDFLARE_API_TOKEN",
      "GitHub → Settings → Secrets and variables → Actions → Secrets 里添加"
    );
  } else if (apiToken.length < 30) {
    fail("CLOUDFLARE_API_TOKEN 长度异常，可能复制不全");
  } else {
    done.push("CLOUDFLARE_API_TOKEN 已就位");
  }

  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  if (!accountId) {
    fail(
      "缺少 CLOUDFLARE_ACCOUNT_ID",
      "GitHub → Settings → Secrets and variables → Actions → Variables 里添加（32 位十六进制）"
    );
  } else if (!/^[0-9a-f]{32}$/i.test(accountId)) {
    fail(
      `CLOUDFLARE_ACCOUNT_ID 格式不对：「${accountId}」`,
      "是控制台 URL 里 dash.cloudflare.com/<这一段> 的 32 位十六进制"
    );
  } else {
    done.push("CLOUDFLARE_ACCOUNT_ID 已就位");
  }

  const sessionSecret = (process.env.SESSION_SECRET || "").trim();
  if (!sessionSecret) {
    fail(
      "缺少 SESSION_SECRET",
      "GitHub → Secrets 里添加，值用 openssl rand -hex 32 生成"
    );
  } else if (sessionSecret.length < 32) {
    fail(
      `SESSION_SECRET 太短（${sessionSecret.length} 字符，建议 ≥ 32）`,
      "用 openssl rand -hex 32 生成 64 位十六进制"
    );
  } else {
    done.push("SESSION_SECRET 已就位");
  }

  if (config && config.name) done.push(`Worker 名称：${config.name}`);
}

// ---------------------------------------------------------------- 执行
function main() {
  if (!fs.existsSync(CONFIG_PATH)) {
    console.error(`✗ 找不到 ${CONFIG_PATH}，请在仓库根目录运行`);
    process.exit(1);
  }

  const raw = fs.readFileSync(CONFIG_PATH, "utf8");
  const withId = resolveDatabaseId(raw);
  const config = checkConfig(withId);
  checkSecrets(config);

  for (const line of done) console.log(`  ✓ ${line}`);

  if (problems.length) {
    console.error(`\n✗ 部署前检查未通过（${problems.length} 项）：\n`);
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error("\n已中止，未执行任何 Cloudflare 操作。\n");
    process.exit(1);
  }

  console.log(`\n✓ 部署前检查全部通过${isCI ? "（CI 模式）" : ""}\n`);
}

main();
