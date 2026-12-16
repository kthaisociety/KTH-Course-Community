# KTH Course Community

A course catalogue and review site for KTH students: courses are ingested from
KTH's course pages (KOPPS until it closed, ADR 0012), explored, and reviewed.
This file records the words this project uses, so that the code, the tickets and
the conversations all mean the same thing by them.

**How to read it.** The words here govern identifiers — tables, columns, types,
functions, routes. Reader-facing copy follows the design instead, so a term on an
`_Avoid_` line is banned in code and may still be right in a sentence shown to a
student. A `_Today_` line records what the code actually does where the schema
does not carry the word yet; it names what closes it, and it is deleted by the
migration that does. See ADR 0003.

## Language

### People

**App user**:
A person signed in to the app. Their id is issued by Better Auth and is the only
user id in the system — the primary key of `users` and the target of every user
foreign key.
_Avoid_: auth user, account, member, profile

**Visitor**:
A person using the app without a session. Visitors may explore courses and read
reviews; saving, taking and reviewing need an account.
_Avoid_: guest, anonymous user, unauthenticated user

### The catalogue

**Course**:
A KTH course as ingested from KTH's course pages, keyed by its course code. The catalogue
entry, not any particular time it ran.
_Avoid_: class, subject, module

**Course round**:
One scheduled run of a course. A course has many rounds; a round belongs to
exactly one course.
_Avoid_: instance, occasion, session, offering

**Course examination**:
One assessed component of a course, as the newest course syllabus lists it. Its code is unique
within its course, never globally.
_Avoid_: exam type, assessment method, moment

**Course prerequisite**:
A directed edge from a course to one it requires, extracted from the source
prose. It cannot express AND/OR logic, so it never replaces **Eligibility** —
extraction narrows, it does not decide.
_Today_: no table. Closed by `course_prerequisites`.
_Avoid_: requirement, dependency, eligibility

**Eligibility**:
The full source prose stating who may take a course, kept verbatim in
`courses.eligibility`. Authoritative where a prerequisite edge is only a hint.
_Avoid_: prerequisites, requirements text

**School**:
The KTH school that owns a course, as KTH's course page reports it
(`course_department`, e.g. "SCI/Matematik"), mapped to `department.name` on the
course detail and ingested into `courses.department`. It is the reader's word
for it: Explore's filter is `aria-label="School"` and offers "All schools".

This is the one entry that runs the other way round, and deliberately. The
identifier stays `department` — the column, the `department ILIKE` the search
filter runs, and the field on the wire — because that was KOPPS's own name for
it, is still KTH's (`course_department`), and renaming it would buy a word no reader ever sees. So School in copy,
`department` in code, and this is a settled mapping rather than a _Today_: no
migration closes it.
_Avoid_: faculty, institution, division — in either.

### A user's courses

Saving, taking and reviewing are three independent relationships. None implies
another: a course may be taken without ever being saved, and reviewed without
being either.

**Saved course**:
A course an app user has kept for later. Saved state is the existence of a row,
never a flag; unsaving removes it and must leave taken history and reviews
untouched.
_Avoid_: favorite, bookmark, starred, liked, wishlist

**Taken course**:
A course an app user has actually attended.
_Avoid_: completed course, course history, my courses, enrolled course

**Transcript import**:
Reading a Ladok transcript and turning its rows into taken courses after the
user confirms them. Imported grades and credits remain self-reported.
_Avoid_: transcript sync, Ladok scrape, upload (that is the file step, not this)

**Collection**:
A named, ordered group of one app user's saved courses. A course may only join a
collection its owner has also saved. A collection is a **view over** saved
courses, never a place they move to: joining one does not remove a course from
Saved, and a course may belong to several at once. Saved lists every saved
course, and the collection chips narrow that list rather than relocating out of
it.
_Avoid_: comparison, list, folder, group, playlist

### Study plans

**Programme**:
A KTH degree programme (utbildningsprogram), keyed by its programme code, e.g.
`CINTE`. Its **programme syllabus** (utbildningsplan) is published per
**intake**, the term a cohort starts (`20242` = HT 2024), and lists each study
year's courses as mandatory, conditionally elective, recommended or elective.
_Today_: not a table — `bun run ingest:programmes` writes the syllabi to
`server/programme/data/` from kth.se (ADR 0011).
_Avoid_: degree, education, course plan

**Open entrance**:
A civilingenjör programme whose syllabus covers year 1 only, like Öppen ingång
(`COPEN`). During that year the student applies for the civilingenjör programme
of the four years after it, the **continuation**, whose syllabus fills years 2–5
of their study plan and whose master's mapping and gate rules apply.
_Avoid_: open entry, base year (that is Tekniskt basår)

**Study plan**:
One person's intended path through a programme: which course goes in which
period of which academic year. Lives in the browser (ADR 0011).
_Avoid_: course plan, schedule, roadmap

**Placement**:
A course put in a period of a study plan. Mandatory courses are placed from the
syllabus; a taken course the syllabus doesn't place waits for the student to
place it, because a transcript has no period.
_Avoid_: slot (that is the period itself), entry

**Left out**:
A course a study plan does not count toward its credits. It still counts as a
prerequisite met, and it stays a taken course.
_Avoid_: removed, excluded, hidden

**Master's eligibility**:
Whether a study plan meets a master's programme's särskild behörighet. For a
civilingenjör student with a guaranteed place, KTH lists exact course codes per
programme; otherwise it is the master's own prose, matched as an estimate.
_Avoid_: admission, qualification

### Reviews

**Review**:
One app user's published assessment of one course. At most one per user per
course.
_Avoid_: rating, comment, post, feedback (see **Feedback form**)

**Upvote** / **Downvote**:
An app user's judgement that a review was or was not worth reading. A vote is
about the review, never about the reviewer.
_Avoid_: like, dislike, helpful, helpful score, karma, points, reaction

**Happy took**:
Whether the reviewer is glad they took the course. A different question from
whether they would advise a stranger to take it, and it belongs to the review.
_Avoid_: would recommend, satisfaction, overall rating

**Workload score** / **Learning score**:
Two separate axes on a review: how much work the course was, and how much the
reviewer got out of it. Neither is an overall verdict.
_Avoid_: difficulty, quality, star rating, overall score

**Examination distribution**:
A reviewer's recollection of how assessment was split across a course. "I don't
remember" is an answer and stores null, never zeroes. Distinct from **Course
examination**, which is source data rather than memory.
_Avoid_: exam breakdown, assessment mix, examination methods

**Approach theory percent**:
How theoretical rather than applied the reviewer found the course, on the same
"I don't remember" rule.
_Avoid_: theory rating, theoretical vs applied

**Review draft**:
A review while it is still being written or rewritten, in the shape the
controls need rather than the shape the wire takes. It is not a stored thing:
an unpublished one lives in the browser, and one opened from a published
**Review** lives only as long as the form is on screen. The **Review editor**
is the only form that edits it, and it is the same form whether it is being
written for the first time or rewritten — a draft opened from a review is that
review's answers, and saving replaces the row.
_Avoid_: unsaved review, pending review, review form state, edit mode

**Review editor**:
The three cards a review is written in — how it was examined and how
theoretical it was, the two 1–10 scores, and the verdict with the write-up.
Two surfaces host it: the workspace pane, for a course being read, and My
Page's review detail, for one of the reader's own reviews. Both draw the same
component; neither is a dialog.
_Avoid_: review form, review modal, review dialog (there is no longer one)

**Fast-track reviewer**:
The screen on Taken courses that deals one card per unreviewed taken course, in
a **round**. It is a second way of asking for a **Review**, never a second kind
of one: a card writes through the same hook and the same validator as every
other form. A round lives in the tab and nowhere else — skipping a card writes
nothing at all, so the course is still an unreviewed taken course afterwards for
the same reason it was before.
_Avoid_: review wizard, review queue (that is the round's order, not the screen),
bulk review, quick rating

### The community graph

**Community graph**:
One persistent global graph of app users in a shared world coordinate space. It
is not rebuilt per visit and not rebuilt per reader: a returning user keeps
their place, and the people around them are the same people on anybody else's
screen.
_Avoid_: network, social graph, map, constellation

**Node**:
One app user's presence in the community graph. Every node is a user; there are
no non-user nodes.
_Avoid_: point, vertex, avatar, dot (except in **Find your dot**)

**World position**:
A node's persistent place in the graph. World units are not browser pixels — the
frontend projects them, and responsive adjustments never write back.
_Avoid_: screen position, canvas coordinates, pixel position

**Anchor**:
An established node that a joining node attaches to. A new node takes roughly
three to five, and adding it must not move anyone already placed.
_Avoid_: parent, host, neighbour

**Backbone edge**:
The stored attachment between a node and its anchor. Its direction records
placement history — newer to older — and the UI may draw it undirected. It is
not a friendship and carries no social meaning. The landing hero nonetheless
draws **signals** travelling along it, which ADR 0006 settles as a deliberate
dramatisation and not a claim about the data.
_Avoid_: friendship, connection, follow, link, relationship

**Graph window**:
The bounded slice of the **community graph** a surface draws: a limited set of
nodes and the **backbone edges** that run between them. It is centred on the
community origin for everybody — a member's window is a visitor's window with
one node flagged as theirs. Nobody is drawn at the middle of their own
community: if every reader were the centre, two members comparing screens would
both be it. It is derived per read and never stored, and an edge with one end
outside it is not part of it.
_Avoid_: viewport, subgraph, cluster, neighbourhood (a window is not centred on
anybody, so it is nobody's neighbourhood). Not **camera** either: the window is
which nodes a surface draws, the camera is where it puts them.

**Camera**:
Where a **graph window** lands on the canvas, and how big it is drawn. Behind
the hero copy it is chosen from the frame and the copy alone, at one fixed
scale; in the **community view** it is centred and scaled to fit how far the
community reaches. Either way it never reads who is looking, so a member and a
visitor get the same picture. It is then nudged by the fewest pixels that bring
the reader's own node onto the canvas — and by no more, because panning further
starts composing a personal view of a shared graph. A pan translates every node
equally, so it changes which part of the graph is on screen and never what the
graph looks like. Nodes it leaves off the edge are still in the community; they
are simply not in this viewport.
_Avoid_: centre (that is the window's, in world units), focus

**Community view**:
The landing hero with its copy stepped aside, showing the whole **graph window**
centred and scaled to fit. Behind the headline the graph only has the canvas the
copy leaves over; here it has the hero to itself. Anybody can open it, and
**Find your dot** opens it for a member who has a node, with that node labelled.
It changes the **camera** and nothing else: the same nodes, the same
arrangement. Nothing about it is stored.
_Avoid_: graph page, explore mode, fullscreen, stage (that is the code's name
for the camera state, not a word for readers)

**Node profile**:
A node's appearance, stored separately from graph topology.
_Avoid_: avatar, skin, theme

**Signal**:
A trail of light travelling along a **backbone edge**, from one node to the node
at its other end. A visual state and never a stored event: nothing about a
signal is written anywhere and none of it outlives the frame. A **one-shot
reveal** — the ring **Find your dot** draws once on the viewer's own node — is a
different thing, and *pulse* is its name. The two are not interchangeable.
_Avoid_: ping, animation, activity, message

**Signal style**:
The shape of the wake a node's signals leave behind them. A **node profile**
axis, the third and last one a **personalization tier** unlocks. The node owns
the style; the edge carries the signal.
_Avoid_: signal type, trail, effect

**Burst**:
The fan of signals a node sends at once, along every **backbone edge** it has
within the drawn **graph window**, because somebody clicked it — or, once, from
the reader's own node as the **community view** opens. A node near the
window's rim is attached to nodes outside it; those edges are not part of the
window and the burst does not reach them. Every node bursts; the tier decides
only what its signals look like, never whether they go.
_Avoid_: explosion, broadcast, emit, ripple

**Highlight**:
What the hero draws while a pointer rests on a node, or after a tap on one: that
node at full strength, its own **backbone edges** in its colour, the nodes at
their other ends lit, and the rest of the graph stepped back. Transient, the
same for every reader, and nothing more than the lines already say (ADR 0013).
It is not a **burst**, which sends signals, and it never marks a friendship.
_Avoid_: focus, selection, connections, network (of a person)

**Personalization tier**:
How far an app user has unlocked node personalisation, held as the highest value
ever reached. An effective tier may decay with inactivity, but that is derived at
read time and never overwrites what was earned.
_Avoid_: level, rank, XP, points, streak

**Find your dot**:
The landing flow in which a member locates their own node. "Dot" is UI copy for
this flow alone; the thing it finds is a **Node**.
_Avoid_: find me, locate node, my star

### Surfaces

**Explore**:
The workspace where a user searches and browses the catalogue and opens course
details. Explore is where the user is; search is what they do there. The route is
`/search` and stays that way.
_Avoid_: browse, catalogue page, discovery

**Feedback form**:
The unauthenticated contact form. Independent of authentication and unrelated to
**Review**.
_Avoid_: request form, contact us form, support ticket
