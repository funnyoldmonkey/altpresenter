/**
 * The AI Builder's check (v1.0.28): the slides it built go to the model as pictures with the app's measurements, under
 * a slide-by-slide checklist; its verdicts and fixes come back, and an answer with nothing to fix is an answer.
 */
import { describe, expect, it } from "vitest";
import { applyAiPresentationOps } from "@shared/ai-presentation-ops";
import {
  buildPresentationSystemPrompt,
  buildReviewSystemPrompt,
  reviewPresentationWithGemini,
  type FetchLike,
} from "../../src/main/ai/gemini-service";

const answer = (json: object) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] }), { status: 200 });

describe("the check", () => {
  it("sends each slide's facts then its picture, under the checklist, and reads the verdicts", async () => {
    let body: { systemInstruction: { parts: { text: string }[] }; contents: { parts: Record<string, unknown>[] }[] } | null = null;
    const fake: FetchLike = (_url, init) => {
      body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as typeof body;
      return Promise.resolve(
        answer({
          message: "One fix.",
          slides: [
            { slide: 2, ok: true, problems: [] },
            { slide: 3, ok: false, problems: ["Text cut off"] },
            { slide: 9, ok: true, problems: [] },
          ],
          ops: [{ op: "delete_element", slideIndex: 3, elementId: "el-1" }],
        }),
      );
    };
    const res = await reviewPresentationWithGemini(
      "key",
      "gemini-3.5-flash-lite",
      {
        outline: "Grace",
        deckTitle: "Sunday",
        slides: [{ slide: 2, image: "AAAA", facts: "id=\"a\" text" }, { slide: 3, image: "BBBB", facts: "id=\"b\" text" }],
        missing: ["announcements after - new years eve service 10pm"],
        template: "ember",
      },
      false,
      { fetchImpl: fake },
    );
    const parts = body!.contents[0]!.parts;
    expect(parts.filter((part) => "inline_data" in part)).toEqual([
      { inline_data: { mime_type: "image/jpeg", data: "AAAA" } },
      { inline_data: { mime_type: "image/jpeg", data: "BBBB" } },
    ]);
    expect(String(parts[0]!.text)).toContain("MISSING — on no slide (or cited by a slide that hardly shows it) and not skipped:\n- announcements after");
    expect(String(parts[0]!.text)).toContain("TWICE — none.");
    expect(String(parts[0]!.text)).toContain("TEMPLATE: ember");
    expect(String(parts[1]!.text)).toContain("SLIDE 2");
    const system = body!.systemInstruction.parts[0]!.text;
    for (const check of ["LEFTOVERS", "FIT", "PLACE", "CONTRAST", "BALANCE", "FAITHFUL"]) expect(system).toContain(check);
    // A slide it was not shown is not a verdict.
    expect(res.verdicts).toEqual([
      { slide: 2, ok: true, problems: [] },
      { slide: 3, ok: false, problems: ["Text cut off"] },
    ]);
    expect(res.ops).toHaveLength(1);
  });

  it("nothing to fix is an answer, not a failure", async () => {
    const res = await reviewPresentationWithGemini(
      "key",
      "gemini-3.5-flash-lite",
      { outline: "x", deckTitle: "y", slides: [{ slide: 1, image: "A", facts: "f" }] },
      false,
      { fetchImpl: () => Promise.resolve(answer({ message: "All good.", slides: [{ slide: 1, ok: true, problems: [] }], ops: [] })) },
    );
    expect(res.ops).toEqual([]);
    expect(res.verdicts).toEqual([{ slide: 1, ok: true, problems: [] }]);
    expect(buildReviewSystemPrompt()).toContain("look again");
  });
});

describe("build_slides", () => {
  it("builds slides by kind from the chosen template and reports it as the deck's look", () => {
    let n = 0;
    const res = applyAiPresentationOps([], "", 12192000, 6858000, [
      {
        op: "build_slides",
        template: "iron",
        slides: [
          { kind: "intro", title: "Men of Courage" },
          { kind: "cards", title: "Five", items: ["1", "2", "3", "4", "5"] },
          { kind: "scripture", text: "Be strong", reference: "Joshua 1:9" },
        ],
      },
    ], () => `u-${++n}`);
    expect(res.templateId).toBe("iron");
    expect(res.slides).toHaveLength(4);
  });

  it("is the tool the builder is told to use, with every template's layout", () => {
    const prompt = buildPresentationSystemPrompt();
    expect(prompt).toContain('"op":"build_slides"');
    expect(prompt).toContain("marble (light):");
    expect(prompt).toContain("body: title + 3 cards side by side");
  });
});
