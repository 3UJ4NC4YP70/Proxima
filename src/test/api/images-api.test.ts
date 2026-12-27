/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
/**
 * The image API end to end: upload, serve, list, delete, AI generate + edit,
 * and attaching a picture to a chat message.
 * Real Postgres (in memory), a stubbed Cloudflare Workers AI engine, fake login + fake AI.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/test-db";
import { resetImageProviderCache } from "@/lib/image";
import { signImageId } from "@/lib/image/public-url";
import { ctx, readSse, req } from "./helpers";

const state = vi.hoisted(() => ({
  db: undefined as unknown,
  userId: null as string | null,
  aiCalls: [] as { message: string; images?: { mime: string; width: number; dataUrl: string }[] }[],
}));

vi.mock("@/lib/db", () => ({
  db: new Proxy({}, { get: (_t, prop) => Reflect.get(state.db as object, prop) }),
}));
vi.mock("@/auth", () => ({
  auth: vi.fn(async () => (state.userId ? { user: { id: state.userId } } : null)),
}));
vi.mock("@/lib/ai", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ai")>();
  return {
    ...real,
    getAiProvider: () => ({
      id: "fake",
      label: "Fake AI",
      async complete(request: {
        message: string;
        images?: { mime: string; width: number; dataUrl: string }[];
      }) {
        state.aiCalls.push({ message: request.message, images: request.images });
        return "I can see it.";
      },
    }),
  };
});

const imagesRoute = await import("@/app/api/images/route");
const imageRoute = await import("@/app/api/images/[id]/route");
const generateRoute = await import("@/app/api/images/generate/route");
const editRoute = await import("@/app/api/images/[id]/edit/route");
const sourceRoute = await import("@/app/api/images/[id]/source/route");
const importRoute = await import("@/app/api/images/import/route");
const chatRoute = await import("@/app/api/chat/route");
const chatImageRoute = await import("@/app/api/chat/image/route");

// Route handlers take (request, context); these routes don't use the context.
type Empty = Record<string, never>;
const upload = (request: Request) => imagesRoute.POST(request, {} as Empty);
const list = (request: Request) => imagesRoute.GET(request, {} as Empty);
const serve = (request: Request, context: { params: Promise<{ id: string }> }) =>
  imageRoute.GET(request, context);
const remove = (request: Request, context: { params: Promise<{ id: string }> }) =>
  imageRoute.DELETE(request, context);
const generate = (request: Request) => generateRoute.POST(request, {} as Empty);
const edit = (request: Request, context: { params: Promise<{ id: string }> }) =>
  editRoute.POST(request, context);
const chat = (request: Request) => chatRoute.POST(request, {} as Empty);
const source = (request: Request, context: { params: Promise<{ id: string }> }) =>
  sourceRoute.GET(request, context);
const importImage = (request: Request) => importRoute.POST(request, {} as Empty);
const chatImage = (request: Request) => chatImageRoute.POST(request, {} as Empty);

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const pngDataUrl = `data:image/png;base64,${PNG_BASE64}`;

/** The real fetch, restored after the suite. The image engine is stubbed at
 * fetch level: Cloudflare answers with a real 1x1 PNG in its JSON envelope. */
const realFetch = globalThis.fetch;
const stubImageFetch = (impl: typeof fetch) => {
  globalThis.fetch = impl;
  resetImageProviderCache();
};
const cloudflareOk: typeof fetch = async () =>
  Response.json({ result: { image: PNG_BASE64 } });

let testDb: TestDb;
let userId: string;
let otherUserId: string;

beforeAll(async () => {
  testDb = await createTestDb();
  state.db = testDb.prisma;
  userId = (await testDb.prisma.user.create({ data: { email: "one@example.com" }, select: { id: true } })).id;
  otherUserId = (
    await testDb.prisma.user.create({ data: { email: "two@example.com" }, select: { id: true } })
  ).id;
  // Server engine: Cloudflare Workers AI, stubbed at fetch (see below).
  process.env.CLOUDFLARE_ACCOUNT_ID = "test-account";
  process.env.CLOUDFLARE_API_TOKEN = "cf-secret-token";
  // Image engines fetch the source through a signed link, so signing must work.
  process.env.AUTH_SECRET = "test-secret-for-signed-image-links";
});

afterAll(async () => {
  globalThis.fetch = realFetch;
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  await testDb.close();
});

beforeEach(async () => {
  state.userId = userId;
  state.aiCalls = [];
  stubImageFetch(cloudflareOk);
  await testDb.prisma.rateLimit.deleteMany();
  await testDb.prisma.imageAsset.deleteMany();
});

describe("POST /api/images (upload)", () => {
  it("requires sign-in", async () => {
    state.userId = null;
    const response = await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }));
    expect(response.status).toBe(401);
  });

  it("stores a picture and reports its real size", async () => {
    const response = await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }));
    expect(response.status).toBe(201);
    const { image } = await response.json();
    expect(image).toMatchObject({ mime: "image/png", width: 1, height: 1, source: "upload" });
    expect(image.url).toBe(`/api/images/${image.id}`);

    const served = await serve(req(`/api/images/${image.id}`), ctx(image.id));
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(served.headers.get("cache-control")).toContain("private");
    expect(served.headers.get("content-security-policy")).toContain("sandbox");
    expect(new Uint8Array(await served.arrayBuffer()).length).toBeGreaterThan(50);
  });

  it("refuses files that aren't pictures, and explains why", async () => {
    const text = await upload(
      req("/api/images", {
        method: "POST",
        body: { dataUrl: `data:image/png;base64,${btoa("hello world")}` },
      }),
    );
    expect(text.status).toBe(400);
    expect((await text.json()).error.message).toMatch(/PNG, JPEG or WebP/);

    const svg = await upload(
      req("/api/images", {
        method: "POST",
        body: {
          dataUrl: `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg"></svg>')}`,
        },
      }),
    );
    expect(svg.status).toBe(400);
    expect((await svg.json()).error.message).toMatch(/SVG/);
  });

  it("keeps other people's pictures private", async () => {
    const response = await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }));
    const { image } = await response.json();

    state.userId = otherUserId;
    const hidden = await serve(req(`/api/images/${image.id}`), ctx(image.id));
    expect(hidden.status).toBe(404);

    const notMine = await remove(req(`/api/images/${image.id}`, { method: "DELETE" }), ctx(image.id));
    expect(notMine.status).toBe(404);
  });

  it("deletes a picture", async () => {
    const { image } = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();
    const deleted = await remove(req(`/api/images/${image.id}`, { method: "DELETE" }), ctx(image.id));
    expect(deleted.status).toBe(204);
    expect((await serve(req(`/api/images/${image.id}`), ctx(image.id))).status).toBe(404);
  });
});

describe("GET /api/images/:id/source (signed link for AI engines)", () => {
  const signedPath = (id: string, expires = Date.now() + 60_000) =>
    `/api/images/${id}/source?exp=${expires}&sig=${signImageId(id, expires)}`;

  it("serves the picture to anyone holding a valid, unexpired signature", async () => {
    const { image } = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();

    state.userId = otherUserId;
    const signed = await source(req(signedPath(image.id)), ctx(image.id));
    expect(signed.status).toBe(200);
    expect(signed.headers.get("content-type")).toBe("image/png");
    expect(signed.headers.get("cache-control")).toContain("private");
    expect(signed.headers.get("x-robots-tag")).toContain("noindex");
    expect(new Uint8Array(await signed.arrayBuffer()).length).toBeGreaterThan(50);
  });

  it("refuses a missing, wrong or expired signature", async () => {
    const { image } = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();

    expect((await source(req(`/api/images/${image.id}/source`), ctx(image.id))).status).toBe(404);
    expect(
      (await source(req(`/api/images/${image.id}/source?exp=9999999999999&sig=nope`), ctx(image.id))).status,
    ).toBe(404);
    expect((await source(req(signedPath(image.id, Date.now() - 1000)), ctx(image.id))).status).toBe(404);
  });

  it("can't be used to read a different picture", async () => {
    const first = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();
    const second = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();
    // Signature made for the first picture, pointed at the second one.
    const stolen = signedPath(first.image.id).replace(first.image.id, second.image.id);
    expect((await source(req(stolen), ctx(second.image.id))).status).toBe(404);
  });
});

describe("POST /api/images/generate", () => {
  it("creates a picture through Cloudflare, names the engine, and lists it", async () => {
    const response = await generate(
      req("/api/images/generate", {
        method: "POST",
        body: { prompt: "a red boat on a lake", width: 512, height: 512, style: "photo" },
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.offline).toBe(false);
    expect(body.engine.id).toBe("cloudflare");
    // The stubbed Cloudflare engine answers with a real 1x1 PNG.
    expect(body.image).toMatchObject({ source: "generated", width: 1, height: 1 });
    expect(body.image.prompt).toContain("photorealistic");

    const stored = await testDb.prisma.imageAsset.findUniqueOrThrow({ where: { id: body.image.id } });
    expect(stored.mime).toBe("image/png");
    expect(stored.userId).toBe(userId);

    const gallery = await (await list(req("/api/images"))).json();
    expect(gallery.images[0].id).toBe(body.image.id);
  });

  it("validates the prompt", async () => {
    const short = await generate(req("/api/images/generate", { method: "POST", body: { prompt: "  " } }));
    expect(short.status).toBe(400);
    expect((await short.json()).error.code).toBe("validation_error");

    const huge = await generate(
      req("/api/images/generate", { method: "POST", body: { prompt: "x".repeat(2000) } }),
    );
    expect(huge.status).toBe(400);
  });

  it("limits how often one person can generate", async () => {
    const body = { prompt: "a small test picture" };
    for (let i = 0; i < 6; i++) {
      const ok = await generate(req("/api/images/generate", { method: "POST", body }));
      expect(ok.status).toBe(200);
    }
    const limited = await generate(req("/api/images/generate", { method: "POST", body }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
  });
});

describe("POST /api/images/:id/edit", () => {
  it("edits a stored picture and links it to the original", async () => {
    const { image } = await (
      await generate(req("/api/images/generate", { method: "POST", body: { prompt: "a quiet forest path" } }))
    ).json();

    const response = await edit(
      req(`/api/images/${image.id}/edit`, {
        method: "POST",
        body: { prompt: "make it snowy", strength: 0.7 },
      }),
      ctx(image.id),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.original).toBe(image.id);
    expect(body.image.source).toBe("edited");
    expect(body.image.id).not.toBe(image.id);

    const stored = await testDb.prisma.imageAsset.findUniqueOrThrow({ where: { id: body.image.id } });
    expect(stored.parentId).toBe(image.id);
    expect(stored.prompt).toContain("snowy");
  });

  it("can't edit somebody else's picture", async () => {
    const { image } = await (
      await generate(req("/api/images/generate", { method: "POST", body: { prompt: "a quiet forest path" } }))
    ).json();
    state.userId = otherUserId;
    const response = await edit(
      req(`/api/images/${image.id}/edit`, { method: "POST", body: { prompt: "make it snowy" } }),
      ctx(image.id),
    );
    expect(response.status).toBe(404);
  });
});

describe("Cloudflare Workers AI integration", () => {
  const CF_URL =
    "https://api.cloudflare.com/client/v4/accounts/test-account/ai/run/@cf/black-forest-labs/flux-2-klein-4b";

  it("generates and edits an owned image, storing real output with its parent", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    stubImageFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return Response.json({ result: { image: PNG_BASE64 } });
    }) as typeof fetch);

    const generated = await generate(
      req("/api/images/generate", { method: "POST", body: { prompt: "a blue boat" } }),
    );
    expect(generated.status).toBe(200);
    const first = await generated.json();
    expect(first.offline).toBe(false);
    expect(first.engine.id).toBe("cloudflare");

    const edited = await edit(
      req(`/api/images/${first.image.id}/edit`, { method: "POST", body: { prompt: "make it red" } }),
      ctx(first.image.id),
    );
    expect(edited.status).toBe(200);
    const second = await edited.json();
    expect(second.offline).toBe(false);
    expect(second.original).toBe(first.image.id);

    const saved = await testDb.prisma.imageAsset.findUniqueOrThrow({ where: { id: second.image.id } });
    expect(saved.parentId).toBe(first.image.id);
    expect(saved.userId).toBe(userId);
    expect(saved.mime).toBe("image/png");

    expect(calls.map((c) => c.url)).toEqual([CF_URL, CF_URL]);
    const form = calls[1].init!.body as FormData;
    expect(form.get("prompt")).toBe("make it red");
    const reference = form.get("input_image_0");
    expect(reference).toBeInstanceOf(Blob);
    expect((reference as Blob).type).toBe("image/png");
  });

  it("returns a useful error rather than fake art when Cloudflare refuses a request", async () => {
    stubImageFetch(
      vi.fn().mockResolvedValue(new Response("private details", { status: 401 })) as typeof fetch,
    );
    const result = await generate(
      req("/api/images/generate", { method: "POST", body: { prompt: "a boat" } }),
    );
    expect(result.status).toBe(502);
    const body = await result.json();
    expect(body.error.message).toMatch(/Workers AI permission/);
    expect(JSON.stringify(body)).not.toContain("cf-secret-token");
    expect(JSON.stringify(body)).not.toContain("private details");
  });
});

describe("pictures in a chat message", () => {
  it("stores picture details and hands the bytes to the AI", async () => {
    const { image } = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();

    const response = await chat(
      req("/api/chat", {
        method: "POST",
        body: { message: "What is in this picture?", images: [{ id: image.id }] },
      }),
    );
    expect(response.status).toBe(200);
    const events = await readSse(response);
    expect(events.some((event) => event.event === "done")).toBe(true);

    expect(state.aiCalls).toHaveLength(1);
    expect(state.aiCalls[0].images?.[0]).toMatchObject({ mime: "image/png", width: 1 });
    expect(state.aiCalls[0].message).toContain("picture is attached");

    const stored = await testDb.prisma.message.findFirstOrThrow({ where: { role: "user" } });
    const attachments = stored.attachments as { kind?: string; imageId?: string; url?: string }[];
    expect(attachments[0]).toMatchObject({
      kind: "image",
      imageId: image.id,
      url: `/api/images/${image.id}`,
    });
  });

  it("reuses the latest saved photo on later turns without saving it as a new attachment", async () => {
    const { image } = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();
    const first = await readSse(
      await chat(
        req("/api/chat", { method: "POST", body: { message: "What is this?", images: [{ id: image.id }] } }),
      ),
    );
    const conversationId = first.find((event) => event.event === "meta")!.data.conversationId;
    await readSse(
      await chat(
        req("/api/chat", { method: "POST", body: { message: "Check that photo's colour", conversationId } }),
      ),
    );
    expect(state.aiCalls[1].images?.[0].dataUrl).toBe(pngDataUrl);
    expect(state.aiCalls[1].message).toContain("earlier image-bearing user message");
    expect(state.aiCalls[1].message).not.toContain("picture is attached to this message");
    const saved = await testDb.prisma.message.findFirstOrThrow({
      where: { conversationId: String(conversationId), content: "Check that photo's colour" },
    });
    expect(saved.attachments).toBeNull();
  });

  it("uses only the latest image-bearing turn, and a new attachment takes precedence", async () => {
    const firstImage = (
      await (await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))).json()
    ).image;
    const secondImage = await testDb.prisma.imageAsset.create({
      data: {
        userId,
        mime: "image/png",
        width: 2,
        height: 2,
        bytes: new Uint8Array([1, 2, 3]),
        source: "upload",
      },
    });
    const first = await readSse(
      await chat(
        req("/api/chat", { method: "POST", body: { message: "First", images: [{ id: firstImage.id }] } }),
      ),
    );
    const conversationId = first.find((event) => event.event === "meta")!.data.conversationId;
    await readSse(
      await chat(
        req("/api/chat", {
          method: "POST",
          body: { message: "Second", conversationId, images: [{ id: secondImage.id }] },
        }),
      ),
    );
    expect(state.aiCalls[1].images).toHaveLength(1);
    expect(state.aiCalls[1].images![0].width).toBe(2);
    expect(state.aiCalls[1].message).not.toContain("earlier image-bearing");
    await readSse(
      await chat(req("/api/chat", { method: "POST", body: { message: "What colour?", conversationId } })),
    );
    expect(state.aiCalls[2].images).toHaveLength(1);
    expect(state.aiCalls[2].images![0].width).toBe(2);
  });

  it("does not reuse deleted images or images from another conversation", async () => {
    const { image } = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();
    const first = await readSse(
      await chat(
        req("/api/chat", { method: "POST", body: { message: "What is this?", images: [{ id: image.id }] } }),
      ),
    );
    const conversationId = first.find((event) => event.event === "meta")!.data.conversationId;
    await readSse(await chat(req("/api/chat", { method: "POST", body: { message: "What colour?" } })));
    expect(state.aiCalls[1].images).toHaveLength(0);
    await testDb.prisma.imageAsset.delete({ where: { id: image.id } });
    await readSse(
      await chat(req("/api/chat", { method: "POST", body: { message: "What colour?", conversationId } })),
    );
    expect(state.aiCalls[2].images).toHaveLength(0);
    expect(state.aiCalls[2].message).toContain("no longer available");
  });

  it("allows temporary follow-ups using owner-checked history without saving chat messages", async () => {
    const { image } = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();
    const before = await testDb.prisma.message.count();
    await readSse(
      await chat(
        req("/api/chat", {
          method: "POST",
          body: {
            temporary: true,
            message: "What colour?",
            history: [
              { role: "user", content: "What is this?", images: [{ id: image.id }] },
              { role: "assistant", content: "A photo." },
            ],
          },
        }),
      ),
    );
    expect(state.aiCalls[0].images?.[0].dataUrl).toBe(pngDataUrl);
    expect(await testDb.prisma.message.count()).toBe(before);
    state.userId = otherUserId;
    await readSse(
      await chat(
        req("/api/chat", {
          method: "POST",
          body: {
            temporary: true,
            message: "What colour?",
            history: [{ role: "user", content: "What is this?", images: [{ id: image.id }] }],
          },
        }),
      ),
    );
    expect(state.aiCalls[1].images).toHaveLength(0);
    expect(state.aiCalls[1].message).toContain("no longer available");
  });

  it("refuses a picture that belongs to someone else", async () => {
    state.userId = otherUserId;
    const { image } = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();
    state.userId = userId;

    const response = await chat(
      req("/api/chat", {
        method: "POST",
        body: { message: "What is in this picture?", images: [{ id: image.id }] },
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toMatch(/no longer available/i);
  });

  it("asks guests to sign in", async () => {
    state.userId = null;
    const response = await chat(
      req("/api/chat", {
        method: "POST",
        body: { message: "hi", images: [{ id: "cm00000000000000000000000" }] },
      }),
    );
    expect(response.status).toBe(401);
    expect((await response.json()).error.message).toMatch(/sign in/i);
  });
});

describe("POST /api/images/import", () => {
  it("stores a browser result with generated provenance", async () => {
    const response = await importImage(
      req("/api/images/import", {
        method: "POST",
        body: { dataUrl: pngDataUrl, prompt: "a browser picture", source: "generated" },
      }),
    );
    expect(response.status).toBe(201);
    const { image } = await response.json();
    expect(image).toMatchObject({ source: "generated", mime: "image/png", width: 1, height: 1 });
    expect(image.prompt).toBe("a browser picture");
  });

  it("links edits to an owned source and rejects another user's source", async () => {
    const { image: parent } = await (
      await upload(req("/api/images", { method: "POST", body: { dataUrl: pngDataUrl } }))
    ).json();
    const response = await importImage(
      req("/api/images/import", {
        method: "POST",
        body: {
          dataUrl: pngDataUrl,
          prompt: "make it snowy",
          source: "edited",
          parentId: parent.id,
        },
      }),
    );
    expect(response.status).toBe(201);
    const { image } = await response.json();
    expect(image.source).toBe("edited");
    expect((await testDb.prisma.imageAsset.findUniqueOrThrow({ where: { id: image.id } })).parentId).toBe(
      parent.id,
    );

    state.userId = otherUserId;
    const denied = await importImage(
      req("/api/images/import", {
        method: "POST",
        body: { dataUrl: pngDataUrl, source: "edited", parentId: parent.id },
      }),
    );
    expect(denied.status).toBe(404);
  });
});

describe("POST /api/chat/image", () => {
  it("rejects a temporary-chat image turn instead of saving it", async () => {
    const messagesBefore = await testDb.prisma.message.count();
    const response = await chatImage(
      req("/api/chat/image", {
        method: "POST",
        body: { prompt: "a red boat", temporary: true, dataUrl: pngDataUrl },
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toMatch(/Temporary chat/i);
    expect(await testDb.prisma.message.count()).toBe(messagesBefore);
  });

  it("creates a saved user and assistant turn from a Puter result", async () => {
    const response = await chatImage(
      req("/api/chat/image", {
        method: "POST",
        body: { prompt: "a red boat", mode: "generate", dataUrl: pngDataUrl },
      }),
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.engine.id).toBe("puter");
    expect(body.image.source).toBe("generated");
    expect(body.userMessage.role).toBe("user");
    expect(body.assistantMessage.role).toBe("assistant");
    expect(body.assistantMessage.attachments[0].imageId).toBe(body.image.id);
    expect(
      await testDb.prisma.message.count({ where: { conversationId: body.conversationId } }),
    ).toBe(2);
  });

  it("keeps edit parentage and can fall back to the configured server engine", async () => {
    const first = await (
      await chatImage(
        req("/api/chat/image", {
          method: "POST",
          body: { prompt: "a quiet forest", mode: "generate", dataUrl: pngDataUrl },
        }),
      )
    ).json();
    const editedResponse = await chatImage(
      req("/api/chat/image", {
        method: "POST",
        body: {
          prompt: "make it snowy",
          mode: "edit",
          conversationId: first.conversationId,
          sourceImageId: first.image.id,
          images: [{ id: first.image.id }],
          dataUrl: pngDataUrl,
        },
      }),
    );
    expect(editedResponse.status).toBe(201);
    const edited = await editedResponse.json();
    expect(edited.image.source).toBe("edited");
    expect(
      (await testDb.prisma.imageAsset.findUniqueOrThrow({ where: { id: edited.image.id } })).parentId,
    ).toBe(first.image.id);

    const fallbackResponse = await chatImage(
      req("/api/chat/image", {
        method: "POST",
        body: { prompt: "a mountain lake", mode: "generate" },
      }),
    );
    expect(fallbackResponse.status).toBe(201);
    const fallback = await fallbackResponse.json();
    expect(fallback.offline).toBe(false);
    expect(fallback.engine.id).toBe("cloudflare");
    expect(fallback.image.mime).toBe("image/png");
    expect(fallback.assistantMessage.content).toMatch(/created an image/i);
  });
});
