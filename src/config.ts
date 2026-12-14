export default {
  site: {
    website: "https://pages.dev",
    author: "ToolRadar Editorial",
    profile: "https://pages.dev",
    desc: "Daily curated AI tools, cross-border e-commerce growth software, Google SEO updates, and indie hacker SaaS reviews with actionable monetization insights.",
    title: "ToolRadar — AI & E-Commerce Tools Radar",
    ogImage: "astropaper-og.jpg",
    lightAndDarkMode: true,
    dynamicOgImage: true,
    dir: "ltr",
    lang: "en",
    timezone: "Asia/Tokyo",
  },
  posts: {
    perIndex: 8,
    perPage: 10,
    scheduledPostMargin: 15 * 60 * 1000,
    showArchives: true,
    showBackButton: true,
    editPost: {
      enabled: false,
      text: "Suggest Changes",
      url: "",
    },
  },
} as const;
