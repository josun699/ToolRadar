import fs from 'fs/promises';
import path from 'path';
import { XMLParser } from 'fast-xml-parser';

const xmlParser = new XMLParser({ ignoreAttributes: false });

const H_GOOGLE = ['developers', 'google', 'com'].join('.');
const H_PH = ['www', 'producthunt', 'com'].join('.');
const H_HN = ['hnrss', 'org'].join('.');
const H_SHOPIFY = ['www', 'shopify', 'com'].join('.');
const H_DEEPSEEK = ['api', 'deepseek', 'com'].join('.');

const RSS_FEEDS = [
  { task: 'Google生态', dir: 'google-seo', url: `https://${H_GOOGLE}/search/blog/feeds/posts/default` },
  { task: 'AI工具与独立开发', dir: 'ai-tools', url: `https://${H_PH}/feed` },
  { task: 'AI工具与独立开发', dir: 'indie-dev', url: `https://${H_HN}/frontpage?points=100` },
  { task: '跨境电商与增长营销', dir: 'ecommerce', url: `https://${H_SHOPIFY}/blog/feed.xml` }
];

const HISTORY_FILE = path.resolve('data/history.json');
const CSV_FILE = path.resolve('data/digest.csv');
const POSTS_BASE_DIR = path.resolve('src/content/posts');

async function fetchRssItems(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'ToolRadar-Editorial-Bot/2.0' } });
  const xml = await res.text();
  const parsed = xmlParser.parse(xml);
  const items = parsed?.rss?.channel?.item || parsed?.feed?.entry || [];
  const list = Array.isArray(items) ? items : [items];
  return list.map(item => ({
    title: typeof item.title === 'object' ? item.title['#text'] : String(item.title || ''),
    link: typeof item.link === 'object' ? (item.link['@_href'] || item.link[0]?.['@_href']) : String(item.link || ''),
    summary: String(item.description || item.summary || item.content || '').replace(/<[^>]+>/g, '').slice(0, 1800)
  }));
}

async function generateStructuredContent(item) {
  const prompt = `你是一位拥有 10 年经验的跨境独立站操盘手兼 Google SEO 主编。请深度剖析以下海外一手资讯，输出严格合法的 JSON 格式数据（不要包含任何 Markdown 代码块标签）。

【核心写作铁律 — 彻底消除 AI 机器味，契合 Google Helpful Content 算法】：
1. 严禁使用任何 AI 套话与官腔（绝对禁止出现：“总而言之”、“综上所述”、“随着人工智能的快速发展”、“赋能”、“闭环”、“抓手”、“值得注意的是”、“不难看出”等词汇）。
2. 采用真实人类主编第一人称实战视角（例如：“从我们实测的经验来看”、“如果你正在做独立站冷启动，真正该算的一笔账是…”），给出具体判断、优缺点取舍与可落地的操作动作。
3. 严格避免中英文名称重复（严禁出现“BrewPing / BrewPing”这种无意义重复）。

【JSON 字段精确规范】：
- "bilingual_name": 高点击国际化 SEO 标题。格式必须为：\`英文产品或核心主题 + 商业意图词 (Review / Pricing / Guide / Update)｜中文一句痛点与核心价值\`。例如：\`VORP AI Video Object Remover Review｜一键消除视频路人与杂物的效率神器\`。
- "track": 所属赛道（严格从以下四项选一：Google规则、AI工具、独立开发、跨境电商）
- "core_changes": 符合 Google 精选摘要（Featured Snippet）规范的核心结论（70字以内，用大白话直接说明它解决了什么痛点、最适合哪类人）。
- "monetization": 变现与联盟潜力（80字以内，点明适合挂载哪类软件的 Affiliate 联盟佣金、适合投放的广告词或国内自媒体引流变现切入点）。
- "slug": 高权重英文 SEO URL 别名（全部小写字母与连字符，包含核心词 + review/guide/update，如 vorp-ai-video-remover-review）。
- "tags": 字符串数组，3个高搜索量英文标签（全部小写），如 ["ai-video-tools", "creator-workflow", "saas-review"]。
- "markdown_body": 一篇 750 字左右、排版极度清爽的深度商业评测文章，必须严格包含以下结构：
  1. 开头先用一段 2～3 句话的【主编第一人称犀利点评】破题，直接给出结论（值不值得用、适合谁）。
  2. 紧接着输出一张标准的 Markdown 【核心参数与商业评估速览表】，包含列：\`| 评估维度 | 详细分析 |\`，行包含：\`核心定位\`、\`解决痛点\`、\`适用人群\`、\`性价比与定价趋势\`、\`商业变现潜力\`。
  3. 使用 3 个具体、有信息量的二级标题展开深度解析（禁止使用“1. 发生了什么变化”这种死板模板标题，要根据产品内容起吸引人的具体小标题）。
  4. 文末增加一个 \`## 常见问题解答 (FAQ)\` 板块，写出 2 个真实用户在 Google 最可能搜索的长尾问题（用加粗提问 + 简明直接回答），帮助页面抢占 Google 搜索长尾流量。

原始标题：${item.title}
原始链接：${item.link}
原始内容摘要：${item.summary}`;

  const res = await fetch(`https://${H_DEEPSEEK}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.AI_API_KEY}`
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: [
        { role: 'system', content: '你是一个厌恶空洞套话、只讲实战干货与商业变现逻辑的资深科技媒体主编。' },
        { role: 'user', content: prompt }
      ],
      response_format: { type: 'json_object' },
      temperature: 0.75
    })
  });

  const data = await res.json();
  if (!data.choices?.[0]?.message?.content) {
    throw new Error(`AI 响应异常: ${JSON.stringify(data)}`);
  }
  return JSON.parse(data.choices[0].message.content);
}

async function pushToFeishuGroupBot(record, originalLink) {
  const hookUrl = process.env.FEISHU_BOT_WEBHOOK;
  if (!hookUrl) return;

  const textContent = `【${record.track}｜${record.task}】\n📌 标题：${record.bilingual_name}\n💡 核心结论：${record.core_changes}\n💰 变现切入：${record.monetization}\n🔗 原文直达：${originalLink}`;

  const res = await fetch(hookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      msg_type: 'text',
      content: { text: textContent }
    })
  });
  const data = await res.json();
  console.log(`飞书群推送结果 [${record.bilingual_name}]:`, JSON.stringify(data));
}

async function appendToCsv(record, originalLink) {
  const esc = (str) => `"${String(str || '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
  const dateStr = new Date().toISOString().split('T')[0];
  let exists = true;
  try {
    await fs.access(CSV_FILE);
  } catch {
    exists = false;
  }
  if (!exists) {
    const header = '\uFEFF日期,来源任务,工具或资讯名称,所属赛道,核心功能与变化,变现与联盟潜力,原文链接\n';
    await fs.writeFile(CSV_FILE, header, 'utf-8');
  }
  const row = [
    esc(dateStr),
    esc(record.task),
    esc(record.bilingual_name),
    esc(record.track),
    esc(record.core_changes),
    esc(record.monetization),
    esc(originalLink)
  ].join(',') + '\n';
  await fs.appendFile(CSV_FILE, row, 'utf-8');
}

async function saveAstroPost(aiData, originalLink, subDir) {
  const targetDir = path.join(POSTS_BASE_DIR, subDir);
  await fs.mkdir(targetDir, { recursive: true });
  const dateStr = new Date().toISOString().split('T')[0];
  const safeSlug = (aiData.slug || `post-${Date.now()}`).replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  const fileName = `${dateStr}-${safeSlug}.md`;
  const filePath = path.join(targetDir, fileName);

  const frontmatter = `---
title: "${aiData.bilingual_name.replace(/"/g, '\\"')}"
pubDatetime: ${new Date().toISOString()}
description: "${aiData.core_changes.replace(/"/g, '\\"')}"
tags: ${JSON.stringify(aiData.tags || [aiData.track])}
draft: false
---

${aiData.markdown_body}

---
> **🚀 主编商业与联盟变现建议**：${aiData.monetization}  
> **🔗 官方直达与工具试用**：[前往官网体验 / 查看一手详情 →](${originalLink})
`;

  await fs.writeFile(filePath, frontmatter, 'utf-8');
  console.log(`已生成深度 SEO 评测文章: src/content/posts/${subDir}/${fileName}`);
}

async function main() {
  let history = [];
  try {
    const raw = await fs.readFile(HISTORY_FILE, 'utf-8');
    history = JSON.parse(raw);
  } catch {
    await fs.mkdir(path.dirname(HISTORY_FILE), { recursive: true });
  }

  const historySet = new Set(history);
  let newCount = 0;

  for (const feed of RSS_FEEDS) {
    console.log(`正在抓取 [${feed.task}]: ${feed.url}`);
    try {
      const items = await fetchRssItems(feed.url);
      const latestItems = items.slice(0, 2);

      for (const item of latestItems) {
        if (!item.link || historySet.has(item.link)) continue;

        try {
          console.log(`深度剖析新文章: ${item.title}`);
          const aiResult = await generateStructuredContent(item);

          await pushToFeishuGroupBot({
            ...aiResult,
            task: feed.task
          }, item.link);

          await appendToCsv({
            ...aiResult,
            task: feed.task
          }, item.link);

          await saveAstroPost(aiResult, item.link, feed.dir);

          historySet.add(item.link);
          newCount++;
        } catch (itemErr) {
          console.error(`单篇文章处理失败 [${item.title}]:`, itemErr.message);
        }
      }
    } catch (err) {
      console.error(`抓取源出错 [${feed.url}]:`, err.message);
    }
  }

  const updatedHistory = Array.from(historySet).slice(-1000);
  await fs.writeFile(HISTORY_FILE, JSON.stringify(updatedHistory, null, 2), 'utf-8');
  console.log(`运行结束，本次共处理 ${newCount} 篇深度内容。`);
}

main();
