import type { NextApiRequest, NextApiResponse } from "next";
import {
  addFeedbackToNotion,
  updateFeedbackInNotion,
} from "../../behavioral-checker/notion/database";
import {
  MAX_ANSWER_LENGTH,
  MAX_FLAGS,
  MAX_NOTION_TEXT_LENGTH,
  RESULTS,
} from "@/behavioral-checker/constants";
import { questions } from "@/behavioral-checker/data/questions";
import { createRouteLog } from "@/lib/route-log";
import { z } from "zod";

const notionText = z.string().max(MAX_NOTION_TEXT_LENGTH);
const flags = z.array(notionText).max(MAX_FLAGS);

const feedbackSchema = z.object({
  pageId: z
    .string()
    .regex(/^[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}$/i)
    .nullish(),
  questionId: z.enum(questions.map((question) => question.id)),
  question: notionText,
  response: z.string().max(MAX_ANSWER_LENGTH),
  result: z.enum(RESULTS),
  greenFlags: flags,
  redFlags: flags,
  feedbackScore: z.enum(RESULTS),
  feedbackText: notionText,
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const log = createRouteLog("/api/behavioral-feedback");
  if (req.method !== "POST") {
    log.info("method_not_allowed");
    return res.status(405).json({ message: "Method not allowed" });
  }

  try {
    const parsed = feedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      log.info("bad_request");
      return res.status(400).json({ message: "Invalid request" });
    }
    const { pageId, feedbackScore, feedbackText, ...feedbackData } =
      parsed.data;

    let recordId: string;

    if (pageId) {
      const found = await updateFeedbackInNotion(
        pageId,
        feedbackScore,
        feedbackText,
      );
      if (!found) {
        log.info("page_not_found");
        return res.status(404).json({ message: "Feedback record not found" });
      }
      recordId = pageId;
    } else {
      recordId = await addFeedbackToNotion({
        ...feedbackData,
        feedbackScore,
        feedbackText,
      });
    }

    log.info(pageId ? "updated" : "created");
    return res.status(200).json({ success: true, pageId: recordId });
  } catch (error) {
    log.unexpected(error);
    return res.status(500).json({ message: "Could not save your feedback." });
  }
}
