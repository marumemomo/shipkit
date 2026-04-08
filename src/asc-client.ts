import * as crypto from "node:crypto";

/**
 * Minimal App Store Connect API client.
 * Generates JWT tokens and makes authenticated requests.
 */
export class ASCClient {
  private keyId: string;
  private issuerId: string;
  private privateKey: string;

  constructor(options?: {
    keyId?: string;
    issuerId?: string;
    privateKey?: string;
  }) {
    this.keyId = options?.keyId ?? process.env.ASC_KEY_ID ?? "";
    this.issuerId = options?.issuerId ?? process.env.ASC_ISSUER_ID ?? "";
    this.privateKey = options?.privateKey ?? process.env.ASC_PRIVATE_KEY ?? "";
  }

  /** Check whether credentials are configured. */
  isConfigured(): boolean {
    return !!(this.keyId && this.issuerId && this.privateKey);
  }

  /** Generate a signed JWT for the App Store Connect API. */
  generateToken(): string {
    const now = Math.floor(Date.now() / 1000);
    const header = {
      alg: "ES256",
      kid: this.keyId,
      typ: "JWT",
    };
    const payload = {
      iss: this.issuerId,
      iat: now,
      exp: now + 20 * 60, // 20 minutes
      aud: "appstoreconnect-v1",
    };

    const encode = (obj: object) =>
      Buffer.from(JSON.stringify(obj)).toString("base64url");

    const headerB64 = encode(header);
    const payloadB64 = encode(payload);
    const signingInput = `${headerB64}.${payloadB64}`;

    const sign = crypto.createSign("SHA256");
    sign.update(signingInput);
    const signature = sign.sign(this.privateKey, "base64url");

    return `${signingInput}.${signature}`;
  }

  /** Make an authenticated request to the App Store Connect API. */
  async request(
    path: string,
    options: {
      method?: string;
      body?: unknown;
    } = {},
  ): Promise<{ status: number; data: unknown }> {
    const token = this.generateToken();
    const url = `https://api.appstoreconnect.apple.com/v1${path}`;
    const method = options.method ?? "GET";

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    const fetchOptions: RequestInit = {
      method,
      headers,
    };

    if (options.body) {
      fetchOptions.body = JSON.stringify(options.body);
    }

    const response = await fetch(url, fetchOptions);
    const data = await response.json();

    return { status: response.status, data };
  }
}
