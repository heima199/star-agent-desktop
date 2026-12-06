import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import * as fs from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import { handleApiRequest } from '../router.js'

// 语音输入已移除：服务端不再提供 /api/voice/*（目录、偏好、模型下载、转写）。
// 旧客户端或脚本再访问这些地址只会得到普通的 404，不会触发模型下载、写偏好或拉起识别进程。
let tmpDir: string
let originalConfigDir: string | undefined

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'voice-api-removed-'))
  originalConfigDir = process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR = tmpDir
})

afterEach(async () => {
  if (originalConfigDir === undefined) delete process.env.CLAUDE_CONFIG_DIR
  else process.env.CLAUDE_CONFIG_DIR = originalConfigDir
  await fs.rm(tmpDir, { recursive: true, force: true })
})

describe('removed voice input API', () => {
  test.each([
    ['GET', '/api/voice/catalog'],
    ['PUT', '/api/voice/preferences'],
    ['POST', '/api/voice/providers/sensevoice-local/prepare'],
    ['DELETE', '/api/voice/providers/sensevoice-local/assets'],
    ['POST', '/api/voice/transcribe?provider=sensevoice-local&language=zh'],
  ])('%s %s answers 404 without touching the config directory', async (method, pathname) => {
    const url = new URL(pathname, 'http://127.0.0.1:3456')
    const body = method === 'GET' || method === 'DELETE' ? undefined : '{}'
    const response = await handleApiRequest(new Request(url, { method, body }), url)

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'Not Found', message: 'Unknown API resource: voice' })
    // 没有写下任何语音数据或偏好文件。
    expect(await fs.readdir(tmpDir)).toEqual([])
  })
})
