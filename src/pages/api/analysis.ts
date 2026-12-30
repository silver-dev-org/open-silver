import {
  consultByAudio,
  UnreadableAudioError,
} from "@/behavioral-checker/client-assistance/core/actions/ConsultByAudio";
import { InvalidModelResponseError } from "@/behavioral-checker/client-assistance/infrastructure/gateway-ai-client";
import {
  addFeedbackToNotion,
  NotionOperationError,
} from "@/behavioral-checker/notion/database";
import { MAX_QUESTION_LENGTH } from "@/behavioral-checker/constants";
import { questions } from "@/behavioral-checker/data/questions";
import { MAX_UPLOAD_BYTES } from "@/lib/constants";
import { createRouteLog, describeError, type RouteLog } from "@/lib/route-log";
import { promises as fs } from "fs";
import multer from "multer";
import { NextApiRequest, NextApiResponse } from "next";
import os from "os";
import path from "path";
import { z } from "zod";

const analysisFieldsSchema = z.object({
  id: z.enum(questions.map((question) => question.id)),
  question: z.string().min(1).max(MAX_QUESTION_LENGTH),
});

const storage = multer.diskStorage({
  destination: os.tmpdir(),
  filename: (_, file, cb) => {
    const extension = path.extname(file.originalname) || ".wav";
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
    fields: 5,
    fieldSize: 4_096,
  },
});

const handler = async (
  req: NextApiRequest,
  res: NextApiResponse,
  log: RouteLog,
) => {
  try {
    if (req.method !== "POST") {
      log.info("method_not_allowed");
      return res.status(405).json({ error: "Method not allowed" });
    }

    const file = (req as any).file;
    if (!file) {
      log.info("no_file");
      return res.status(400).json({ error: "No file uploaded" });
    }

    const filePath = path.join(os.tmpdir(), file.filename);
    const parsed = analysisFieldsSchema.safeParse(req.body);
    if (!parsed.success) {
      log.info("bad_request");
      return res.status(400).json({ error: "Invalid request" });
    }
    const { id, question } = parsed.data;
    log.set({ questionId: id });

    const result = await consultByAudio.invoke(id, question, filePath, log);

    try {
      log.phase("notion");
      await addFeedbackToNotion(result);
    } catch (error) {
      log.warn("notion_write_failed", {
        "notion.operation": "addFeedbackToNotion",
        "notion.timed_out":
          error instanceof NotionOperationError && error.timedOut,
        error: describeError(error),
      });
      return res.status(202).json({ ...result, notionPersisted: false });
    }

    log.info("success");
    res.status(200).json(result);
  } catch (error) {
    if (error instanceof InvalidModelResponseError) {
      log.error("invalid_model_response", { error: describeError(error) });
      res.status(502).json({ error: "invalid_model_response" });
    } else if (error instanceof UnreadableAudioError) {
      log.warn("unreadable_audio", { error: describeError(error.cause) });
      res.status(400).json({ error: "unreadable_audio" });
    } else if (log.gatewayUnavailable(error)) {
      res.status(503).json({ error: "analysis_unavailable" });
    } else {
      log.unexpected(error);
      res.status(500).json({ error: "Error processing audio" });
    }
  } finally {
    const filename = (req as any).file?.filename;
    if (filename) {
      try {
        await fs.unlink(path.join(os.tmpdir(), filename));
      } catch (error) {
        console.error("Error deleting temporary file:", error);
      }
    }
  }
};

const middleware = upload.single("audio");
const multerMiddleware = (req: any, res: any, log: RouteLog, next: any) =>
  middleware(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      log.info("upload_refused", { code: err.code });
      return err.code === "LIMIT_FILE_SIZE"
        ? res.status(413).json({ error: "File too large" })
        : res.status(400).json({ error: "Invalid upload" });
    }
    if ((err as NodeJS.ErrnoException).syscall) {
      log.error("upload_error", { error: describeError(err) });
      return res.status(500).json({ error: "File upload error" });
    }
    log.info("invalid_upload");
    return res.status(400).json({ error: "Invalid upload" });
  });

export const config = {
  maxDuration: 120,
  api: {
    bodyParser: false,
  },
};

export default (req: NextApiRequest, res: NextApiResponse) => {
  const log = createRouteLog<"transcribe" | "consult" | "notion">(
    "/api/analysis",
  );
  return multerMiddleware(req, res, log, () => handler(req, res, log));
};
