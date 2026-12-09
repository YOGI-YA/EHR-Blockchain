import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { errorMiddleware } from "../src/middleware/error.middleware.js";
import { validate } from "../src/middleware/validate.middleware.js";
import { loginSchema, registerSchema } from "../src/validators/auth.validator.js";

function createTestApp() {
  const testApp = express();
  testApp.use(express.json());

  testApp.post("/register-test", validate(registerSchema), (req, res) => {
    res.status(200).json({
      body: req.body,
      validated: req.validated,
    });
  });

  testApp.post("/login-test", validate(loginSchema), (req, res) => {
    res.status(200).json({
      body: req.body,
    });
  });

  testApp.get(
    "/records/:id",
    validate({
      params: z.object({
        id: z.string().uuid("Invalid record ID"),
      }),
      query: z.object({
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(10),
      }),
    }),
    (req, res) => {
      res.status(200).json({
        validated: req.validated,
      });
    },
  );

  testApp.use(errorMiddleware);
  return testApp;
}

describe("validate middleware & auth validators", () => {
  const app = createTestApp();

  it("validates, trims, lowercases email, and strips unexpected role from register payload", async () => {
    const res = await request(app).post("/register-test").send({
      fullName: "  Aarav Sharma  ",
      email: "  AARAV@Example.COM ",
      password: "Password@123",
      role: "HOSPITAL_ADMIN",
    });

    expect(res.status).toBe(200);
    expect(res.body.body).toEqual({
      fullName: "Aarav Sharma",
      email: "aarav@example.com",
      password: "Password@123",
    });
    expect(res.body.body.role).toBeUndefined();
    expect(res.body.validated.body).toEqual(res.body.body);
  });

  it("returns 400 VALIDATION_ERROR with field details on weak password and invalid email", async () => {
    const res = await request(app).post("/register-test").send({
      fullName: "A",
      email: "not-an-email",
      password: "weak",
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errorCode).toBe("VALIDATION_ERROR");
    expect(Array.isArray(res.body.details)).toBe(true);
    const fields = res.body.details.map((d: { field: string }) => d.field);
    expect(fields).toContain("fullName");
    expect(fields).toContain("email");
    expect(fields).toContain("password");
  });

  it("returns 400 VALIDATION_ERROR when request body is missing", async () => {
    const res = await request(app).post("/register-test");

    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe("VALIDATION_ERROR");
  });

  it("validates params and query in Express 5 without throwing on read-only req.query", async () => {
    const validUuid = "11111111-1111-4111-8111-111111111111";
    const res = await request(app).get(`/records/${validUuid}?page=2&limit=25`);

    expect(res.status).toBe(200);
    expect(res.body.validated).toEqual({
      params: { id: validUuid },
      query: { page: 2, limit: 25 },
    });
  });

  it("returns 400 VALIDATION_ERROR when params or query fail validation", async () => {
    const res = await request(app).get("/records/not-a-uuid?page=0&limit=500");

    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe("VALIDATION_ERROR");
    const locations = res.body.details.map((d: { location: string }) => d.location);
    expect(locations).toContain("params");
    expect(locations).toContain("query");
  });

  it("validates loginSchema properly", async () => {
    const okRes = await request(app).post("/login-test").send({
      email: "  USER@Test.org ",
      password: "AnyPassword1!",
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.body.email).toBe("user@test.org");

    const badRes = await request(app).post("/login-test").send({
      email: "bad",
      password: "",
    });
    expect(badRes.status).toBe(400);
    expect(badRes.body.errorCode).toBe("VALIDATION_ERROR");
  });

  it("returns 400 INVALID_JSON on malformed JSON payload", async () => {
    const res = await request(app)
      .post("/register-test")
      .set("Content-Type", "application/json")
      .send('{"fullName": "Broken');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errorCode).toBe("INVALID_JSON");
  });
});
