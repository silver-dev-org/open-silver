import { RESULTS } from "@/behavioral-checker/constants";
import { questions } from "@/behavioral-checker/data/questions";
import { getLastFeedback } from "@/behavioral-checker/notion/database";
import { NextApiRequest, NextApiResponse } from "next";
import { createRouteLog } from "@/lib/route-log";
import { z } from "zod";

const exampleRequestSchema = z.object({
  id: z.enum(questions.map((question) => question.id)),
  result: z.enum(RESULTS),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const log = createRouteLog("/api/example");
  if (req.method !== "POST") {
    log.info("method_not_allowed");
    return res.status(405).json({ error: "Método no permitido" });
  }

  try {
    const parsed = exampleRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      log.info("bad_request");
      return res.status(400).json({ error: "Faltan parámetros requeridos" });
    }

    const { id, result } = parsed.data;
    const feedback = await getLastFeedback(id, result);

    if (!feedback) {
      log.info("not_found");
      return res.status(204).end();
    }

    log.info("found");
    return res.status(200).json(feedback);
  } catch (error) {
    log.unexpected(error);
    return res.status(500).json({ error: "Error interno del servidor" });
  }
}
