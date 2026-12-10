import { env } from "../config/env.js";

export interface EmailProvider {
  sendInvitationEmail(params: {
    to: string;
    recipientName: string;
    roleLabel: string;
    activationUrl: string;
    expiresAt: Date;
  }): Promise<{ delivered: boolean; previewUrl?: string }>;
}

class ProductionAwareEmailProvider implements EmailProvider {
  async sendInvitationEmail(params: {
    to: string;
    recipientName: string;
    roleLabel: string;
    activationUrl: string;
    expiresAt: Date;
  }): Promise<{ delivered: boolean; previewUrl?: string }> {
    if (env.EMAIL_WEBHOOK_URL) {
      const response = await fetch(env.EMAIL_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: params.to,
          subject: `Activate your MedChain EHR ${params.roleLabel} account`,
          recipientName: params.recipientName,
          activationUrl: params.activationUrl,
          expiresAt: params.expiresAt.toISOString(),
        }),
      });
      if (!response.ok) {
        throw new Error(`Email webhook failed with status ${response.status}`);
      }
      return { delivered: true };
    }

    // In non-production environments without an external mail relay, return
    // the activation link to the authorized onboarding caller for verification.
    if (env.NODE_ENV !== "production") {
      if (env.NODE_ENV === "development") {
        console.info(
          `[DEV INVITE] ${params.roleLabel} (${params.to}) -> ${params.activationUrl}`,
        );
      }
      return { delivered: false, previewUrl: params.activationUrl };
    }

    throw new Error(
      "EMAIL_WEBHOOK_URL must be configured in production to deliver account invitations.",
    );
  }
}

export const emailService: EmailProvider = new ProductionAwareEmailProvider();
