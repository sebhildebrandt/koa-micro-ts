// Basic checks for the standalone validators (src/validators.ts).
import assert from 'node:assert/strict';
import validatorsNs from '../dist/validators.js';
// dist is CommonJS (esModuleInterop): the default export lands under `.default`.
const validators = validatorsNs.default ?? validatorsNs;

const ok = (v, msg) => assert.ok(v, msg);
const no = (v, msg) => assert.ok(!v, msg);

// email / url / ip
ok(validators.isEmail('foo.bar@example.com'), 'email valid');
no(validators.isEmail('foo@bar'), 'email missing tld');
no(validators.isEmail('not-an-email'), 'email no @');
ok(validators.isUrl('https://example.com/path?q=1'), 'url valid');
ok(validators.isUrl('localhost'), 'url localhost');
no(validators.isUrl('not a url'), 'url with space');
ok(validators.isUrl('http://foo-bar.example.co.uk:8080/x'), 'url with hyphen, subdomains, port');
no(validators.isUrl('http://a--b.com'), 'url double hyphen');
for (const value of [undefined, null, 5, {}, ['http://example.com']]) {
  assert.equal(validators.isUrl(value), false, 'url not a string');
}
{
  // ReDoS guard: the hostname pattern must not backtrack exponentially
  const start = Date.now();
  validators.isUrl(`http://${'a'.repeat(2000)}!`);
  validators.isUrl(`http://${'a.'.repeat(1000)}!`);
  validators.isUrl(`http://${':'.repeat(2000)}`);
  assert.ok(Date.now() - start < 500, 'isUrl runs in linear time');
}
assert.equal(validators.isIP('192.168.0.1'), 4, 'ipv4');
assert.equal(validators.isIP('::1'), 6, 'ipv6');
assert.equal(validators.isIP('2001:db8::'), 6, 'ipv6 trailing ::');
for (const s of ['nope', '::<script>', '12:30', '256.0.0.1', '', undefined]) {
  assert.equal(validators.isIP(s), 0, `ip invalid: ${s}`);
}
ok(validators.isIPv4('10.0.0.1'), 'isIPv4');
ok(validators.isIPv6('::1'), 'isIPv6');
ok(validators.isIPNet('10.0.0.1'), 'isIPNet');

// strings / numbers
ok(validators.isAlpha('abcXYZ'), 'alpha');
no(validators.isAlpha('abc1'), 'alpha with digit');
ok(validators.isAlphanumeric('abc123'), 'alphanumeric');
no(validators.isAlphanumeric('abc-1'), 'alphanumeric with dash');
ok(validators.isNumeric('-42'), 'numeric negative');
no(validators.isNumeric('4.2'), 'numeric rejects float');
assert.equal(validators.isInt('42'), true, 'isInt');
assert.equal(validators.isInt('4.2'), false, 'isInt float');
ok(validators.isDecimal('4.2'), 'decimal');
for (const s of ['5', '-5', '.5', '5.', '-1.5e-3']) { ok(validators.isDecimal(s), `decimal: ${s}`); }
for (const s of ['.', 'e5', '.e5', '-', '-.', '1.2.3', '']) { no(validators.isDecimal(s), `not a decimal: ${s}`); }
ok(validators.isHex('ff00aa'), 'hex');
no(validators.isHex('gg'), 'hex invalid');
ok(validators.isLowercase('abc123'), 'lowercase');
ok(validators.isUppercase('ABC123'), 'uppercase');

// uuid
ok(validators.isUUID('9b89b4d7-3e21-4ee0-8cde-06e8472c91ea', 4), 'uuid v4');
no(validators.isUUID('not-a-uuid', 4), 'uuid invalid');

// helpers
assert.equal(validators.len('abc', 2, 4), true, 'len in range');
assert.equal(validators.len('a', 2), false, 'len too short');
ok(validators.equals(1, 1), 'equals');
no(validators.equals(1, 2), 'equals differ');
ok(validators.contains('hello', 'ell'), 'contains');
ok(validators.notContains('hello', 'xyz'), 'notContains');
ok(validators.notNull('x'), 'notNull');
ok(validators.isNull(''), 'isNull');
ok(validators.notEmpty('x'), 'notEmpty');
no(validators.notEmpty('   '), 'notEmpty whitespace');
ok(validators.min('5', 3), 'min');
no(validators.min('2', 3), 'min below');
ok(validators.max('5', 10), 'max');
for (const s of ['abc', '20abc', '', undefined]) {
  no(validators.min(s, 3), `min invalid: ${s}`);
  no(validators.max(s, 30), `max invalid: ${s}`);
  no(validators.isInt(s), `isInt invalid: ${s}`);
}
ok(validators.isInt(42), 'isInt accepts numbers');
ok(validators.isInt('-7'), 'isInt negative');
ok(validators.isAfter('2024-01-02', '2024-01-01'), 'isAfter');
no(validators.isAfter('2024-01-01', '2024-01-01'), 'isAfter same date');
ok(validators.isBefore('1970-01-01', '2024-01-01'), 'isBefore epoch');
no(validators.isAfter('1970-01-01', '2024-01-01'), 'isAfter epoch');
no(validators.isAfter('garbage'), 'isAfter invalid date');
no(validators.isBefore('garbage', '2024-01-01'), 'isBefore invalid date');

// credit card (Luhn)
ok(validators.isCreditCard('4111111111111111'), 'valid visa test number');
no(validators.isCreditCard('4111111111111112'), 'fails Luhn');

// sanitizers
assert.equal(validators.strip('  hi  '), 'hi', 'strip trims');
assert.equal(validators.stripTags('<b>hi</b>'), 'hi', 'stripTags');
assert.equal(validators.stripTags('<a href="x>y">t</a>'), 't', 'stripTags with > in quoted attribute');
{
  // ReDoS guard
  const start = Date.now();
  validators.stripTags(`<a ${'""'.repeat(5000)}`);
  validators.stripTags('<a x'.repeat(8000));
  validators.stripTags(`<a${' '.repeat(200000)}`);
  validators.strip(`x${' '.repeat(200000)}x`);
  validators.stripScripts('<script>'.repeat(50000));
  validators.stripScripts('<script'.repeat(50000));
  assert.ok(Date.now() - start < 500, 'strip helpers run in linear time');
}
assert.equal(validators.stripScripts('a<script>x</script>b'), 'ab', 'stripScripts');
assert.equal(validators.stripScripts('a<SCRIPT src="x">1</script >b<script>2</script>c<script>d'), 'abc<script>d', 'stripScripts several and unclosed');
assert.equal(validators.stripTags('<br /><br/><a  x >t</a>'), 't', 'stripTags self-closing and extra spaces');
assert.equal(validators.stripScripts('<scr<script>x</script>ipt>alert(1)</script>'), '', 'stripScripts nested fragments');
assert.equal(validators.stripTags('<scr<b>ipt>x'), 'x', 'stripTags nested fragments');
{
  const start = Date.now();
  const deep = validators.stripTags(`${'<'.repeat(20000)}${'b>'.repeat(20000)}`);
  assert.ok(!/[<>]/.test(deep), 'stripTags deep nesting leaves no brackets');
  assert.ok(Date.now() - start < 500, 'stripTags deep nesting is bounded');
}
assert.equal(validators.sanitize('a";b\\c'), 'abc', 'sanitize removes unsafe chars');
assert.equal(validators.sanitize('a..b'), 'ab', 'sanitize removes path traversal');

ok(validators.isDivisibleBy('9', 3), 'divisible');
ok(validators.isDivisibleBy('-9', 3), 'divisible negative');
ok(validators.isDivisibleBy(0, 3), 'zero is divisible');
no(validators.isDivisibleBy('10', 3), 'not divisible');
for (const value of ['abc', '9abc', '', undefined, null]) {
  no(validators.isDivisibleBy(value, 3), 'divisible needs a number');
}
no(validators.isDivisibleBy('9', 0), 'not divisible by zero');

no(validators.max('0xFFFF', 100), 'max reads hex');
ok(validators.min('0x10', 5), 'min reads hex');
no(validators.isDivisibleBy('0x10', 3), 'divisible reads hex');

// values that are not a string must not throw
for (const value of [undefined, null, 5, {}, []]) {
  for (const name of ['isEmail', 'isUrl', 'isPath', 'isAlpha', 'isAlphanumeric', 'isAlphanumericExt', 'isUsername', 'isPassword', 'isPasswordExt', 'isNumeric', 'isLowercase', 'isUppercase', 'isDecimal', 'isUUID', 'isCreditCard', 'notEmpty']) {
    no(validators[name](value), `${name} not a string`);
  }
  for (const name of ['strip', 'stripTags', 'stripScripts', 'stripAll', 'sanitize']) {
    assert.equal(validators[name](value), '', `${name} not a string`);
  }
  no(validators.contains(value, 'a'), 'contains not a string');
  ok(validators.notContains(value, 'a'), 'notContains not a string');
  no(validators.len(value, 1), 'len not a string');
}
// objects without a usable toString throw when converted to a string
for (const value of [JSON.parse('{"toString":1,"valueOf":1}'), ['5'], undefined, null]) {
  for (const name of ['isIP', 'isIPv4', 'isIPv6', 'isIPNet', 'isNumber', 'isHex', 'isInt', 'isDate', 'isAfter', 'isBefore']) {
    no(validators[name](value), `${name} not a scalar`);
  }
  for (const name of ['min', 'max', 'isDivisibleBy']) {
    no(validators[name](value, 5), `${name} not a scalar`);
  }
  no(validators.regex(value, /./), 'regex not a scalar');
  ok(validators.notRegex(value, /./), 'notRegex not a scalar');
}
ok(validators.isInt(5) && validators.isNumber(5) && validators.min(5, 5), 'numbers are valid');
ok(validators.isDate(new Date()), 'isDate accepts a Date');
no(validators.isAfter('2026-01-01', new Date('invalid')), 'isAfter with an invalid Date');
no(validators.len(undefined, 0), 'len of a missing value');
no(validators.len({ length: 5 }, 3, 20), 'len of an object with a length field');
ok(validators.contains(['a', 'b'], 'b'), 'contains works on arrays');
ok(validators.len(['a', 'b'], 2, 2), 'len works on arrays');

console.log('validators: passed');
