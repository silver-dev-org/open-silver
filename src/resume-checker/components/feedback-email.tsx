import { FormState } from "@/resume-checker/types";

export function FeedbackEmail({
  yellow_flags,
  red_flags,
  grade,
  description,
  note,
}: FormState & { description: string; note?: string }) {
  return (
    <div>
      {note && <p>{note}</p>}
      <p>Description:</p>
      <p>{description}</p>
      <p>Score: {grade}</p>
      <p>Yellow flags:</p>
      <ul>
        {yellow_flags.map((flag) => (
          <li key={flag}>{flag}</li>
        ))}
      </ul>
      <p>Red flags:</p>
      <ul>
        {red_flags.map((flag) => (
          <li key={flag}>{flag}</li>
        ))}
      </ul>
    </div>
  );
}
