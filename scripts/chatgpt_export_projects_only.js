/**
 * ChatGPT 项目对话导出（仅项目）
 * 只抓项目里的对话，间隔长，避免限流
 */
(async () => {
  console.log("🔑 获取 access token...");
  const sessionResp = await fetch("/api/auth/session");
  const { accessToken: token } = await sessionResp.json();
  if (!token) { console.error("❌ 无法获取 token"); return; }
  console.log("✅ Token 获取成功");

  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 每次请求间隔 8~15 秒，非常保守
  const randomDelay = () => 8000 + Math.random() * 7000;

  async function apiGet(url, retries = 5) {
    for (let i = 0; i < retries; i++) {
      try {
        const resp = await fetch(url, { headers });
        if (resp.status === 429) {
          const wait = 30 + i * 15;  // 30s, 45s, 60s, 75s, 90s 递增等待
          console.warn(`⚠️ 限流，等 ${wait} 秒... (第${i+1}次)`);
          await sleep(wait * 1000);
          continue;
        }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return await resp.json();
      } catch (e) {
        if (i === retries - 1) throw e;
        console.warn(`⚠️ 重试 ${i+1}/${retries}: ${e.message}`);
        await sleep(10000);
      }
    }
  }

  // 1. 获取项目列表
  console.log("\n📂 [1/3] 获取项目列表...");
  const sidebarData = await apiGet("/backend-api/gizmos/snorlax/sidebar");
  const projects = (sidebarData.items || []).map(item => ({
    id: item.gizmo?.id || item.id,
    name: item.gizmo?.display?.name || item.title || "未命名项目",
  }));
  console.log(`✅ 发现 ${projects.length} 个项目: ${projects.map(p => p.name).join(", ")}`);

  if (projects.length === 0) { console.log("没有项目，退出"); return; }

  // 2. 获取项目内对话列表
  console.log("\n📋 [2/3] 获取项目对话列表...");
  let projectConversations = [];

  for (const project of projects) {
    console.log(`  📂 项目「${project.name}」...`);
    let cursor = "0";

    while (cursor !== null && cursor !== undefined) {
      try {
        const data = await apiGet(`/backend-api/gizmos/${project.id}/conversations?cursor=${cursor}`);
        const items = data.items || [];
        if (items.length === 0) break;

        for (const item of items) {
          projectConversations.push({ ...item, _projectName: project.name });
        }

        cursor = data.cursor || null;
        await sleep(randomDelay());
      } catch (e) {
        console.warn(`  ⚠️ 项目「${project.name}」获取失败: ${e.message}`);
        break;
      }
    }
  }

  console.log(`✅ 项目对话共 ${projectConversations.length} 条`);

  // 3. 逐条下载完整对话
  console.log(`\n📥 [3/3] 下载对话内容（每条间隔 8~15 秒）...`);
  const allDetails = [];
  let success = 0, failed = 0;

  for (let i = 0; i < projectConversations.length; i++) {
    const conv = projectConversations[i];
    const title = conv.title || "Untitled";
    const project = conv._projectName;

    console.log(`  [${i+1}/${projectConversations.length}] ${title} (${project})`);

    try {
      const detail = await apiGet(`/backend-api/conversation/${conv.id}`);
      if (detail) {
        detail._source = `项目: ${project}`;
        allDetails.push(detail);
        success++;
        console.log(`    ✅ 成功`);
      } else {
        throw new Error("返回数据为空");
      }
    } catch (e) {
      console.warn(`    ❌ 失败: ${e.message}`);
      failed++;
    }

    if (i < projectConversations.length - 1) {
      const delay = randomDelay();
      console.log(`    ⏳ 等待 ${(delay/1000).toFixed(1)} 秒...`);
      await sleep(delay);
    }
  }

  // 生成文件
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

  let allMd = `# ChatGPT 项目对话导出\n\n导出时间: ${new Date().toISOString()}\n共 ${allDetails.length} 条项目对话\n\n---\n\n`;
  for (const d of allDetails) {
    const title = d.title || "Untitled";
    const source = d._source || "";
    let ct = "unknown";
    try { if (d.create_time) ct = new Date(d.create_time * 1000).toISOString().slice(0,16).replace("T"," "); } catch(e) {}
    const msgs = extractMessages(d);
    allMd += `# ${title}\n\n**来源**: ${source} | **日期**: ${ct}\n\n`;
    for (const m of msgs) {
      const label = {user:"👤 User",assistant:"🤖 Assistant",system:"⚙️ System",tool:"🔧 Tool"}[m.role]||m.role;
      allMd += `\n## ${label}${m.model?` (${m.model})`:""}\n\n${m.content}\n\n`;
    }
    allMd += "\n---\n\n";
  }

  function dl(content, filename, type="application/json") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], {type}));
    a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }

  dl(JSON.stringify(allDetails, null, 2), "chatgpt_project_conversations.json");
  await sleep(500);
  dl(allMd, "chatgpt_project_conversations.md", "text/markdown");

  console.log("\n" + "=".repeat(50));
  console.log(`🎉 项目对话导出完成! 成功: ${success}, 失败: ${failed}`);
  console.log("📁 已下载 2 个文件:");
  console.log("  - chatgpt_project_conversations.json");
  console.log("  - chatgpt_project_conversations.md");
  console.log("=".repeat(50));
})();
