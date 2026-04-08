import { z } from "zod";
import { ASCClient } from "../asc-client.js";

export const metadataSchema = z.object({
  action: z.enum(["get", "update"]).describe("Whether to get or update metadata"),
  locale: z.string().default("ja").describe("Locale code (default: ja)"),
  fields: z
    .object({
      title: z.string().optional(),
      subtitle: z.string().optional(),
      description: z.string().optional(),
      keywords: z.string().optional(),
      whatsNew: z.string().optional(),
    })
    .optional()
    .describe("Fields to update (only used when action is 'update')"),
});

export type MetadataInput = z.infer<typeof metadataSchema>;

export const metadataToolDefinition = {
  name: "metadata",
  description:
    "Manage App Store Connect metadata for an iOS app. " +
    "Supports getting current metadata or updating fields like title, subtitle, " +
    "description, keywords, and release notes (whatsNew). " +
    "Requires ASC_KEY_ID, ASC_ISSUER_ID, and ASC_PRIVATE_KEY environment variables.",
  inputSchema: {
    type: "object" as const,
    properties: {
      action: {
        type: "string",
        enum: ["get", "update"],
        description: "Whether to get or update metadata",
      },
      locale: {
        type: "string",
        description: "Locale code (default: ja)",
        default: "ja",
      },
      fields: {
        type: "object",
        description: "Fields to update (only used when action is 'update')",
        properties: {
          title: { type: "string", description: "App name" },
          subtitle: { type: "string", description: "App subtitle" },
          description: { type: "string", description: "App description" },
          keywords: { type: "string", description: "Search keywords" },
          whatsNew: { type: "string", description: "Release notes / What's New" },
        },
      },
    },
    required: ["action"],
  },
};

export async function handleMetadata(
  input: MetadataInput,
): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  const { action, locale, fields } = input;
  const client = new ASCClient();

  if (!client.isConfigured()) {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              success: false,
              error: "App Store Connect credentials not configured.",
              requiredEnvVars: [
                "ASC_KEY_ID — Your API key ID from App Store Connect",
                "ASC_ISSUER_ID — Your issuer ID from App Store Connect",
                "ASC_PRIVATE_KEY — The .p8 private key contents",
              ],
              hint: "Set these environment variables before using the metadata tool.",
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (action === "get") {
    try {
      // List apps to find the primary app
      const appsResponse = await client.request("/apps?limit=1");

      if (appsResponse.status !== 200) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  success: false,
                  error: "Failed to fetch apps from App Store Connect",
                  statusCode: appsResponse.status,
                  response: appsResponse.data,
                },
                null,
                2,
              ),
            },
          ],
        };
      }

      const apps = appsResponse.data as {
        data: Array<{ id: string; attributes: { name: string; bundleId: string } }>;
      };

      if (!apps.data || apps.data.length === 0) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  success: false,
                  error: "No apps found in your App Store Connect account.",
                },
                null,
                2,
              ),
            },
          ],
        };
      }

      const appId = apps.data[0].id;

      // Fetch app info localizations for the given locale
      const localizationResponse = await client.request(
        `/apps/${appId}/appInfos`,
      );

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                action: "get",
                locale,
                appId,
                appName: apps.data[0].attributes.name,
                bundleId: apps.data[0].attributes.bundleId,
                metadata: localizationResponse.data,
              },
              null,
              2,
            ),
          },
        ],
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: false,
                error: `Failed to get metadata: ${message}`,
                action: "get",
                locale,
              },
              null,
              2,
            ),
          },
        ],
      };
    }
  }

  // action === "update"
  if (!fields || Object.keys(fields).length === 0) {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              success: false,
              error:
                "No fields provided for update. Specify at least one field: title, subtitle, description, keywords, whatsNew.",
              action: "update",
              locale,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  try {
    // List apps to find the primary app
    const appsResponse = await client.request("/apps?limit=1");
    const apps = appsResponse.data as {
      data: Array<{ id: string; attributes: { name: string } }>;
    };

    if (!apps.data || apps.data.length === 0) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: false,
                error: "No apps found in your App Store Connect account.",
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    const appId = apps.data[0].id;

    // Fetch app version localizations
    const versionsResponse = await client.request(
      `/apps/${appId}/appStoreVersions?filter[appStoreState]=PREPARE_FOR_SUBMISSION&limit=1`,
    );

    const versions = versionsResponse.data as {
      data: Array<{ id: string }>;
    };

    if (!versions.data || versions.data.length === 0) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: false,
                error:
                  "No editable App Store version found. Create a new version first.",
                appId,
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    const versionId = versions.data[0].id;

    // Fetch localizations for this version
    const localizationsResponse = await client.request(
      `/appStoreVersions/${versionId}/appStoreVersionLocalizations?filter[locale]=${locale}`,
    );

    const localizations = localizationsResponse.data as {
      data: Array<{ id: string }>;
    };

    if (!localizations.data || localizations.data.length === 0) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: false,
                error: `No localization found for locale "${locale}".`,
                appId,
                versionId,
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    const localizationId = localizations.data[0].id;

    // Build the attributes to update
    const attributes: Record<string, string> = {};
    if (fields.description !== undefined) attributes.description = fields.description;
    if (fields.keywords !== undefined) attributes.keywords = fields.keywords;
    if (fields.whatsNew !== undefined) attributes.whatsNew = fields.whatsNew;

    // Update version localization
    const updateResponse = await client.request(
      `/appStoreVersionLocalizations/${localizationId}`,
      {
        method: "PATCH",
        body: {
          data: {
            type: "appStoreVersionLocalizations",
            id: localizationId,
            attributes,
          },
        },
      },
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              success: updateResponse.status === 200,
              action: "update",
              locale,
              appId,
              versionId,
              localizationId,
              updatedFields: Object.keys(attributes),
              response: updateResponse.data,
            },
            null,
            2,
          ),
        },
      ],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              success: false,
              error: `Failed to update metadata: ${message}`,
              action: "update",
              locale,
              fields,
            },
            null,
            2,
          ),
        },
      ],
    };
  }
}
