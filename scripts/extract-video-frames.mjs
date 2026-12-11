import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('./extract-video-frames.py', import.meta.url));
const args = process.argv.slice(2);
const python = process.env.VIDEO_PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
try {
  const result = spawnSync(python, [helper, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || '本地录像读取失败');
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(result.stdout);
  } else {
    const { inputPath, ...source } = JSON.parse(result.stdout);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(inputPath)) hash.update(chunk);
    console.log(JSON.stringify({ ...source, sha256: hash.digest('hex') }, null, 2));
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
