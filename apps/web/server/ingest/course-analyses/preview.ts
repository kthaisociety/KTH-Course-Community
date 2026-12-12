/**
 * A static HTML page of one course's roll-up, for checking the ingest locally.
 * Not part of the app: it is written next to the JSONL output and opened in a
 * browser. Swedish copy, since that is who reads it.
 */
import type { ConsensusTheme, CoursePeriod, CourseRollup } from "./rollup";

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] as string,
  );

/** "20231" -> "VT 2023", "20232" -> "HT 2023". */
export function termLabel(term: string): string {
  const year = term.slice(0, 4);
  return term.endsWith("1") ? `VT ${year}` : `HT ${year}`;
}

const BOUNDARY: Record<string, string> = {
  first: "Första publicerade analys",
  examiner: "Ny examinator",
  syllabus: "Ny kursplan",
};

const VIEW: Record<string, string> = {
  positive: "Positivt",
  negative: "Negativt",
  mixed: "Blandat",
};

function theme(t: ConsensusTheme, withFeedback: number): string {
  return `<li class="theme ${t.view}">
    <span class="pill ${t.view}">${VIEW[t.view]}</span>
    <strong>${esc(t.topic.replace("_", " "))}</strong>
    <span class="muted">${t.rounds} av ${withFeedback} omgångar${
      t.roundsHeardInMeetings
        ? `, bekräftat i studentmöten ${t.roundsHeardInMeetings} ggr`
        : ""
    }</span>
    <div class="statements">${t.statements.map(esc).join(" · ")}</div>
  </li>`;
}

function period(p: CoursePeriod, i: number, isCurrent: boolean): string {
  const pr = p.passRatePercent;
  const pdfRounds = p.rounds.filter((r) => r.source === "pdf").length;
  const stats = [
    `<div><b>${p.rounds.length}</b><span>kursomgångar</span></div>`,
    `<div><b>${p.registeredStudents}</b><span>registrerade</span></div>`,
    `<div><b>${pr ? `${pr.median}%` : "–"}</b><span>examinationsgrad (median${pr ? `, ${pr.min}-${pr.max}` : ""})</span></div>`,
    `<div><b>${p.workloadHoursPerWeek ? `${p.workloadHoursPerWeek.median} h` : "–"}</b><span>arbetstid/vecka (median)</span></div>`,
    `<div><b>${p.roundsWithFeedback}/${pdfRounds}</b><span>PDF-analyser lästa av LLM</span></div>`,
  ].join("");

  const consensus =
    p.roundsWithFeedback === 0
      ? `<p class="empty">${
          pdfRounds === 0
            ? "Inga publika kursanalyser i denna period: från VT25 period 3 ligger de i Canvas."
            : `Studentkonsensus saknas: ${pdfRounds} PDF-analyser är skrapade men inte lästa av LLM:en än (kör <code>--stage extract</code> med AI_GATEWAY_API_KEY).`
        }</p>`
      : `<p class="muted">Underlag: ${p.surveyRespondents} enkätsvar av ${p.surveyInvited || "?"} tillfrågade, över ${p.roundsWithFeedback} omgångar.</p>
         <ul class="themes">${p.themes.map((t) => theme(t, p.roundsWithFeedback)).join("")}</ul>`;

  const rows = p.rounds
    .map((r) => {
      const fb = r.feedback;
      return `<tr>
        <td class="nowrap">${termLabel(r.semester)}</td>
        <td>${esc(r.programmeCodes.join(", ") || "–")}${
          r.responsibleChanged
            ? ' <span class="pill flag" title="Kursansvarig har bytts sedan förra omgången för samma program">ny kursansvarig</span>'
            : ""
        }</td>
        <td class="num">${r.registeredStudents ?? "–"}</td>
        <td class="num">${r.passRatePercent != null ? `${r.passRatePercent}%` : "–"}</td>
        <td>${r.changesText ? esc(r.changesText) : '<span class="muted">–</span>'}${
          fb?.studentConsensus.headline
            ? `<div class="headline">“${esc(fb.studentConsensus.headline)}”</div>`
            : ""
        }</td>
        <td>${r.pdfUrl ? `<a href="${esc(r.pdfUrl)}" target="_blank" rel="noopener">PDF</a>` : '<span class="muted">Canvas</span>'}</td>
      </tr>`;
    })
    .join("");

  const planned =
    p.plannedChanges.length > 0
      ? `<h4>Planerade ändringar enligt analyserna</h4><ul>${p.plannedChanges
          .map((c) => `<li>${termLabel(c.semester)}: ${esc(c.text)}</li>`)
          .join("")}</ul>`
      : "";

  return `<section class="period${isCurrent ? " current" : ""}">
    <header>
      <div>
        <div class="eyebrow">Period ${i + 1}${isCurrent ? " · nuvarande" : ""}</div>
        <h2>${termLabel(p.from)} – ${termLabel(p.to)}</h2>
      </div>
      <div class="boundary">${p.startsBecause.map((b) => `<span class="pill">${BOUNDARY[b]}</span>`).join(" ")}${
        p.syllabusStartTerm
          ? ` <span class="muted">kursplan från ${termLabel(p.syllabusStartTerm)}</span>`
          : ""
      }</div>
    </header>
    <div class="stats">${stats}</div>
    <h3>Vad studenterna är eniga om</h3>
    ${consensus}
    ${planned}
    <details${isCurrent ? " open" : ""}>
      <summary>Kursomgångar och ändringar år för år (${p.rounds.length})</summary>
      <table>
        <thead><tr><th>Termin</th><th>Program</th><th class="num">Reg.</th><th class="num">Godkända</th><th title="Före VT25 oftast vad som ändrats inför omgången, därefter oftast vad som bör ändras till nästa">Lärarens text om ändringar</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </details>
  </section>`;
}

export function renderCoursePreview(rollup: CourseRollup): string {
  const title = `${rollup.courseCode} ${rollup.courseTitle ?? ""}`.trim();
  const periods = [...rollup.periods]
    .map((p, i) => period(p, i, i === rollup.periods.length - 1))
    .reverse()
    .join("");
  return `<!doctype html>
<html lang="sv"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} – kursanalyser</title>
<style>
:root{--bg:#f7f7f5;--card:#fff;--fg:#1d1d1b;--muted:#6b6b66;--line:#e4e3de;--accent:#1954a6;--pos:#1f7a4d;--neg:#b3261e;--mix:#8a6d00}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--card:#1e1e1c;--fg:#ecebe6;--muted:#9c9b95;--line:#33322f;--accent:#7fb0ff;--pos:#6fd39f;--neg:#ff8a80;--mix:#e6c35c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,sans-serif}
main{max-width:1000px;margin:0 auto;padding:32px 16px 64px}
h1{font-size:28px;margin:0 0 4px}h2{font-size:20px;margin:2px 0}h3{font-size:15px;margin:20px 0 8px}h4{font-size:14px;margin:16px 0 6px}
.muted{color:var(--muted)}.lede{color:var(--muted);margin:0 0 24px}
.period{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin:0 0 16px}
.period.current{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
.period header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
.eyebrow{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-top:16px}
.stats div{border:1px solid var(--line);border-radius:8px;padding:10px 12px}.stats b{display:block;font-size:20px}.stats span{font-size:12px;color:var(--muted)}
.pill{display:inline-block;font-size:12px;padding:1px 8px;border-radius:999px;border:1px solid var(--line);white-space:nowrap}
.pill.positive{color:var(--pos);border-color:var(--pos)}.pill.negative{color:var(--neg);border-color:var(--neg)}.pill.mixed{color:var(--mix);border-color:var(--mix)}
.pill.flag{color:var(--mix);border-color:var(--mix)}
.themes{list-style:none;padding:0;margin:0}.theme{padding:8px 0;border-top:1px solid var(--line)}.theme strong{margin:0 6px;text-transform:capitalize}
.statements{font-size:13px;color:var(--muted);margin-top:2px}
.empty{background:var(--bg);border:1px dashed var(--line);border-radius:8px;padding:12px;margin:0}
details{margin-top:16px}summary{cursor:pointer;color:var(--accent)}
.tablewrap{overflow-x:auto}table{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}
th,td{text-align:left;vertical-align:top;padding:6px 8px;border-top:1px solid var(--line)}th{color:var(--muted);font-weight:500}
.num{text-align:right}.nowrap{white-space:nowrap}.headline{font-style:italic;margin-top:4px}
a{color:var(--accent)}code{font-size:12px}
@media (max-width:640px){table{display:block;overflow-x:auto}}
</style></head>
<body><main>
<h1>${esc(title)}</h1>
<p class="lede">${rollup.rounds} publicerade kursanalyser från kth.se/kursutveckling, uppdelade i perioder vid byte av examinator eller kursplan. Nyast först. Lärarnamn visas inte.</p>
${periods}
</main></body></html>`;
}
