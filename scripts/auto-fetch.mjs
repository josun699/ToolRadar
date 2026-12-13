import fs from 'fs/promises';
import path from 'path';
import { XMLParser } from 'fast-xml-parser';

const xmlParser = new XMLParser({ ignoreAttributes: false });

const H_GOOGLE = ['developers', 'google', 'com'].join('.');
const H_PH = ['www', 'producthunt', 'com'].join('.');
const H_HN = ['hnrss', 'org'].join('.');
const H_SHOPIFY = ['www', 'shopify', 'com'].join('.');
const H_FEISHU = ['open', 'feishu', 'cn'].join('.');
const H_DEEPSEEK = ['api', 'deepseek', 'com'].join('.');

const RSS_FEEDS = [
  { task: 'Google生态', dir: 'google-seo', url: `https://${H_GOOGLE}/search/blog/feeds/posts/default` },
  { task: 'AI工具与独立开发', dir: 'ai-tools', url: `https://${H_PH}/feed` },
  { task: 'AI工具与独立开发', dir: 'indie-dev', url: `https://${H_HN}/frontpage?points=100` },
  { task: '跨境电商与增长营销', dir: 'ecommerce', url: `https://${H_SHOPIFY}/blog/feed.xml` }
];

const HISTORY_FILE = path.resolve('data/history.json');
const POSTS_BASE_DIR = path.resolve('src/content/posts');

async function fetchRssItems(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'ToolRadar-Bot/1.0' } });
  const xml = await res.text();
  const parsed = xmlParser.parse(xml);
  const items = parsed?.rss?.channel?.item || parsed?.feed?.entry || [];
  const list = Array.isArray(items) ? items : [items];
  return list.map(item => ({
    title: typeof item.title === 'object' ? item.title['#text'] : String(item.title || ''),
    link: typeof item.link === 'object' ? (item.link['@_href'] || item.link[0]?.['@_href']) : String(item.link || ''),
    summary: String(item.description || item.summary || item.content || '').replace(/<[^>]+>/g, '').slice(0, 1500)
  }));
}

async function getFeishuToken() {
  try {
    const res = await fetch(`https://${H_FEISHU}/open-apis/auth/v3/tenant_access_token/internal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_id: process.env.FEISHU_APP_ID,
        app_secret: process.env.FEISHU_APP_SECRET
      })
    });
    const data = await res.json();
    if (!data.tenant_access_token) {
      console.warn(`飞书鉴权跳过: ${JSON.stringify(data)}`);
      return null;
    }
    return data.tenant_access_token;
  } catch (e) {
    console.warn(`飞书连接异常: ${e.message}`);
    return null;
  }
}

async function generateStructuredContent(item) {
  const prompt = `你是一个精通跨境电商、独立开发与 Google SEO 变现的商业内容主编。请阅读以下资讯，输出严格的 JSON 格式数据，不要包含任何 Markdown 代码块标记。

JSON 字段要求：
- "bilingual_name": 中英双语工具或资讯名称（格式：中文简述 / 英文原名，如：上下文隔离插件 / context-mode）
- "track": 所属赛道（严格从以下四项选一：Google规则、AI工具、独立开发、跨境电商）
- "core_changes": 核心功能与变化（80字以内，用平实、直接的语言说清它解决了什么痛点、带来了什么改变）
- "monetization": 变现与联盟潜力（80字以内，点明适合做什么内容引流、卖什么服务或挂载哪类工具的 Affiliate 联盟）
- "slug": 英文 URL 别名（小写字母与连字符，如 context-mode-review）
- "tags": 字符串数组，2到3个英文或中文核心标签，如 ["ai-tools", "productivity"]
- "markdown_body": 一篇可直接发布在独立站的深度解读/实操文章（500字左右，包含：1. 发生了什么变化；2. 对商家/开发者的实际影响；3. 实操与变现建议。使用 Markdown 二级标题排版）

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
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
      temperature: 0.7
    })
  });

  const data = await res.json();
  if (!data.choices?.[0]?.message?.content) {
    throw new Error(`AI 响应异常: ${JSON.stringify(data)}`);
  }
  return JSON.parse(data.choices[0].message.content);
}

async function pushToFeishu(token, record) {
  if (!token) return;
  const url = `https://${H_FEISHU}/open-apis/bitable/v1/apps/${process.env.FEISHU_APP_TOKEN}/tables/${process.env.FEISHU_TABLE_ID}/records`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      fields: {
        '日期': Date.now(),
        '来源任务': record.task,
        '工具或资讯名称': record.bilingual_name,
        '所属赛道': record.track,
        '核心功能与变化': record.core_changes,
        '变现与联盟潜力': record.monetization,
        '独立站完整草稿': record.markdown_body
      }
    })
  });
  const data = await res.json();
  if (data.code !== 0) {
    console.error(`写入飞书失败 [${record.bilingual_name}]:`, JSON.stringify(data));
  } else {
    console.log(`成功写入飞书: ${record.bilingual_name}`);
  }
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
> **商业与变现切入点**：${aiData.monetization}  
> **参考来源**：[点击查看原文](${originalLink})
`;

  await fs.writeFile(filePath, frontmatter, 'utf-8');
  console.log(`已生成 AstroPaper 文章: src/content/posts/${subDir}/${fileName}`);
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
  const feishuToken = await getFeishuToken();
  let newCount = 0;

  for (const feed of RSS_FEEDS) {
    console.log(`正在抓取 [${feed.task}]: ${feed.url}`);
    try {
      const items = await fetchRssItems(feed.url);
      const latestItems = items.slice(0, 2);

      for (const item of latestItems) {
        if (!item.link || historySet.has(item.link)) continue;

        try {
          console.log(`处理新文章: ${item.title}`);
          const aiResult = await generateStructuredContent(item);

          await pushToFeishu(feishuToken, {
            ...aiResult,
            task: feed.task
          });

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
  console.log(`运行结束，本次共处理 ${newCount} 篇新内容。`);
}

main();
