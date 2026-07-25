/**
 * 打包可加载的 Chrome 扩展产物到 dist/
 * 仅包含运行时：manifest / icons / assets / src
 */
import { mkdirSync, rmSync, cpSync, readFileSync, existsSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { execFileSync } from 'child_process'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'))
const version = manifest.version || '0.0.0'
const distDir = join(root, 'dist')
const staging = join(distDir, 'extension')
const zipName = `arcarum-dungeon-v${version}.zip`
const zipPath = join(distDir, zipName)

mkdirSync(distDir, { recursive: true })
rmSync(staging, { recursive: true, force: true })
mkdirSync(staging, { recursive: true })

for (const name of ['manifest.json', 'icons', 'assets', 'src']) {
  const from = join(root, name)
  if (!existsSync(from)) {
    throw new Error(`missing required path: ${name}`)
  }
  cpSync(from, join(staging, name), { recursive: true })
}

rmSync(zipPath, { force: true })

// Prefer tar (Git for Windows / BSD) for cross-platform zip without PowerShell quirks
try {
  execFileSync('tar', ['-a', '-cf', zipPath, '-C', staging, '.'], {
    stdio: 'inherit',
  })
} catch {
  // Fallback: PowerShell Compress-Archive
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${staging}\\*' -DestinationPath '${zipPath}' -Force`,
    ],
    { stdio: 'inherit' },
  )
}

console.log(`packed: ${zipPath}`)
