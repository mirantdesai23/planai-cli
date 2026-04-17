const fs = require('fs/promises')
const path = require('path')
const os = require('os')
const { spawn } = require('child_process')

function parseArgs(argv) {
  const args = { _: [] }
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i]
    if (value.startsWith('--')) {
      const key = value.slice(2)
      const next = argv[i + 1]
      if (next && !next.startsWith('--')) {
        if (key === 'loginParam') {
          if (!args[key]) args[key] = []
          if (!Array.isArray(args[key])) args[key] = [args[key]]
          args[key].push(next)
        } else {
          args[key] = next
        }
        i += 1
      } else {
        args[key] = true
      }
    } else {
      args._.push(value)
    }
  }
  return args
}

function getConfigPath() {
  const configDir = process.env.PLANAI_CONFIG_DIR
    || path.join(os.homedir(), '.planai')
  return path.join(configDir, 'config.json')
}

async function loadConfig() {
  try {
    const raw = await fs.readFile(getConfigPath(), 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return {}
    }
    throw error
  }
}

async function saveConfig(config) {
  const configPath = getConfigPath()
  await fs.mkdir(path.dirname(configPath), { recursive: true })
  await fs.writeFile(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8')
  return configPath
}

async function collectFiles(rootDir) {
  const entries = await fs.readdir(rootDir, { withFileTypes: true })
  const out = []
  for (const entry of entries) {
    const fullPath = path.join(rootDir, entry.name)
    if (entry.isDirectory()) {
      const nested = await collectFiles(fullPath)
      out.push(...nested)
      continue
    }
    const content = await fs.readFile(fullPath, 'utf8')
    out.push({
      path: fullPath,
      name: entry.name,
      content,
    })
  }
  return out
}

function parseKeyValuePairs(values) {
  const items = Array.isArray(values) ? values : values ? [values] : []
  const out = {}
  for (const item of items) {
    const raw = String(item)
    const segments = raw.includes('&') ? raw.split('&') : [raw]
    for (const segment of segments) {
      const eqIndex = segment.indexOf('=')
      if (eqIndex <= 0) continue
      const key = segment.slice(0, eqIndex).trim()
      const value = segment.slice(eqIndex + 1)
      if (!key) continue
      out[key] = value
    }
  }
  return out
}

function parseLoginContext(args) {
  if (args.loginContext) {
    if (typeof args.loginContext === 'object' && !Array.isArray(args.loginContext)) {
      return args.loginContext
    }
    return parseKeyValuePairs(args.loginContext)
  }
  if (args.loginParam) {
    return parseKeyValuePairs(args.loginParam)
  }
  return {}
}

async function syncKnowledge(args) {
  const dir = path.resolve(args.dir || args.path || process.cwd())
  const config = args.useConfig === false ? {} : await loadConfig()
  const endpoint = args.endpoint || config.endpoint || process.env.PLANAI_ENDPOINT || 'https://academy.planaipro.com'
  const token = args.token || config.token || process.env.PLANAI_SYNC_TOKEN || null
  const ownerEmail = args.ownerEmail || args.email || config.ownerEmail || config.owner_email || null
  const companyId = args.companyId || config.companyId || config.company_id || null
  const folder = args.folder || config.folder || null
  const files = await collectFiles(dir)
  const response = await fetch(endpoint.replace(/\/$/, '') + '/api/knowledge/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'X-PlanAI-Sync-Token': token } : {}),
    },
    body: JSON.stringify({
      source: 'planai-cli',
      ownerEmail,
      folder,
      companyId,
      files: files.map((file) => ({
        name: file.name,
        path: path.relative(dir, file.path),
        content: file.content,
      })),
    }),
  })

  const data = await response.json().catch(() => ({}))
  if (!response.ok || !data.success) {
    const detail = data.error || data.message || `Sync failed with status ${response.status}`
    throw new Error(`Knowledge sync failed: ${detail}`)
  }
  return {
    count: data.data?.count ?? 0,
    syncDir: data.data?.syncDir || 'knowledge repo',
  }
}

async function startLoginRequest(args) {
  const endpoint = args.endpoint || process.env.PLANAI_ENDPOINT || 'https://academy.planaipro.com'
  if (!endpoint) {
    throw new Error('Missing endpoint. Pass --endpoint or set PLANAI_ENDPOINT.')
  }
  const loginContext = parseLoginContext(args)
  const response = await fetch(endpoint.replace(/\/$/, '') + '/api/knowledge/cli/login/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerEmail: args.ownerEmail || args.email || null,
      loginContext,
    }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || !data.success) {
    throw new Error(data.error || `Failed to start login with status ${response.status}`)
  }
  return data.data
}

async function waitForLoginApproval(endpoint, code, timeoutMs = 10 * 60 * 1000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const response = await fetch(endpoint.replace(/\/$/, '') + `/api/knowledge/cli/login/status?code=${encodeURIComponent(code)}`)
    const data = await response.json().catch(() => ({}))
    if (response.ok && data.success) {
      if (data.data.status === 'approved' && data.data.token) {
        return data.data
      }
      if (data.data.status === 'expired' || data.data.status === 'rejected') {
        throw new Error(`Login ${data.data.status}`)
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  throw new Error('Login timed out')
}

function openUrl(url) {
  const platform = process.platform
  const command =
    platform === 'darwin' ? 'open' :
    platform === 'win32' ? 'cmd' :
    'xdg-open'
  const args =
    platform === 'win32'
      ? ['/c', 'start', '""', url]
      : [url]
  const child = spawn(command, args, { detached: true, stdio: 'ignore' })
  child.unref()
}

async function setConfig(args) {
  const current = await loadConfig()
  const next = { ...current }
  if (args.endpoint) next.endpoint = args.endpoint
  if (args.token) next.token = args.token
  if (args.ownerEmail || args.email) next.ownerEmail = args.ownerEmail || args.email
  if (args.companyId) next.companyId = args.companyId
  if (args.folder) next.folder = args.folder
  const loginContext = parseLoginContext(args)
  if (Object.keys(loginContext).length > 0) next.loginContext = loginContext
  const configPath = await saveConfig(next)
  return { configPath, config: next }
}

async function login(args) {
  const config = args.useConfig === false ? {} : await loadConfig()
  const endpoint = args.endpoint || config.endpoint || process.env.PLANAI_ENDPOINT || 'https://academy.planaipro.com'
  const ownerEmail = args.ownerEmail || args.email || config.ownerEmail || config.owner_email || process.env.PLANAI_OWNER_EMAIL || null
  const loginContext = Object.keys(parseLoginContext(args)).length > 0
    ? parseLoginContext(args)
    : config.loginContext || {}
  const started = await startLoginRequest({ ...args, endpoint, ownerEmail, loginContext })
  const browserUrl = started.signInUrl || started.verifyUrl
  console.log(`Opening browser for PlanAI login: ${browserUrl}`)
  if (!args.noBrowser) {
    openUrl(browserUrl)
  }
  const approved = await waitForLoginApproval(endpoint, started.code)
  const result = await setConfig({
    ...args,
    endpoint,
    token: approved.token,
    ownerEmail: approved.ownerEmail || ownerEmail,
    loginContext,
  })
  return result
}

async function showConfig() {
  return { config: await loadConfig(), configPath: getConfigPath() }
}

module.exports = {
  getConfigPath,
  loadConfig,
  saveConfig,
  parseArgs,
  collectFiles,
  parseKeyValuePairs,
  parseLoginContext,
  login,
  startLoginRequest,
  waitForLoginApproval,
  setConfig,
  showConfig,
  syncKnowledge,
}
