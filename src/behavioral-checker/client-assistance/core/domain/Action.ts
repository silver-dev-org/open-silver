import { RESULTS } from "@/behavioral-checker/constants";
import { Question } from "@/behavioral-checker/data/questions";

export type Result = (typeof RESULTS)[number];

export type AssistanceResponse = {
  redFlags: string[];
  greenFlags: string[];
  result: Result;
  questionId: Question["id"];
  question: string;
  response: string;
};
