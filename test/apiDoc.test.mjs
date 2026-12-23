// apidoc comment parser and the generated HTML page (src/apiDoc.ts).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHtml, parseFileApiDoc } from '../dist/apiDoc.js';

const dir = mkdtempSync(join(tmpdir(), 'kmt-apidoc-'));
const parse = (source) => {
  const file = join(dir, 'x.route.js');
  writeFileSync(file, source);
  return parseFileApiDoc(file, true);
};

const source = `/**
 * @api {put} /users/:id Update <user>
 * @apiName UpdateUser
 * @apiGroup Users
 *
 * @apiParam {Number} id the user id
 * @apiBody {String} [name=Bob] the new name
 * @apiSuccess {Boolean} ok done
 */
exports.put_detail = () => {};
`;

try {
  const doc = parse(source);
  const [entry] = doc.Users;
  assert.equal(entry.method, 'put', 'method');
  assert.equal(entry.path, '/users/:id', 'path');
  assert.equal(entry.secure, true, 'secure');
  assert.deepEqual(entry.params, [{ group: '', type: 'Number', name: 'id', mandatory: true, default: '', description: 'the user id' }], 'params');
  assert.deepEqual(entry.bodyParams, [{ group: '', type: 'String', name: 'name', mandatory: false, default: 'Bob', description: 'the new name' }], 'body params');

  const html = createHtml(doc);
  assert.ok(html.includes('the user id'), 'page lists the path param');
  assert.ok(html.includes('the new name'), 'page lists the body param');
  assert.ok(html.includes('default: Bob'), 'page shows the default');
  assert.ok(html.includes('Update &lt;user&gt;') && !html.includes('<user>'), 'page escapes HTML');

  assert.deepEqual(parse(source.replaceAll('\n', '\r\n')), doc, 'CRLF files give the same result');

  for (const tag of ['{String}', '(Login)', '(Login) {String}', 'id']) {
    const [incomplete] = parse(`/**\n * @api {get} /x List\n * @apiGroup X\n * @apiParam ${tag}\n */\n`).X;
    assert.deepEqual(incomplete.params, [], `incomplete @apiParam ${tag} is skipped`);
  }

  console.log('apiDoc: passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
