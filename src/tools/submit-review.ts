import { z } from "zod";
import { ASCClient } from "../asc-client.js";

export const submitReviewSchema = z.object({
  appId: z.string().describe("App Store Connect app ID"),
  platform: z
    .enum(["IOS", "MAC_OS"])
    .default("IOS")
    .describe("Platform to submit (default: IOS)"),
});

export type SubmitReviewInput = z.infer<typeof submitReviewSchema>;

export const submitReviewToolDefinition = {
  name: "submit-review",
  description:
    "Submit an app for App Store review via App Store Connect API. " +
    "Creates a review submission for the latest editable version. " +
    "Requires ASC_KEY_ID, ASC_ISSUER_ID, and ASC_PRIVATE_KEY environment variables.",
  inputSchema: {
    type: "object" as const,
    properties: {
      appId: {
        type: "string",
        description: "App Store Connect app ID",
      },
      platform: {
        type: "string",
        enum: ["IOS", "MAC_OS"],
        description: "Platform to submit (default: IOS)",
        default: "IOS",
      },
    },
    required: ["appId"],
  },
};

export async function handleSubmitReview(
  input: SubmitReviewInput,
): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  const { appId, platform } = input;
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
              hint: "Set these environment variables before using the submit-review tool.",
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  try {
    // Find the version in PREPARE_FOR_SUBMISSION state
    const platformFilter =
      platform === "IOS" ? "IOS" : "MAC_OS";
    const versionsResponse = await client.request(
      `/apps/${appId}/appStoreVersions?filter[appStoreState]=PREPARE_FOR_SUBMISSION&filter[platform]=${platformFilter}&limit=1`,
    );

    const versions = versionsResponse.data as {
      data: Array<{
        id: string;
        attributes: { versionString: string; appStoreState: string };
      }>;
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
                  "No version found in PREPARE_FOR_SUBMISSION state. " +
                  "Create a new version or ensure the current version is ready for submission.",
                appId,
                platform,
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    const version = versions.data[0];
    const versionId = version.id;
    const versionString = version.attributes.versionString;

    // Create a review submission
    const submissionResponse = await client.request(
      "/reviewSubmissions",
      {
        method: "POST",
        body: {
          data: {
            type: "reviewSubmissions",
            attributes: {
              platform: platformFilter,
            },
            relationships: {
              app: {
                data: {
                  type: "apps",
                  id: appId,
                },
              },
            },
          },
        },
      },
    );

    if (submissionResponse.status === 201 || submissionResponse.status === 200) {
      const submission = submissionResponse.data as {
        data: { id: string; attributes: { state: string } };
      };

      // Add the version to the submission as a submission item
      const submissionId = submission.data.id;
      await client.request("/reviewSubmissionItems", {
        method: "POST",
        body: {
          data: {
            type: "reviewSubmissionItems",
            relationships: {
              reviewSubmission: {
                data: {
                  type: "reviewSubmissions",
                  id: submissionId,
                },
              },
              appStoreVersion: {
                data: {
                  type: "appStoreVersions",
                  id: versionId,
                },
              },
            },
          },
        },
      });

      // Confirm the submission (submit for review)
      const confirmResponse = await client.request(
        `/reviewSubmissions/${submissionId}`,
        {
          method: "PATCH",
          body: {
            data: {
              type: "reviewSubmissions",
              id: submissionId,
              attributes: {
                submitted: true,
              },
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
                success: true,
                appId,
                platform,
                versionString,
                versionId,
                submissionId,
                state:
                  (confirmResponse.data as { data?: { attributes?: { state?: string } } })
                    ?.data?.attributes?.state ?? "SUBMITTED",
                message: `Version ${versionString} has been submitted for App Store review.`,
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              success: false,
              error: "Failed to create review submission.",
              appId,
              platform,
              versionString,
              statusCode: submissionResponse.status,
              response: submissionResponse.data,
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
              error: `Failed to submit for review: ${message}`,
              appId,
              platform,
            },
            null,
            2,
          ),
        },
      ],
    };
  }
}
