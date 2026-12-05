import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docsDir = path.join(packageDir, 'docs');
const tempDir = fs.mkdtempSync(path.join(packageDir, '.doc-examples-'));
const examples = [];
//
try {
  for (const name of fs.readdirSync(docsDir).filter((file) => file.endsWith('.md'))) {
    const content = fs.readFileSync(path.join(docsDir, name), 'utf8');
    for (const match of content.matchAll(/```ts\s*\n([\s\S]*?)```/g)) {
      examples.push({ name, source: match[1] });
    }
  }

  if (!examples.length) throw new Error('No TypeScript documentation examples were found.');
  const files = examples.map((example, index) => {
    const file = path.join(tempDir, `example-${index + 1}.mts`);
    fs.writeFileSync(file, example.source);
    return file;
  });
  const compiler = path.join(packageDir, '../../node_modules/typescript/bin/tsc');
  execFileSync(process.execPath, [compiler, '--noEmit', '--strict', '--skipLibCheck', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', '--types', 'node', ...files], { cwd: packageDir, stdio: 'inherit' });
  process.stdout.write(`Compiled ${examples.length} Chezcord documentation examples.\n`);
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
