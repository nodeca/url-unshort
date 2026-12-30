'use strict'

const { before, describe, it } = require('node:test')
const assert = require('assert')

const urls = {
  'http://example.org/regular': 'https://github.com/',

  // loop1 -> loop2 -> loop3 -> loop4 -> github
  'http://example.org/loop1': 'http://example.org/loop2',
  'http://example.org/loop2': 'http://example.org/loop3',
  'http://example.org/loop3': 'http://example.org/loop4',
  'http://example.org/loop4': 'https://github.com/',

  // self-referenced
  'http://example.org/cycle': 'http://example.org/cycle',

  // control characters in the output
  'http://example.org/control': 'https://github.com/<foo\rbar baz>',

  // invalid protocol
  'http://example.org/file': 'file:///etc/passwd',

  // result has anchor in it
  'http://example.org/hashy': 'https://github.com/foo#bar',

  // relative urls
  'http://example.org/rel1': '//github.com/foo',
  'http://example.org/rel2': '/foo',

  // invalid urls
  'http://example.org/invalid_punycode': 'https://xn--é/',

  // internationalized domain names
  'http://example.org/idn1': 'http://www.bücher.de/',
  'http://example.org/idn2': 'http://www.xn--bcher-kva.de/',

  // l1 -> l2 -> null
  'http://example.org/l1': 'http://example.org/l2',
  'http://example.org/l2': null
}

describe('Expand', function () {
  let uu
  let result

  before(function () {
    uu = require('../')()

    uu.add('example.org', {
      fetch: url => urls[url.replace(/^https/, 'http')]
    })
  })

  it('should reject invalid domains and aliases without registering them', async () => {
    const instance = require('../')()
    const fetch = () => 'https://github.com/'

    assert.throws(
      () => instance.add(['example.org', 'example.org:8080'], { fetch }),
      { name: 'TypeError', message: 'Invalid domain: example.org:8080' }
    )
    assert.throws(
      () => instance.add('example.org', { aliases: ['bad alias'], fetch }),
      { name: 'TypeError', message: 'Invalid domain: bad alias' }
    )

    instance.add('bücher.de', { fetch })
    assert.strictEqual(await instance.expand('https://example.org/'), null)
    assert.strictEqual(await instance.expand('https://bücher.de/'), 'https://github.com/')
  })

  it('should expand regular url via Promise', async () => {
    result = await uu.expand('http://example.org/regular')
    assert.strictEqual(result, 'https://github.com/')
  })

  it('should retry a failed DNS lookup and report the original error', async () => {
    let attempts = 0
    const instance = require('../')({
      request: {
        lookup (hostname, options, callback) {
          attempts++
          const error = Object.assign(new Error('DNS lookup failed'), { code: 'ENOTFOUND' })
          setImmediate(callback, error)
        }
      }
    })
    instance.add('example.invalid')

    await assert.rejects(instance.expand('http://example.invalid/'), {
      name: 'UnshortError', code: 'EHTTP', message: /ENOTFOUND/
    })
    assert.strictEqual(attempts, 2)
  })

  it('should expand url up to 3 levels', async () => {
    result = await uu.expand('http://example.org/loop2')
    assert.strictEqual(result, 'https://github.com/')
  })

  it('should fail on url nested more than 3 levels', async () => {
    await assert.rejects(
      async () => uu.expand('http://example.org/loop1'),
      /Too many redirects/
    )
  })

  it('should fail on links redirecting to themselves', async () => {
    await assert.rejects(
      async () => uu.expand('http://example.org/cycle'),
      /Too many redirects/
    )
  })

  it('should fail on bad protocols', async () => {
    await assert.rejects(
      async () => uu.expand('http://example.org/file'),
      /Redirected to an invalid location/
    )
  })

  it('should not encode non-url characters', async () => {
    result = await uu.expand('http://example.org/control')
    assert.strictEqual(result, 'https://github.com/<foo\rbar baz>')
  })

  it('should preserve an anchor', async () => {
    result = await uu.expand('http://example.org/regular#foobar')
    assert.strictEqual(result, 'https://github.com/#foobar')
  })

  it('should respect destination anchor', async () => {
    result = await uu.expand('http://example.org/hashy#quux')
    assert.strictEqual(result, 'https://github.com/foo#bar')
  })

  it('should accept relative urls without protocol', async () => {
    result = await uu.expand('//example.org/regular')
    assert.strictEqual(result, 'https://github.com/')
  })

  it('should reject links to relative urls without protocol', async () => {
    await assert.rejects(
      async () => uu.expand('http://example.org/rel1'),
      /Redirected to an invalid location/
    )
  })

  it('should reject links to relative urls without host', async () => {
    await assert.rejects(
      async () => uu.expand('http://example.org/rel2'),
      /Redirected to an invalid location/
    )
  })

  it('should reject links to invalid urls', async () => {
    await assert.rejects(
      async () => uu.expand('http://example.org/invalid_punycode'),
      /Redirected to an invalid location/
    )
  })

  it('should accept IDN (decoded)', async () => {
    result = await uu.expand('http://example.org/idn1')
    assert.strictEqual(result, 'http://www.bücher.de/')
  })

  it('should accept IDN (punycode)', async () => {
    result = await uu.expand('http://example.org/idn2')
    assert.strictEqual(result, 'http://www.xn--bcher-kva.de/')
  })

  it('should properly expand url with last null fetch in nested redirects', async () => {
    result = await uu.expand('http://example.org/l1')
    assert.strictEqual(result, 'http://example.org/l2')
  })
})
