-- Migration number: 0006 	 2026-12-19T12:00:00.000Z
--
-- 多 MCP 密钥：每条密钥对应一台接入设备，可分别创建 / 重置 / 删除
-- 旧版单个 app_settings.mcp_key 迁成一条「默认设备」密钥，升级后原有客户端地址继续可用。
-- 幂等：IF NOT EXISTS + INSERT OR IGNORE，重复执行不会多插或覆盖。

CREATE TABLE IF NOT EXISTS mcp_keys (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL DEFAULT '',
  key          TEXT NOT NULL UNIQUE,
  created_at   TEXT NOT NULL,
  last_used_at TEXT,
  last_used_ip TEXT
);

CREATE INDEX IF NOT EXISTS idx_mcp_keys_created ON mcp_keys(created_at DESC);

INSERT OR IGNORE INTO mcp_keys (id, name, key, created_at)
SELECT
  'mk_default',
  '默认设备',
  value,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM app_settings
WHERE key = 'mcp_key' AND value IS NOT NULL AND value <> '';

DELETE FROM app_settings WHERE key = 'mcp_key';
