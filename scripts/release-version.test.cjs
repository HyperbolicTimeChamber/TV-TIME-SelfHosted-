const test = require('node:test');
const assert = require('node:assert');
const { decideMainVersion, nextStagingVersion } = require('./release-version.cjs');

test('inherits staging number that came in with the merge', () => {
  assert.strictEqual(decideMainVersion({ prev: '1.3.1', head: '1.3.2', flag: '' }), '1.3.2');
  assert.strictEqual(decideMainVersion({ prev: '1.3.9', head: '1.4.0', flag: '' }), '1.4.0');
});
test('hotfix straight on main patch-bumps prev', () => {
  assert.strictEqual(decideMainVersion({ prev: '1.3.1', head: '1.3.1', flag: '' }), '1.3.2');
  assert.strictEqual(decideMainVersion({ prev: '1.3.1', head: '1.2.0', flag: '' }), '1.3.2');
});
test('minor and major flags bump prev', () => {
  assert.strictEqual(decideMainVersion({ prev: '1.3.1', head: '1.3.2', flag: 'minor' }), '1.4.0');
  assert.strictEqual(decideMainVersion({ prev: '1.3.1', head: '1.3.2', flag: 'major' }), '2.0.0');
});
test('semver compare is numeric, not lexical', () => {
  assert.strictEqual(decideMainVersion({ prev: '1.3.9', head: '1.3.10', flag: '' }), '1.3.10');
});
test('staging is main + 1 patch', () => {
  assert.strictEqual(nextStagingVersion({ main: '1.3.2', staging: '1.3.2' }), '1.3.3');
  assert.strictEqual(nextStagingVersion({ main: '1.4.0', staging: '1.3.2' }), '1.4.1');
});
test('staging never goes lower than its current version', () => {
  assert.strictEqual(nextStagingVersion({ main: '1.3.2', staging: '1.5.0' }), '1.5.0');
});
test("staging keeps its own build number when main's comes in with the merge", () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'release-'));
  const app = path.join(dir, 'app');
  fs.mkdirSync(app);
  const v = '"version": "1.4.0"';
  fs.writeFileSync(path.join(app, 'app.json'), `{"expo": {${v}, "ios": {"buildNumber": "94"}, "android": {"versionCode": 94}}}`);
  fs.writeFileSync(path.join(app, 'package.json'), `{${v}}`);
  fs.writeFileSync(path.join(app, 'package-lock.json'), `{${v}, "packages": {"": {${v}}}}`);
  const run = (...extra) => {
    const args = [path.join(__dirname, 'release-version.cjs'), 'staging', '--main', '1.4.0', '--dir', dir, ...extra];
    require('node:child_process').execFileSync('node', args);
    const { expo } = JSON.parse(fs.readFileSync(path.join(app, 'app.json'), 'utf8'));
    return [expo.version, expo.android.versionCode, expo.ios.buildNumber];
  };
  assert.deepStrictEqual(run('--build', '118'), ['1.4.1', 118, '118']);
  // Never lower than what is there
  assert.deepStrictEqual(run('--build', '100'), ['1.4.1', 118, '118']);
  fs.rmSync(dir, { recursive: true });
});
