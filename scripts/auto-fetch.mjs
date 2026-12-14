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

      - name: 配置 Node.js 环境
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: 安装解析依赖
        run: npm install --no-save fast-xml-parser

      - name: 执行抓取与 AI 处理脚本
        env:
          FEISHU_BOT_WEBHOOK: ${{ secrets.FEISHU_BOT_WEBHOOK }}
          AI_API_KEY: ${{ secrets.AI_API_KEY }}
        run: node scripts/auto-fetch.mjs

      - name: 提交生成的文章、CSV与去重记录回仓库
        run: |
          git config --global user.name "github-actions[bot]"
          git config --global user.email "41898282+github-actions[bot]@https://github.com"
          git add src/content/posts data/history.json data/digest.csv
          git diff --quiet && git diff --staged --quiet || (git commit -m "docs: auto publish new tool reviews" && git push)
