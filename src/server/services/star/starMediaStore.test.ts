import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { readStarTask } from './starMediaStore.js'

// 「配置目录 cc-haha 改名并迁移数据」: a task saved before the app folder was
// renamed keeps `…/cc-haha/star/outputs/…` in its record; the library and the
// file route must find the image where the rename put it.
describe('media task records written before the app folder rename', () => {
  const saved = process.env.CLAUDE_CONFIG_DIR
  let root = ''

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'star-media-paths-'))
    process.env.CLAUDE_CONFIG_DIR = root
  })

  afterEach(() => {
    if (saved === undefined) delete process.env.CLAUDE_CONFIG_DIR
    else process.env.CLAUDE_CONFIG_DIR = saved
    rmSync(root, { recursive: true, force: true })
  })

  test('read with the renamed folder in their output and save paths', () => {
    const tasks = join(root, 'star-agent', 'star', 'tasks')
    mkdirSync(tasks, { recursive: true })
    const legacyOutputs = join(root, 'cc-haha', 'star', 'outputs')
    const chosenFolder = join(root, 'Pictures')
    writeFileSync(join(tasks, 'mabc123def.json'), JSON.stringify({
      id: 'mabc123def',
      kind: 'image',
      status: 'succeeded',
      createdAt: 1,
      updatedAt: 1,
      saveDir: legacyOutputs,
      outputs: [
        { url: 'https://cdn.example.test/a.png', file: join(legacyOutputs, 'image-a.png') },
        { url: 'https://cdn.example.test/b.png', file: join(chosenFolder, 'image-b.png') },
        { url: 'https://cdn.example.test/c.png' },
      ],
    }))

    const task = readStarTask('mabc123def')

    expect(task?.saveDir).toBe(join(root, 'star-agent', 'star', 'outputs'))
    expect(task?.outputs.map(output => output.file)).toEqual([
      join(root, 'star-agent', 'star', 'outputs', 'image-a.png'),
      join(chosenFolder, 'image-b.png'),
      undefined,
    ])
  })
})
