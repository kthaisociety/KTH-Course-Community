# Product

Course Community helps KTH students pick courses using the reviews and experience of
the students before them. It is built and run by KTH AI Society, and it is open source.

This file says what the product is for and where its edges are, so a change can be
judged against it. The words it uses are defined in `CONTEXT.md`; how it looks is in
`docs/design_ref/`.

## Who it is for

- **A student choosing courses.** They know roughly what they want to study and need
  to know what a course is actually like before they commit a period to it.
- **A student who has taken courses.** They have the knowledge the first student
  needs, and a few minutes to share it.

Most people are both, a term apart.

## The problem

KTH's course pages say what a course covers and how it is examined on paper. They do
not say how heavy it was, how much anyone learned, how theoretical it felt, or
whether the people who took it are glad they did. That knowledge exists, in group
chats and corridors, and reaches a student only if they know the right person.

## What the product does

1. **Explore the catalogue.** Every KTH course, searchable by code, name or subject
   in one field, with filters. Several courses can be open at once, side by side
   with the results.
2. **Read what students said.** Each course shows what its reviewers reported, in
   aggregate: the share who are happy they took it, workload, learning, how the
   examination was actually split, and how theoretical or applied it was.
3. **Review a course.** A review answers those same questions and adds a write-up.
   One review per person per course.
4. **Keep track.** Save courses for later and group them into collections. Record
   the courses you have taken, by hand or by importing a Ladok transcript.
5. **Plan a programme.** Lay out a study plan period by period, starting from the
   programme's syllabus and the courses already taken.
6. **See the community.** The landing page draws everyone who has joined as a graph
   of nodes. A member can find their own and, as they contribute, personalise it.

## Principles

- **Several honest questions, not one score.** There is no star rating and no
  overall verdict. Workload and learning are separate axes, and "happy I took it" is
  a different question from either. A single number would hide exactly what a
  student needs to weigh.
- **"I don't remember" is an answer.** A reviewer who cannot recall the examination
  split says so, and nothing is stored in its place. A guess entered as data makes
  the aggregate worse.
- **Useful before you sign in.** A visitor can explore, read every review, write a
  review and read their own transcript. An account is asked for at the moment
  something has to be kept.
- **A vote is about the review.** Upvotes and downvotes say whether a review was
  worth reading. They never score the person who wrote it.
- **Contribution is recognised, not ranked.** Taking part unlocks ways to personalise
  your node. There are no points, no leaderboard and no streaks.
- **Your record is yours.** Saved courses, taken courses, grades and My Page are
  private. Imported grades are self-reported and are never shown to anyone else.
- **Open.** The code, the way courses are matched and the way numbers are
  aggregated can be read by anyone.

## What it is not

- **Not KTH's course catalogue.** Course facts are ingested from KTH's course pages
  and KTH remains the source of truth for them. The product links out rather than
  restating admission or registration.
- **Not a place to rate teachers.** A review is of a course.
- **Not a grade tracker.** Taken courses and grades exist to make reviewing and
  planning easier, not as a record of achievement.
- **Not a social network.** The community graph shows that people are here. It
  carries no messaging, following or feeds.
- **Not an official KTH service.** It is run by students, for students.

## How we know it is working

- A student can go from a course code to an informed opinion of that course without
  leaving the page.
- Courses students actually choose between have enough reviews to trust the
  aggregate.
- People who record a taken course go on to review it.
