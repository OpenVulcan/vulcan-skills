import { open } from 'node:fs/promises'
import { packageFile } from './support.js'

// A fixed optional file also works with strict, older manifest readers. Never load a URL or SVG.
// 固定的可选文件兼容旧清单，禁止远程图标和 SVG。
export async function skillIcon(root) {
  let file
  try {
    file = await open(await packageFile(root, 'assets/skill.png'), 'r')
    const stat = await file.stat()
    if (!stat.isFile() || stat.size < 33 || stat.size > 128 * 1024) return
    const bytes = Buffer.alloc(stat.size)
    const { bytesRead } = await file.read(bytes)
    if (bytesRead !== stat.size || bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
        bytes.readUInt32BE(8) !== 13 || bytes.toString('latin1', 12, 16) !== 'IHDR') return
    const width = bytes.readUInt32BE(16)
    const height = bytes.readUInt32BE(20)
    if (!width || !height || Math.max(width, height) > 512) return
    return 'data:image/png;base64,' + bytes.toString('base64')
  } catch {
    // A missing or unreadable icon cannot prevent skill registration.
    // 图标缺失或无法读取不阻止技能注册。
    return undefined
  } finally {
    await file?.close()
  }
}
