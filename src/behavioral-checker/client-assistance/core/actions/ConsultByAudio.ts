import { Question } from "@/behavioral-checker/data/questions";
import { gatewayStatus, type RouteLog } from "@/lib/route-log";
import { AssistanceResponse } from "../domain/Action";
import {
  clientAssistanceService,
  ClientAssistanceService,
} from "../domain/ClientAssitanceService";
import { sttClient, STTClient } from "../domain/STTClient";

export class UnreadableAudioError extends Error {
  name = "UnreadableAudioError";
}

class ConsultByAudio {
  constructor(
    private readonly sttClient: STTClient,
    private readonly clientAssistanceService: ClientAssistanceService,
  ) {}

  async invoke(
    id: Question["id"],
    question: string,
    audioPath: string,
    log: RouteLog,
  ): Promise<AssistanceResponse> {
    log.phase("transcribe");
    const content = await this.sttClient
      .transcribeAudio(audioPath)
      .catch((error) => {
        if (gatewayStatus(error) !== 400) throw error;
        throw new UnreadableAudioError("unreadable_audio", { cause: error });
      });
    log.phase("consult");
    return await this.clientAssistanceService.consultByText(
      id,
      question,
      content,
      log,
    );
  }
}

export const consultByAudio = new ConsultByAudio(
  sttClient,
  clientAssistanceService,
);
