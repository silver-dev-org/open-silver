import type { ResumeContent, ResumeStyle } from "@/resume-checker/evals/types";
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

const FONTS: Record<ResumeStyle, { body: string; bold: string }> = {
  silver: { body: "Helvetica", bold: "Helvetica-Bold" },
  latex: { body: "Times-Roman", bold: "Times-Bold" },
  word: { body: "Courier", bold: "Courier-Bold" },
};

function stylesFor(style: ResumeStyle) {
  const font = FONTS[style];
  return StyleSheet.create({
    page: {
      fontFamily: font.body,
      fontSize: 10,
      padding: style === "word" ? 28 : 40,
      paddingBottom: 56,
      lineHeight: 1.35,
    },
    header: {
      alignItems: style === "word" ? "flex-start" : "center",
      marginBottom: 10,
    },
    name: {
      fontFamily: font.bold,
      fontSize: style === "word" ? 22 : 18,
      lineHeight: 1.2,
      marginBottom: 4,
    },
    contact: { fontSize: 9, marginTop: 2 },
    section: {
      fontFamily: font.bold,
      fontSize: 11,
      marginTop: 10,
      marginBottom: 4,
      paddingBottom: 2,
      borderBottomWidth: style === "word" ? 0 : 0.5,
      textTransform: style === "latex" ? "none" : "uppercase",
    },
    row: { flexDirection: "row", justifyContent: "space-between" },
    bold: { fontFamily: font.bold },
    bullet: { marginLeft: 10 },
    photo: {
      width: 70,
      height: 80,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 8,
    },
    bar: { height: 6, backgroundColor: "#555555", marginBottom: 4 },
    footer: {
      position: "absolute",
      bottom: 24,
      left: 40,
      right: 40,
      fontSize: 8,
      textAlign: "center",
    },
  });
}

export function ResumeDocument({ resume }: { resume: ResumeContent }) {
  const s = stylesFor(resume.style);
  const contact = [resume.email, resume.location, resume.birthDate]
    .filter(Boolean)
    .join("  |  ");

  return (
    <Document
      title={`${resume.name} - Resume`}
      author={resume.author}
      creator={resume.producer}
      producer={resume.producer}
    >
      <Page size="LETTER" style={s.page}>
        {resume.photo && (
          <View style={s.photo}>
            <Text>FOTO</Text>
          </View>
        )}
        <View style={s.header}>
          <Text style={s.name}>{resume.name}</Text>
          <Text>{resume.title}</Text>
          <Text style={s.contact}>{contact}</Text>
        </View>

        {resume.about && (
          <View>
            <Text style={s.section}>About</Text>
            <Text>{resume.about}</Text>
          </View>
        )}

        <Text style={s.section}>Experience</Text>
        {resume.experience.map((job) => (
          <View key={`${job.company}-${job.start}`} wrap={false}>
            <View style={s.row}>
              <Text style={s.bold}>
                {job.role}, {job.company}
              </Text>
              <Text>
                {job.start} - {job.end}
              </Text>
            </View>
            {job.bullets.map((bullet) => (
              <Text key={bullet} style={s.bullet}>
                • {bullet}
              </Text>
            ))}
          </View>
        ))}

        <Text style={s.section}>Education</Text>
        {resume.education.map((edu) => (
          <View key={edu.school} style={s.row}>
            <Text>
              <Text style={s.bold}>{edu.degree}</Text>, {edu.school}
            </Text>
            <Text>{edu.period}</Text>
          </View>
        ))}

        <Text style={s.section}>Skills</Text>
        {resume.skills.length > 0 && <Text>{resume.skills.join(", ")}</Text>}
        {resume.skillLevels?.map((skill) => (
          <View key={skill.name}>
            <Text>
              {skill.name} {skill.percent}%
            </Text>
            <View style={[s.bar, { width: `${skill.percent}%` }]} />
          </View>
        ))}

        {resume.footer && (
          <Text style={s.footer} fixed>
            {resume.footer}
          </Text>
        )}
      </Page>
      {resume.forceSecondPage && (
        <Page size="LETTER" style={s.page}>
          <Text style={s.section}>Referencias</Text>
          <Text>Referencias disponibles a pedido.</Text>
        </Page>
      )}
    </Document>
  );
}
