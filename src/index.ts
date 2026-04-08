#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import {
  screenshotSchema,
  handleScreenshot,
} from "./tools/screenshot.js";
import {
  metadataSchema,
  handleMetadata,
} from "./tools/metadata.js";
import {
  submitReviewSchema,
  handleSubmitReview,
} from "./tools/submit-review.js";

const server = new McpServer({
  name: "shipkit",
  version: "0.1.0",
});

// --- screenshot tool ---
server.tool(
  "screenshot",
  "Take a screenshot of the iOS app running in the Simulator via xcrun simctl. Designed to integrate with XcodeBuildMCP for building before capture.",
  screenshotSchema.shape,
  async (params) => {
    const input = screenshotSchema.parse(params);
    return handleScreenshot(input);
  },
);

// --- metadata tool ---
server.tool(
  "metadata",
  "Manage App Store Connect metadata — get or update title, subtitle, description, keywords, and whatsNew for a given locale.",
  metadataSchema.shape,
  async (params) => {
    const input = metadataSchema.parse(params);
    return handleMetadata(input);
  },
);

// --- submit-review tool ---
server.tool(
  "submit-review",
  "Submit an app for App Store review via App Store Connect API. Creates a review submission for the latest editable version.",
  submitReviewSchema.shape,
  async (params) => {
    const input = submitReviewSchema.parse(params);
    return handleSubmitReview(input);
  },
);

// --- start server ---
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("ShipKit MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
