# Home page and coaching page (`/`, `/fr`, `/coaching`, `/fr/coaching`)

The redesigned home page, taken from `t3/main-page-visual-review` and kept apart from the rest of the site.

- It has its own root layouts, `src/app/(home-en)` and `src/app/(home-fr)`, so its styles never reach other pages.
- Files here mirror `src/components`, `src/data` and `src/styles` on that branch, with `@/` written as `@/home/`.
- Different from that branch on purpose: copy names only timing-room features that are live here, the FIS guide
  links are left out (that page is not on `main`), and legal links and structured data come from `src/data`.
- When the rest of that branch goes live, take its files whole and delete this folder and the two `(home-*)` groups.

## Coaching page

- Built here, not on that branch: `components/coaching`, `data/coachingData.ts` and `styles/coaching.css`. It reuses
  the home header, footer and `course.css`. When the redesign branch goes live, keep these files over its `ShopView`.
- Coaching is not for sale yet. Each visitor can set one gate per course, and a course opens once it has all its gates.
  Goals are in `COURSE_GOALS`; counts come from `/api/hub/interest`, which stores totals only, so nobody can be
  contacted unless they write. To open a course, change its copy in `COACHING_COPY`.
