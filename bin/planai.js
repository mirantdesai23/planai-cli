#!/usr/bin/env node
const { parseArgs, login, setConfig, showConfig, syncKnowledge } = require('../lib/sync')

function usage() {
  console.log(`PlanAI CLI

Usage:
  planai <command> [options]

Commands:
  login   Sign in to PlanAI and save sync credentials locally
  sync    Sync local knowledge files to PlanAI
  config  Save or view CLI defaults
  help    Show this help message

Options:
  --dir <path>         Directory to sync
  --endpoint <url>     Optional PlanAI server URL override
  --ownerEmail <email> Owner email for token-based sync
  --companyId <id>     Company/workspace identifier
  --folder <name>      Sync into a specific knowledge folder
  --token <token>      Optional sync token override
  --use-config         Read defaults from ~/.planai/config.json
  --no-browser         Do not open the browser automatically
`)
}

async function doLogin(args) {
  const result = await login(args)
  console.log(`Saved login to ${result.configPath}`)
}

async function sync(args) {
  const result = await syncKnowledge(args)
  console.log(`Synced ${result.count} files to ${result.syncDir}`)
}

async function config(args) {
  const action = args._[1] || 'show'
  if (action === 'set') {
    const result = await setConfig(args)
    console.log(`Saved config to ${result.configPath}`)
    return
  }
  if (action === 'show') {
    const result = await showConfig()
    console.log(result.configPath)
    console.log(JSON.stringify(result.config, null, 2))
    return
  }
  throw new Error('Unknown config action')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const command = args._[0]
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    usage()
    process.exit(0)
  }
  if (command === 'sync') {
    await sync(args)
    return
  }
  if (command === 'login') {
    await doLogin(args)
    return
  }
  if (command === 'config') {
    await config(args)
    return
  }
  usage()
  process.exit(1)
}

main().catch((error) => {
  console.error(error.message || error)
  process.exit(1)
})
