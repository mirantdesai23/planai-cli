const http = require('http')
const fs = require('fs/promises')
const os = require('os')
const path = require('path')
const assert = require('assert')
const { syncKnowledge } = require('../lib/sync')

async function main() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'planai-sync-'))
  await fs.writeFile(path.join(tmpDir, 'alpha.md'), 'alpha content', 'utf8')
  await fs.mkdir(path.join(tmpDir, 'nested'), { recursive: true })
  await fs.writeFile(path.join(tmpDir, 'nested', 'beta.md'), 'beta content', 'utf8')

  let receivedBody = null
  let receivedHeaders = null

  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => { raw += chunk })
    req.on('end', () => {
      receivedHeaders = req.headers
      receivedBody = JSON.parse(raw)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        success: true,
        data: { count: receivedBody.files.length, syncDir: '/tmp/mock-sync' },
      }))
    })
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()

  try {
    const result = await syncKnowledge({
      dir: tmpDir,
      endpoint: `http://127.0.0.1:${port}`,
      ownerEmail: 'user@example.com',
      companyId: 'company-123',
      folder: 'Market Research',
      token: 'sync-token',
    })

    assert.strictEqual(result.count, 2)
    assert.strictEqual(result.syncDir, '/tmp/mock-sync')
    assert.ok(receivedBody)
    assert.strictEqual(receivedBody.source, 'planai-cli')
    assert.strictEqual(receivedBody.ownerEmail, 'user@example.com')
    assert.strictEqual(receivedBody.companyId, 'company-123')
    assert.strictEqual(receivedBody.folder, 'Market Research')
    assert.strictEqual(receivedBody.files.length, 2)
    assert.strictEqual(receivedBody.files[0].name, 'alpha.md')
    assert.strictEqual(receivedHeaders['x-planai-sync-token'], 'sync-token')
    console.log('CLI sync test passed')
  } finally {
    server.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
