---
name: chatgpt-exporter
description: |
  One-click export all ChatGPT conversations (including Projects/folders) via browser console.
  Generates JSON + Markdown files with full message history, timestamps, and source labels.

  Trigger on these phrases:
  - "/chatgpt-exporter", "导出ChatGPT", "导出GPT对话", "export chatgpt", "chatgpt export"
  - "导出GPT", "GPT对话导出", "ChatGPT对话备份", "备份GPT对话"
  - "抓取ChatGPT", "下载ChatGPT对话", "ChatGPT数据导出"
---

# ChatGPT Exporter — One-Click Full Conversation Export

Export **all** your ChatGPT conversations (regular + project/folder conversations) by pasting a single JavaScript snippet into your browser's DevTools console. No extensions, no dependencies, no API keys needed.

## How It Works

1. The script runs inside your **logged-in browser session**, reusing your existing authentication
2. It calls ChatGPT's internal backend API (`/backend-api/conversations`, `/backend-api/gizmos/snorlax/sidebar`)
3. Downloads every conversation's full message tree, then generates downloadable files

## Architecture

```
Browser Console (logged-in chatgpt.com)
    │
    ├─ fetch('/api/auth/session')          → Get access token
    ├─ fetch('/backend-api/conversations') → List all regular conversations (paginated)
    ├─ fetch('/backend-api/gizmos/snorlax/sidebar') → Discover projects
    ├─ fetch('/backend-api/gizmos/{id}/conversations') → List project conversations
    └─ fetch('/backend-api/conversation/{id}') → Get full conversation detail
          │
          ├─ Extract messages from mapping tree (root → children chain)
          └─ Generate JSON + Markdown → trigger browser download
```

## Usage

### Step 1: Open ChatGPT in browser

Navigate to https://chatgpt.com and make sure you are **logged in**.

### Step 2: Open DevTools Console

Press `F12` (or `Ctrl+Shift+I`) → click the **Console** tab.

If paste is blocked, type `allow pasting` first.

### Step 3: Run the export script

There are two scripts available:

**Full export** (regular + project conversations):
- Copy the entire content of `scripts/chatgpt_export_all.js`
- Paste into Console, press Enter
- Wait for completion — files download automatically

**Projects only** (if you already exported regular conversations):
- Copy `scripts/chatgpt_export_projects_only.js`
- Use longer delays to avoid rate limiting on free accounts

### Step 4: Merge (optional)

If you exported regular and project conversations separately, use the merge script:

```bash
python scripts/merge_exports.py --regular conversations.json --projects project_conversations.json --output merged/
```

## Output Files

| File | Content |
|------|---------|
| `chatgpt_all_conversations.json` | Raw API data for all conversations |
| `chatgpt_conversations_index.json` | Index with titles, timestamps, sources |
| `chatgpt_all_conversations.md` | Human-readable Markdown with all messages |

## Rate Limiting

- **Free accounts**: Aggressive rate limiting. The script uses random 1.5–4s delays and exponential backoff (15s → 30s → 45s) on 429 errors
- **Plus/Pro accounts**: Much more lenient, rarely hits limits
- **Projects-only script**: Uses 8–15s delays for extra safety

## Key Details

- Conversations are deduplicated by ID when merging regular + project exports
- Message tree traversal follows the `mapping` → `parent/children` chain (main branch only)
- Timestamps are Unix epoch in JSON, converted to ISO/human-readable in Markdown
- The `_source` field labels each conversation as "常规对话" or "项目: {name}"

## References

- [everything-chatgpt](https://github.com/terminalcommandnewsletter/everything-chatgpt) — Backend API endpoint documentation
- [ChatGPT_Exporter](https://github.com/zjt666666zjt/ChatGPT_Exporter) — Project/Gizmo API endpoints
- [ocombe's export gist](https://gist.github.com/ocombe/1d7604bd29a91ceb716304ef8b5aa4b5) — Pagination and message tree traversal patterns
