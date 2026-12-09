import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StatusBadge } from "@/components/StatusBadge";
import { ApiClientError, apiGet, apiPost, setCsrfToken } from "@/lib/api";

const pushMock = vi.fn();
const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    replace: replaceMock,
  }),
}));

const loginMock = vi.fn();
const registerPatientMock = vi.fn();

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    login: loginMock,
    registerPatient: registerPatientMock,
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
  getDashboardPath: (role: string) => {
    if (role === "DOCTOR") return "/doctor/dashboard";
    if (role === "HOSPITAL_ADMIN") return "/hospital/dashboard";
    return "/patient/dashboard";
  },
}));

import LoginPage from "@/app/(auth)/login/page";
import RegisterPage from "@/app/(auth)/register/page";

describe("Frontend API Client & UI Security Controls", () => {
  it("renders accurate integrity and permission status badges", () => {
    const { rerender } = render(<StatusBadge status="VERIFIED" />);
    expect(screen.getByText("Verified")).toBeInTheDocument();

    rerender(<StatusBadge status="VERIFICATION_FAILED" />);
    expect(screen.getByText("Verification Failed")).toBeInTheDocument();

    rerender(<StatusBadge status="VERIFICATION_UNAVAILABLE" />);
    expect(screen.getByText("Verification Unavailable")).toBeInTheDocument();

    rerender(<StatusBadge status="REVOKED" />);
    expect(screen.getByText("Revoked")).toBeInTheDocument();
  });

  it("sends credentials:include and attaches x-csrf-token only on state-changing requests", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            statusCode: 200,
            message: "OK",
            data: { ok: true },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    setCsrfToken("csrf-secret-123");

    await apiGet("/patients/me");
    const getCall = fetchSpy.mock.calls[0];
    expect(getCall[1]?.credentials).toBe("include");
    const getHeaders = getCall[1]?.headers as Headers;
    expect(getHeaders.get("x-csrf-token")).toBeNull();

    await apiPost("/access-grants", { doctorId: "doc-1" });
    const postCall = fetchSpy.mock.calls[1];
    expect(postCall[1]?.credentials).toBe("include");
    const postHeaders = postCall[1]?.headers as Headers;
    expect(postHeaders.get("x-csrf-token")).toBe("csrf-secret-123");

    fetchSpy.mockRestore();
    setCsrfToken(null);
  });

  it("maps API error envelopes into ApiClientError", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          statusCode: 403,
          message: "Forbidden",
          errorCode: "FORBIDDEN",
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(apiGet("/patients/other")).rejects.toBeInstanceOf(
      ApiClientError,
    );
    fetchSpy.mockRestore();
  });

  it("public registration page exposes only Patient registration without any role dropdown", () => {
    render(<RegisterPage />);

    expect(screen.getByText("Patient Registration")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByText(/Doctor/i, { selector: "option" })).not.toBeInTheDocument();
  });

  it("login page submits credentials and redirects to role dashboard", async () => {
    loginMock.mockResolvedValueOnce({
      id: "u-1",
      role: "DOCTOR",
      fullName: "Dr. Test",
      email: "doc@test.local",
    });

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "doc@test.local" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "StrongPass@123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(loginMock).toHaveBeenCalledWith("doc@test.local", "StrongPass@123");
      expect(pushMock).toHaveBeenCalledWith("/doctor/dashboard");
    });
  });
});
