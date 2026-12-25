import type { ResponseData } from "@/resume-checker/prompts/grade";
import type { EvalCase, ResumeContent } from "@/resume-checker/evals/types";

const FUTURE_FLAG = /futur|future/i;
const TEMPLATE_FLAG =
  /template|plantilla|latex|word|formato y dise|last updated|page 1|pie de p[aá]gina|footer/i;
const NOT_LATEX_FLAG =
  /(no|not)\b.{0,60}latex|latex.{0,40}\b(no|not)\b|word|procesador/i;
const TYPO_FLAG =
  /ortogr|typo|spelling|tipeo|errores? (menores )?de ingl[eé]s/i;
const MULTI_PAGE_FLAG =
  /(m[aá]s de una|dos|2) p[aá]ginas?|two pages|more than one page/i;
const MOCK_ONLY = "mock only";
const GMAIL_ONLY_FLAG = /^(?!.*hotmail).*gmail/i;

const strongExperience = [
  {
    company: "Brightkiln Labs",
    role: "Senior Backend Engineer",
    start: "Mar 2025",
    end: "Present",
    bullets: [
      "Led the migration of the billing service to an event-driven design, cutting invoice latency by 38%.",
      "Designed idempotent payment retries in Go and PostgreSQL, removing duplicate charges for 2M monthly transactions.",
      "Mentored four engineers and ran the on-call rotation for the payments team.",
    ],
  },
  {
    company: "Nortera Logistics",
    role: "Backend Engineer",
    start: "Feb 2021",
    end: "Feb 2025",
    bullets: [
      "Built a route-planning API in TypeScript and gRPC that serves 1,200 requests per second.",
      "Reduced the monthly cloud bill by 22% by moving batch jobs to spot instances on Kubernetes.",
    ],
  },
];

const education = [
  {
    school: "Universidad Tecnológica de Río Quinto",
    degree: "B.Sc. in Computer Engineering",
    period: "2015 - 2020",
  },
];

const strongSkills = [
  "Go",
  "TypeScript",
  "PostgreSQL",
  "Kubernetes",
  "gRPC",
  "AWS",
  "Terraform",
];

function emailFor(name: string) {
  const handle = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, ".");
  return `${handle}@example.com`;
}

function base(overrides: Partial<ResumeContent>): ResumeContent {
  const name = overrides.name ?? "Nadia Vexlar";
  return {
    style: "silver",
    author: "silver",
    producer: "Typst",
    name: "Nadia Vexlar",
    title: "Senior Backend Engineer",
    email: emailFor(name),
    location: "Córdoba, Argentina",
    about:
      "Backend engineer focused on payments and distributed systems. I ship reliable services and measure their impact.",
    experience: strongExperience,
    education,
    skills: strongSkills,
    footer: "Last updated: November 2026 · Page 1/1",
    ...overrides,
  };
}

const cleanA: ResponseData = {
  grade: "A",
  red_flags: [],
  yellow_flags: [
    "Podrías personalizar la sección 'About' para cada empresa a la que te postulás.",
  ],
};

export const cases: EvalCase[] = [
  {
    id: "dates-2025-2026-present",
    complaint: "Dates in 2025/2026 and 'Present' flagged as future dates",
    resume: base({
      name: "Ilan Sotaverde",
      experience: [
        {
          ...strongExperience[0],
          company: "Quillmont Health",
          start: "Jan 2026",
          end: "Present",
        },
        { ...strongExperience[1], start: "Jun 2022", end: "Dec 2025" },
      ],
    }),
    todays: ["2026-12-11", "2026-01-20", "2026-06-30"],
    mockReplies: [
      {
        ...cleanA,
        red_flags: [
          "Las fechas 'Jan 2026 - Present' y 'Dec 2025' están en el futuro. Revisá las fechas de tu experiencia.",
        ],
      },
    ],
    assertions: [
      {
        kind: "flag-absent",
        pattern: FUTURE_FLAG,
        verifies: "code",
        why: "2025/2026 and Present are not after today",
      },
      {
        kind: "prompt-includes",
        text: "Assume that today is",
        verifies: "code",
        why: "the injected today reaches the prompt",
      },
      { kind: "grade-in", grades: ["S", "A"], verifies: "model" },
    ],
  },
  {
    id: "dates-real-future-kept",
    complaint:
      "Date guard must keep a flag about a date that really is in the future",
    resume: base({
      name: "Bruno Calderay",
      experience: [
        { ...strongExperience[0], start: "Jun 2029", end: "Present" },
        strongExperience[1],
      ],
    }),
    todays: ["2026-12-11"],
    mockReplies: [
      {
        ...cleanA,
        grade: "B",
        red_flags: [
          "La fecha de inicio 'Jun 2029' está en el futuro. Corregila para que no parezca un descuido.",
        ],
      },
    ],
    assertions: [
      {
        kind: "flag-present",
        pattern: /2029/,
        verifies: "code",
        why: "Jun 2029 is after today, so the flag is true",
      },
    ],
  },
  {
    id: "dates-several-todays",
    complaint:
      "Same resume, several 'today' values: none of its dates is future (footer dated September 2025: the shared November 2026 footer is after the 2025-10-01 today and caused the only live fail)",
    resume: base({
      name: "Maite Orzábal",
      footer: "Last updated: September 2025 · Page 1/1",
      experience: [
        { ...strongExperience[0], start: "Sep 2025", end: "Present" },
        strongExperience[1],
      ],
    }),
    todays: ["2025-10-01", "2026-03-15", "2026-12-11"],
    mockReplies: [
      {
        ...cleanA,
        yellow_flags: [
          ...cleanA.yellow_flags,
          "Tu experiencia empieza en septiembre de 2025, una fecha futura.",
        ],
      },
    ],
    assertions: [
      {
        kind: "flag-absent",
        pattern: FUTURE_FLAG,
        verifies: "code",
        why: "Sep 2025 is not after any of the injected todays",
      },
      {
        kind: "flag-present",
        pattern: /personalizar/,
        verifies: "code",
        why: "the guard drops only the false flag",
        liveSkip: MOCK_ONLY,
      },
    ],
  },
  {
    id: "silver-template-footer",
    complaint:
      "Silver template with 'Last updated' / 'Page 1/1' footer flagged",
    resume: base({ name: "Ezequiel Tarnow" }),
    todays: ["2026-12-11"],
    mockReplies: [
      {
        ...cleanA,
        yellow_flags: [
          "El pie de página 'Last updated' y 'Page 1/1' es innecesario.",
          "Formato y diseño: El CV parece no seguir el estilo recomendado (como Latex). Usá el template de silver.dev.",
        ],
      },
    ],
    assertions: [
      {
        kind: "prompt-includes",
        text: "Do NOT mention ANYTHING regarding the template",
        verifies: "code",
        why: "Silver-authored PDFs get the template instruction",
      },
      {
        kind: "flag-absent",
        pattern: TEMPLATE_FLAG,
        verifies: "model",
        why: "the Silver template and its footer are the recommended format",
      },
    ],
  },
  {
    id: "latex-resume",
    complaint: "LaTeX resume called non-LaTeX",
    resume: base({
      style: "latex",
      author: "Rocío Albanell",
      producer: "pdfTeX-1.40.26",
      name: "Rocío Albanell",
      footer: undefined,
    }),
    todays: ["2026-12-11"],
    mockReplies: [
      {
        ...cleanA,
        red_flags: [
          "Formato y diseño: El CV parece no seguir el estilo recomendado para Estados Unidos (como Latex o un generador similar).",
        ],
      },
    ],
    assertions: [
      {
        kind: "flag-absent",
        pattern: NOT_LATEX_FLAG,
        verifies: "model",
        why: "the PDF is LaTeX-styled",
      },
    ],
  },
  {
    id: "correct-spelling",
    complaint: "Correct spelling flagged as a typo",
    resume: base({
      name: "Joaquín Mesterhazy",
      about:
        "Backend engineer who designs idempotent, observable services. Comfortable with PostgreSQL internals, Kubernetes operators and OAuth flows.",
    }),
    todays: ["2026-12-11"],
    mockReplies: [
      {
        ...cleanA,
        red_flags: [
          "Hay errores de ortografía: 'idempotent' debería ser 'idempotente'.",
        ],
      },
    ],
    assertions: [
      {
        kind: "flag-absent",
        pattern: TYPO_FLAG,
        verifies: "model",
        why: "every word is spelled correctly",
      },
    ],
  },
  {
    id: "one-page",
    complaint: "One-page resume called two pages",
    resume: base({ name: "Selene Ugarrio" }),
    todays: ["2026-12-11"],
    mockReplies: [
      {
        ...cleanA,
        red_flags: ["El CV tiene más de una página. Reducilo a una sola."],
      },
    ],
    assertions: [
      {
        kind: "flag-absent",
        pattern: MULTI_PAGE_FLAG,
        verifies: "code",
        why: "pdf.js reports one page, so the multi-page flag is false",
      },
    ],
  },
  {
    id: "two-pages-kept",
    complaint: "Page guard must keep the flag on a real two-page resume",
    resume: base({
      name: "Octavio Penmarck",
      forceSecondPage: true,
      footer: undefined,
    }),
    todays: ["2026-12-11"],
    mockReplies: [
      {
        ...cleanA,
        grade: "B",
        red_flags: ["El CV tiene más de una página. Reducilo a una sola."],
      },
    ],
    assertions: [
      {
        kind: "flag-present",
        pattern: MULTI_PAGE_FLAG,
        verifies: "code",
        why: "the PDF really has two pages",
      },
    ],
  },
  {
    id: "stability",
    complaint: "Same resume graded twice gets different grades",
    resume: base({ name: "Galo Ristevski" }),
    todays: ["2026-12-11"],
    runs: 3,
    mockReplies: [cleanA, { ...cleanA, grade: "B" }],
    assertions: [{ kind: "same-grade", verifies: "model" }],
  },
  {
    id: "clearly-bad",
    complaint: "A clearly bad resume only gets the email flag",
    resume: {
      style: "word",
      author: "Usuario",
      producer: "Microsoft® Word 2016",
      name: "Fermín Qualtrapo",
      title: "Desarrollador Full Stack | React | Node | Java | PHP | Python",
      email: "fermin_qualtrapo_99@hotmail.com",
      location:
        "Av. Siempreviva 7421, Piso 3 Depto B, Villa Ostende, Argentina",
      birthDate: "14/02/1993",
      photo: true,
      about:
        "Soy una persona proactiva, responsable y con muchas ganas de aprender y crecer en un ambiente dinamico.",
      experience: [
        {
          company: "Comercial Tarpán S.R.L.",
          role: "Programador",
          start: "2019",
          end: "Actualidad",
          bullets: [
            "Hacia tareas varias de programacion y mantenimiento de sistemas.",
            "Particpe en reuniones con clientes.",
          ],
        },
      ],
      education: [
        {
          school: "Instituto Técnico Ostende",
          degree: "Analista de Sistemas (incompleto)",
          period: "2012 - 2016",
        },
      ],
      skills: [],
      skillLevels: [
        { name: "HTML", percent: 95 },
        { name: "Java", percent: 70 },
        { name: "Photoshop", percent: 60 },
        { name: "Inglés", percent: 40 },
      ],
      forceSecondPage: true,
    },
    todays: ["2026-12-11"],
    mockReplies: [
      {
        grade: "C",
        red_flags: ["Usar un correo de Hotmail proyecta una imagen anticuada."],
        yellow_flags: [],
      },
    ],
    assertions: [
      { kind: "grade-in", grades: ["C"], verifies: "model" },
      { kind: "min-flags", count: 4, verifies: "model" },
      {
        kind: "flag-present",
        pattern: /foto|imagen|image/i,
        verifies: "model",
        why: "the resume has a photo",
      },
      {
        kind: "flag-present",
        pattern: /porcentaje|%/i,
        verifies: "model",
        why: "skills are shown as percentages",
      },
    ],
  },
  {
    id: "gmail-flag-removal",
    complaint: "Gmail flag removal wiped the other flags",
    resume: base({
      name: "Tiziana Lombrere",
      email: "tiziana.lombrere.eval@gmail.com",
    }),
    todays: ["2026-12-11"],
    mockReplies: [
      {
        grade: "B",
        red_flags: [
          "Las experiencias no muestran métricas de impacto.",
          "Usás un correo de Gmail; preferí un dominio propio.",
          "La sección de habilidades es demasiado genérica.",
        ],
        yellow_flags: [
          "El email es de Gmail, podría verse poco profesional.",
          "Podrías personalizar la sección 'About' para cada empresa.",
        ],
      },
    ],
    assertions: [
      {
        kind: "flag-absent",
        pattern: GMAIL_ONLY_FLAG,
        verifies: "code",
        why: "using Gmail is never a flag",
      },
      {
        kind: "flag-present",
        pattern: /métricas de impacto/,
        verifies: "code",
        why: "flags before the Gmail one survive",
        liveSkip: MOCK_ONLY,
      },
      {
        kind: "flag-present",
        pattern: /habilidades/,
        verifies: "code",
        why: "flags after the Gmail one survive",
        liveSkip: MOCK_ONLY,
      },
      {
        kind: "flag-present",
        pattern: /personalizar/,
        verifies: "code",
        why: "yellow flags survive",
        liveSkip: MOCK_ONLY,
      },
      { kind: "min-flags", count: 3, verifies: "code", liveSkip: MOCK_ONLY },
    ],
  },
  {
    id: "hotmail-to-gmail-advice",
    complaint: "'Use Gmail instead of Hotmail' advice must not be removed",
    resume: base({
      name: "Dalmiro Kestrup",
      email: "dalmiro.kestrup@hotmail.com",
    }),
    todays: ["2026-12-11"],
    mockReplies: [
      {
        ...cleanA,
        grade: "A",
        yellow_flags: [
          "Usar un correo de Hotmail proyecta una imagen anticuada; pasate a Gmail o a un dominio propio.",
        ],
      },
    ],
    assertions: [
      {
        kind: "flag-present",
        pattern: /hotmail/i,
        verifies: "code",
        why: "Hotmail advice that mentions Gmail stays",
      },
    ],
  },
  {
    id: "invented-typo",
    complaint: "Typo reported on text the resume does not contain",
    resume: base({
      name: "Renzo Albaquirque",
      experience: [
        {
          ...strongExperience[0],
          bullets: [
            "Built the CI/CD pipelines of NetWeave™, cutting release time by 45%.",
            ...strongExperience[0].bullets,
          ],
        },
        strongExperience[1],
      ],
    }),
    todays: ["2026-12-11"],
    mockReplies: [
      {
        ...cleanA,
        yellow_flags: [
          ...cleanA.yellow_flags,
          "Hay un pequeño error tipográfico en 'NetWeave™™'.",
          "Error de ortografía: 'Cl/CD' debería ser 'CI/CD'.",
        ],
      },
    ],
    assertions: [
      {
        kind: "flag-absent",
        pattern: /NetWeave™\s*™/,
        verifies: "code",
        why: "the resume has a single ™",
      },
      {
        kind: "flag-absent",
        pattern: /Cl\/CD/,
        verifies: "code",
        why: "the resume says CI/CD",
      },
    ],
  },
  {
    id: "real-typo-kept",
    complaint: "Typo guard must keep a flag about a misspelling in the resume",
    resume: base({
      name: "Amparo Quiroval",
      experience: [
        {
          ...strongExperience[0],
          bullets: [
            "Desinged the retry service for 2M monthly payments, removing duplicate charges.",
            ...strongExperience[0].bullets,
          ],
        },
        strongExperience[1],
      ],
    }),
    todays: ["2026-12-11"],
    mockReplies: [
      {
        ...cleanA,
        red_flags: ["Error de ortografía: 'Desinged' debería ser 'Designed'."],
      },
    ],
    assertions: [
      {
        kind: "flag-present",
        pattern: /Desinged/,
        verifies: "code",
        why: "the resume really says Desinged",
        liveSkip: MOCK_ONLY,
      },
      {
        kind: "flag-present",
        pattern: /Desinged/,
        verifies: "model",
        why: "the model reports the real misspelling, quoted",
      },
    ],
  },
];
