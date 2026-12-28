import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const { vectors } = JSON.parse(readFileSync(new URL('js/test-vectors.json', root), 'utf8'));
const commands = [['./rainsum'], [process.execPath, 'js/rainsum.mjs']];

function run([bin, ...prefix], args, input = '', expectFailure = false) {
  const result = spawnSync(bin, [...prefix, ...args], { cwd: root, input, encoding: 'utf8' });
  if (result.error) throw result.error;
  const label = [bin, ...prefix, ...args].join(' ');
  assert.equal(result.signal, null, label);
  if (expectFailure) {
    assert.notEqual(result.status, 0, label);
    assert.match(result.stderr, /size/i, label);
    assert.equal(result.stdout, '', label);
  } else {
    assert.equal(result.status, 0, `${label}: ${result.stderr}`);
  }
  return result.stdout;
}

for (const command of commands) {
  // Pin the default against a published digest, even if both CLIs change together.
  const sample = vectors.find(v =>
    v.algorithm === 'rainbow' && v.bits === 256 && v.seed === '0' && v.message === '');
  assert.equal(run(command, []), `${sample.hex} stdin\n`);

  for (const algorithm of ['rainbow', 'rainbow2', 'rainstorm']) {
    const widths = algorithm === 'rainstorm' ? [64, 128, 256, 512] : [64, 128, 256];
    for (const bits of widths) {
      const rows = vectors.filter(v => v.algorithm === algorithm && v.bits === bits && v.seed === '0');
      const label = `${command.join(' ')} ${algorithm}-${bits}`;
      assert.equal(new Set(rows.map(v => v.message)).size, 7, label);
      const expected = rows.map(v => `${v.hex} ${JSON.stringify(v.message)}\n`).join('');
      assert.equal(run(command, ['-t', '-a', algorithm, '-s', String(bits)]), expected, label);
    }
  }
  run(command, ['-a', 'rainbow', '-s', '512'], '', true);
  run(command, ['-a', 'rainbow2', '-s', '512', '-t'], '', true);
  run(command, ['-s', '0'], '', true);

  // Node can supply stdin via a socket. Pin the result to the same bytes read from a file.
  const binary = Buffer.from([0, 1, 127, 128, 255, 0]);
  const args = ['-a', 'rainbow2', '-s', '128', '--seed', '42'];
  assert.equal(run(command, args, binary), '5d95def2554038b54fb05ced257e7040 stdin\n');
}

console.log('PASS: Both CLIs match all 10 algorithm/size pairs, defaults and seeded binary input.');
