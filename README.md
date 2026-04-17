# planai

`planai` is a lightweight CLI for syncing local knowledge files into PlanAI.

## Usage

```bash
planai login
planai sync --dir ./knowledge --folder "Market Research"
```

For non-technical users, the normal flow is:

```bash
planai login
planai sync --dir ./knowledge --folder "Market Research"
```

`planai login` stores the token locally. After that, `planai sync` sends local files to the remote `/knowledge` flow.

```bash
planai login
```

## Login

Use `planai login` once to open the browser and authorize the CLI:

```bash
planai login
```

The browser sign-in completes the handshake, and the CLI stores the issued sync token locally.

After that, sync is just:

```bash
planai sync --dir ./knowledge --folder "Market Research"
```

## Config

The CLI reads defaults from `~/.planai/config.json`.

You can also manage them directly if you want to override the endpoint or owner email:

```bash
planai config set --endpoint https://your-planai-domain.com --ownerEmail user@example.com
```

Then use the simple sync command:

```bash
planai sync --dir ./knowledge --folder "Market Research"
```

## Server config

Set `PLANAI_SYNC_TOKEN` on the PlanAI server to enable token-based sync calls from the CLI.

If you run the sync from the dashboard, the logged-in NextAuth session is used instead.
