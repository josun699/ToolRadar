name: Auto Fetch RSS & Publish

on:
  schedule:
    - cron: '30 22 * * *'
  workflow_dispatch:

jobs:
  build-and-publish:
    runs-on: ubuntu-latest
    steps:
      - name: 拉取仓库代码
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: 配置 Node.js 环境
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: 安装解析依赖
        run: npm install --no-save fast-xml-parser

      - name: 执行抓取与 AI 处理脚本
        env:
          FEISHU_BOT_WEBHOOK: ${{ secrets.FEISHU_BOT_WEBHOOK }}
          AI_API_KEY: ${{ secrets.AI_API_KEY }}
        run: node scripts/auto-fetch.mjs

      - name: 自动升级品牌文案并提交最新文章回仓库
        run: |
          git checkout 45113e7 -- src/config.ts src/pages/index.astro
          node -e '
            const fs = require("fs");
            let cfg = fs.readFileSync("src/config.ts", "utf8");
            cfg = cfg.replace(/AstroPaper/g, "ToolRadar");
            fs.writeFileSync("src/config.ts", cfg);
            let idx = fs.readFileSync("src/pages/index.astro", "utf8");
            idx = idx.replace(/Mingalaba/g, "ToolRadar");
            idx = idx.replace(/AstroPaper is a minimal[^<]*/g, "Daily curated AI productivity tools, cross-border e-commerce software, Google SEO algorithm updates, and indie hacker SaaS reviews with actionable monetization insights.");
            fs.writeFileSync("src/pages/index.astro", idx);
          '
          git config --global user.name "github-actions[bot]"
          git config --global user.email "41898282+github-actions[bot]@https://github.com"
          git add -A
          git diff --quiet && git diff --staged --quiet || (git commit -m "docs: update brand and auto publish reviews" && git push)

      - name: 配置 pnpm 并编译静态网站
        uses: pnpm/action-setup@v4
        with:
          version: 9
      - run: pnpm install && pnpm build

      - name: 确保项目存在并全自动部署上线到 Cloudflare Pages
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CF_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CF_ACCOUNT_ID }}
        run: |
          npx wrangler pages project create toolradar --production-branch=main || true
          npx wrangler pages deploy dist --project-name=toolradar --commit-dirty=true
