import { createHash, randomUUID } from 'node:crypto'
import { open } from 'node:fs/promises'
import { isAbsolute } from 'node:path'

export const inlineBytes = 32 * 1024
const pageBytes = inlineBytes / 4
const reader = 'vulcan_skills_read'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

// Offsets are byte positions. A continuation must never split a UTF-8 sequence.
// 偏移量按字节计算，续读不能从 UTF-8 字符中间开始。
function boundary(bytes, end) {
  while ((bytes[end] & 0xc0) === 0x80) end--
  return end
}

export function createResultStore(saveText) {
  const handles = new Map()
  const tool = {
    name: reader,
    description: 'Read a large VulcanSkills result in this session. Start at byte 0 and use nextOffset until null. Concatenate text fields before parsing JSON.',
    parameters: {
      type: 'object', additionalProperties: false, required: ['resultId'],
      properties: { resultId: { type: 'string' }, offset: { type: 'integer', minimum: 0 } },
    },
    async execute({ resultId, offset = 0 }, { sessionId, signal }) {
      const item = handles.get(resultId)
      if (!item || item.owner !== sessionId) throw new Error('Skill result is unavailable in this session.')
      const page = item.pages.get(offset)
      if (!page) throw new Error('Use zero or the nextOffset returned by the previous page.')
      // No path input. Check the exact saved bytes even if a local file has been replaced.
      // 不接受路径参数，即使本地文件被替换，也只能读取原始结果。
      const file = await open(item.path, 'r')
      try {
        const stat = await file.stat()
        if (!stat.isFile() || stat.size !== item.size) throw new Error('Skill result changed.')
        const bytes = Buffer.alloc(page.end - offset)
        let read = 0
        while (read < bytes.length) {
          signal.throwIfAborted()
          const { bytesRead } = await file.read(bytes, read, bytes.length - read, offset + read)
          if (!bytesRead) throw new Error('Incomplete skill result.')
          read += bytesRead
        }
        if (digest(bytes) !== page.hash) throw new Error('Skill result changed.')
        return { text: bytes.toString('utf8'), nextOffset: page.end === item.size ? null : page.end }
      } finally {
        await file.close()
      }
    },
  }

  async function retain(value, { sessionId, callId }, toolName) {
    const text = typeof value === 'string' ? value : JSON.stringify(value)
    if (Buffer.byteLength(text) <= inlineBytes) return value
    const owner = sessionId
    if (!owner) throw new Error('Skill results require a session.')
    const ref = await saveText({ sessionId, toolName, callId, text, format: typeof value === 'string' ? 'txt' : 'json' })
    const bytes = Buffer.from(text)
    const preview = pageBytes / 4
    const result = {
      truncated: true, bytes: bytes.length, format: typeof value === 'string' ? 'text' : 'json',
      head: bytes.toString('utf8', 0, boundary(bytes, preview)),
      tail: bytes.toString('utf8', boundary(bytes, bytes.length - preview)),
      locator: ref.locator, retrievalHint: ref.retrievalHint,
    }
    if (!isAbsolute(ref.locator)) return result
    const resultId = randomUUID()
    if (handles.size >= 512) handles.delete(handles.keys().next().value)
    // Index once, then verify only the requested page, even for single-line JSON.
    // 一次建立分段索引，读取时只校验所需的片段，单行 JSON 同样适用。
    const pages = new Map()
    for (let start = 0; start < bytes.length;) {
      const end = boundary(bytes, Math.min(bytes.length, start + pageBytes))
      pages.set(start, { end, hash: digest(bytes.subarray(start, end)) })
      start = end
    }
    handles.set(resultId, { owner, path: ref.locator, size: bytes.length, pages })
    return { ...result, resultId, readTool: reader }
  }
  return { retain, tool }
}
