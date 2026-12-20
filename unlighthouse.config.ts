/// <reference types="unlighthouse" />
import { defineUnlighthouseConfig } from "unlighthouse/config";

export default defineUnlighthouseConfig({
  cache: false,
  // Keep simultaneous Chrome audits from competing for the CI runner's CPU.
  puppeteerClusterOptions: process.env.CI ? { maxConcurrency: 1 } : {},
  scanner: {
    samples: 2,
    device: "desktop",
    throttle: true,
  },

  ci: {
    budget: {
      accessibility: 90,
      "best-practices": 90,
      performance: 80,
      seo: 90,
    },
  },
});
