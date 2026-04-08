import { z } from "zod";
import { $ } from "zx";

export const screenshotSchema = z.object({
  scheme: z.string().describe("Xcode scheme name to identify the app"),
  simulatorName: z
    .string()
    .default("iPhone 16 Pro")
    .describe("Simulator device name (default: iPhone 16 Pro)"),
});

export type ScreenshotInput = z.infer<typeof screenshotSchema>;

export const screenshotToolDefinition = {
  name: "screenshot",
  description:
    "Take a screenshot of the iOS app running in the Simulator. " +
    "Uses xcrun simctl to capture the current screen. " +
    "Designed to integrate with XcodeBuildMCP for building before capture.",
  inputSchema: {
    type: "object" as const,
    properties: {
      scheme: {
        type: "string",
        description: "Xcode scheme name to identify the app",
      },
      simulatorName: {
        type: "string",
        description: "Simulator device name (default: iPhone 16 Pro)",
        default: "iPhone 16 Pro",
      },
    },
    required: ["scheme"],
  },
};

export async function handleScreenshot(
  input: ScreenshotInput,
): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  const { scheme, simulatorName } = input;
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `screenshot_${scheme}_${timestamp}.png`;
  const outputPath = `/tmp/${filename}`;

  try {
    // Find a booted simulator matching the name
    const deviceListResult =
      await $`xcrun simctl list devices booted --json`.quiet();
    const devices = JSON.parse(deviceListResult.stdout);

    let bootedDeviceUDID: string | null = null;

    for (const runtime of Object.values(devices.devices) as Array<
      Array<{ name: string; udid: string; state: string }>
    >) {
      for (const device of runtime) {
        if (
          device.state === "Booted" &&
          device.name.includes(simulatorName)
        ) {
          bootedDeviceUDID = device.udid;
          break;
        }
      }
      if (bootedDeviceUDID) break;
    }

    if (!bootedDeviceUDID) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: false,
                error: `No booted simulator found matching "${simulatorName}". Please boot a simulator first using Xcode or 'xcrun simctl boot'.`,
                hint: "You can use XcodeBuildMCP to build and launch the app, which will boot the simulator automatically.",
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    // Take the screenshot
    await $`xcrun simctl io ${bootedDeviceUDID} screenshot ${outputPath}`.quiet();

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              success: true,
              scheme,
              simulator: simulatorName,
              deviceUDID: bootedDeviceUDID,
              screenshotPath: outputPath,
              filename,
              message: `Screenshot captured from ${simulatorName} and saved to ${outputPath}`,
            },
            null,
            2,
          ),
        },
      ],
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              success: false,
              error: `Failed to capture screenshot: ${message}`,
              scheme,
              simulator: simulatorName,
              hint: "Ensure Xcode Command Line Tools are installed and a simulator is booted.",
            },
            null,
            2,
          ),
        },
      ],
    };
  }
}
