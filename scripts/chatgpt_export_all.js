/**
 * ChatGPT One-Click Full Export (Regular + Project conversations)
 * ================================================================
 * Usage:
 * 1. Open https://chatgpt.com and log in
 * 2. F12 → Console
 * 3. Paste this entire script, press Enter
 * 4. Wait for completion — files download automatically
 *
 * DO NOT refresh the page while the script is running!
 */

(async () => {
  const PAGE_SIZE = 100;
  // Random delay 1.5~4s to mimic human behavior
  const randomDelay = () => 1500 + Math.random() * 2500;

  console.log("🔑 获取 access token...");
  const sessionResp = await fetch("/api/auth/session");
  const sessionData = await sessionResp.json();
  const token = sessionData.accessToken;
  if (!token) { console.error("❌ 无法获取 token，请确保已登录"); return; }
  console.log("✅ Token 获取成功");

  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function apiGet(url, retries = 3) {
    for (let i = 0; i < retries; i++) {
      try {
        const resp = await fetch(url, { headers });
        if (resp.status === 429) { console.warn("⚠️ 限流，等15秒..."); await sleep(15000); continue; }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return await resp.json();
      } catch (e) {
        if (i === retries - 1) throw e;
        console.warn(`⚠️ 重试 ${i+1}/${retries}: ${e.message}`);
        await sleep(2000);
      }
    }
  }

  // ==========================================
  // Step 1: Get regular conversation list
  // ==========================================
  console.log("\n📋 [1/4] 获取常规对话列表...");
  let allConversations = [];
  let offset = 0;

  while (true) {
    const data = await apiGet(`/backend-api/conversations?offset=${offset}&limit=${PAGE_SIZE}&order=updated`);
    const items = data.items || [], total = data.total || 0;
    if (items.length === 0) break;
    allConversations.push(...items.map(c => ({ ...c, _source: "常规对话" })));
    console.log(`  已获取 ${allConversations.length}/${total} 条`);
    offset += PAGE_SIZE;
    if (offset >= total) break;
    await sleep(randomDelay());
  }
  console.log(`✅ 常规对话: ${allConversations.length} 条`);

  // ==========================================
  // Step 2: Get project (Gizmos) conversations
  // ==========================================
  console.log("\n📂 [2/4] 获取项目列表...");
  let projects = [];
  try {
    const sidebarData = await apiGet("/backend-api/gizmos/snorlax/sidebar");
    projects = (sidebarData.items || []).map(item => ({
      id: item.gizmo?.id || item.id,
      name: item.gizmo?.display?.name || item.title || "未命名项目",
    }));
    console.log(`✅ 发现 ${projects.length} 个项目: ${projects.map(p => p.name).join(", ")}`);
  } catch (e) {
    console.warn(`⚠️ 获取项目列表失败: ${e.message}，跳过项目对话`);
  }

  for (const project of projects) {
    console.log(`\n  📂 项目「${project.name}」...`);
    let cursor = "0";
    let projectConvCount = 0;

    while (cursor !== null && cursor !== undefined) {
      try {
        const data = await apiGet(`/backend-api/gizmos/${project.id}/conversations?cursor=${cursor}`);
        const items = data.items || [];
        if (items.length === 0) break;

        const existingIds = new Set(allConversations.map(c => c.id));
        for (const item of items) {
          if (!existingIds.has(item.id)) {
            allConversations.push({ ...item, _source: `项目: ${project.name}` });
            projectConvCount++;
          }
        }

        cursor = data.cursor || null;
        await sleep(randomDelay());
      } catch (e) {
        console.warn(`  ⚠️ 项目「${project.name}」获取失败: ${e.message}`);
        break;
      }
    }
    console.log(`    ✅ 新增 ${projectConvCount} 条对话`);
  }

  console.log(`\n✅ 总计: ${allConversations.length} 条对话（含项目）`);

  // ==========================================
  // Step 3: Download full conversation details
  // ==========================================
  console.log("\n📥 [3/4] 下载对话内容...");
  const allDetails = [];
  let success = 0, failed = 0;

  for (let i = 0; i < allConversations.length; i++) {
    const conv = allConversations[i];
    const title = conv.title || "Untitled";
    const source = conv._source || "";

    try {
      const detail = await apiGet(`/backend-api/conversation/${conv.id}`);
      if (detail) {
        detail._source = source;
        allDetails.push(detail);
      } else {
        throw new Error("返回数据为空");
      }
      success++;
      if ((i+1) % 10 === 0 || i === allConversations.length - 1)
        console.log(`  [${i+1}/${allConversations.length}] ${title.slice(0,35)} (${source}) ✅`);
    } catch (e) {
      console.warn(`  [${i+1}/${allConversations.length}] ${title.slice(0,35)}... ❌ ${e.message}`);
      failed++;
    }
    await sleep(randomDelay());
  }

  // ==========================================
  // Step 4: Generate export files
  // ==========================================
  console.log("\n📝 [4/4] 生成导出文件...");

  function extractMessages(convData) {
    if (!convData || !convData.mapping) return [];
    const mapping = convData.mapping;
    let rootId = null;
    for (const [id, node] of Object.entries(mapping)) { if (!node.parent) { rootId = id; break; } }
    if (!rootId) return [];
    const messages = [], queue = [rootId];
    while (queue.length > 0) {
      const node = mapping[queue.shift()];
      if (!node) continue;
      const msg = node.message;
      if (msg && msg.content && msg.content.parts) {
        const role = msg.author?.role || "unknown";
        const text = msg.content.parts.filter(p => typeof p === "string").join("\n").trim();
        if (text && ["user","assistant","system","tool"].includes(role))
          messages.push({ role, content: text, model: msg.metadata?.model_slug || "" });
      }
      if (node.children?.length > 0) queue.push(node.children[0]);
    }
    return messages;
  }

  function convToMarkdown(d) {
    const title = d.title || "Untitled";
    const source = d._source || "常规对话";
    let ct = "unknown";
    try { if (d.create_time) ct = new Date(d.create_time * 1000).toISOString().slice(0,16).replace("T"," "); } catch(e) {}
    const msgs = extractMessages(d);
    let md = `# ${title}\n\n**来源**: ${source} | **日期**: ${ct}\n\n`;
    for (const m of msgs) {
      const label = {user:"👤 User",assistant:"🤖 Assistant",system:"⚙️ System",tool:"🔧 Tool"}[m.role]||m.role;
      md += `\n## ${label}${m.model?` (${m.model})`:""}\n\n${m.content}\n\n`;
    }
    return md;
  }

  const allDataJson = JSON.stringify(allDetails, null, 2);

  const indexData = allConversations.map(c => {
    let ct = null, ut = null;
    try { if (c.create_time) ct = new Date(c.create_time * 1000).toISOString(); } catch(e) {}
    try { if (c.update_time) ut = new Date(c.update_time * 1000).toISOString(); } catch(e) {}
    return { id: c.id, title: c.title, source: c._source, create_time: ct, update_time: ut };
  });
  const indexJson = JSON.stringify(indexData, null, 2);

  let allMd = `# ChatGPT 对话导出（含项目）\n\n导出时间: ${new Date().toISOString()}\n共 ${allDetails.length} 条对话\n\n---\n\n`;
  for (const d of allDetails) allMd += convToMarkdown(d) + "\n\n---\n\n";

  function dl(content, filename, type="application/json") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], {type}));
    a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }

  dl(allDataJson, "chatgpt_all_conversations.json");
  await sleep(500);
  dl(indexJson, "chatgpt_conversations_index.json");
  await sleep(500);
  dl(allMd, "chatgpt_all_conversations.md", "text/markdown");

  console.log("\n" + "=".repeat(50));
  console.log(`🎉 导出完成! 成功: ${success}, 失败: ${failed}`);
  console.log(`📁 已下载 3 个文件（含 ${projects.length} 个项目的对话）`);
  console.log("=".repeat(50));
})();
