"""
Merge regular and project ChatGPT exports into a single file.

Usage:
  python merge_exports.py --regular all.json --projects projects.json --output merged/

Or simply:
  python merge_exports.py  (uses default paths in current directory)
"""

import json
import os
import sys
import argparse
from datetime import datetime


def extract_messages(conv_data):
    """Extract ordered messages from conversation mapping tree."""
    if not conv_data or 'mapping' not in conv_data:
        return []
    mapping = conv_data['mapping']
    root_id = None
    for nid, node in mapping.items():
        if node.get('parent') is None:
            root_id = nid
            break
    if not root_id:
        return []
    messages = []
    queue = [root_id]
    while queue:
        node_id = queue.pop(0)
        node = mapping.get(node_id, {})
        msg = node.get('message')
        if msg and msg.get('content') and msg['content'].get('parts'):
            role = msg.get('author', {}).get('role', 'unknown')
            parts = [p for p in msg['content']['parts'] if isinstance(p, str)]
            text = '\n'.join(parts).strip()
            if text and role in ('user', 'assistant', 'system', 'tool'):
                model = msg.get('metadata', {}).get('model_slug', '')
                messages.append({'role': role, 'content': text, 'model': model})
        children = node.get('children', [])
        if children:
            queue.append(children[0])
    return messages


def main():
    parser = argparse.ArgumentParser(description='Merge ChatGPT exports')
    parser.add_argument('--regular', default='chatgpt_all_conversations.json',
                        help='Regular conversations JSON file')
    parser.add_argument('--projects', default='chatgpt_project_conversations.json',
                        help='Project conversations JSON file')
    parser.add_argument('--output', default='merged',
                        help='Output directory')
    args = parser.parse_args()

    # Load files
    all_conv = []
    if os.path.exists(args.regular):
        all_conv = json.load(open(args.regular, encoding='utf-8'))
        print(f"Regular conversations: {len(all_conv)}")
    else:
        print(f"Warning: {args.regular} not found, skipping")

    proj_conv = []
    if os.path.exists(args.projects):
        proj_conv = json.load(open(args.projects, encoding='utf-8'))
        print(f"Project conversations: {len(proj_conv)}")
    else:
        print(f"Warning: {args.projects} not found, skipping")

    # Deduplicate and merge
    existing_ids = set()
    for d in all_conv:
        cid = d.get('conversation_id') or d.get('id', '')
        existing_ids.add(cid)

    added = 0
    for d in proj_conv:
        cid = d.get('conversation_id') or d.get('id', '')
        if cid not in existing_ids:
            all_conv.append(d)
            existing_ids.add(cid)
            added += 1

    # Sort by create_time
    all_conv.sort(key=lambda x: x.get('create_time') or 0)
    print(f"Merged total: {len(all_conv)} (added {added} from projects)")

    # Create output directory
    os.makedirs(args.output, exist_ok=True)

    # Save merged JSON
    json_path = os.path.join(args.output, 'chatgpt_merged_all.json')
    with open(json_path, 'w', encoding='utf-8') as f:
        json.dump(all_conv, f, ensure_ascii=False, indent=2)
    print(f"Saved: {json_path}")

    # Save merged Markdown (using plain text separators to avoid conflicts)
    md_path = os.path.join(args.output, 'chatgpt_merged_all.md')
    lines = []
    lines.append(f'<!-- ChatGPT Full Export -->')
    lines.append(f'<!-- Exported: {datetime.now().strftime("%Y-%m-%d %H:%M")} -->')
    lines.append(f'<!-- Total: {len(all_conv)} conversations -->\n')

    for idx, d in enumerate(all_conv):
        title = d.get('title', 'Untitled')
        source = d.get('_source', 'Regular')
        ct = 'unknown'
        try:
            if d.get('create_time'):
                ct = datetime.fromtimestamp(d['create_time']).strftime('%Y-%m-%d %H:%M')
        except:
            pass

        lines.append(f'{"=" * 60}')
        lines.append(f'Conversation {idx+1}/{len(all_conv)}: {title}')
        lines.append(f'Source: {source} | Date: {ct}')
        lines.append(f'{"=" * 60}\n')

        msgs = extract_messages(d)
        for m in msgs:
            role_label = {'user': 'User', 'assistant': 'Assistant',
                          'system': 'System', 'tool': 'Tool'}.get(m['role'], m['role'])
            model_str = f" ({m['model']})" if m.get('model') else ''
            lines.append(f'--- {role_label}{model_str} ---\n')
            lines.append(m['content'])
            lines.append('')
        lines.append('')

    with open(md_path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    print(f"Saved: {md_path}")


if __name__ == '__main__':
    main()
