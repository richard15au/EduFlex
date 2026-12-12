# EduFlex administration portal

## Functionality inventory

The baseline is the working tree served at `/admin` before this refinement. Next.js mounts a single React dashboard inside the existing role guard. Its sections share state and use the URL hash for navigation. The root layout imports Tailwind and the shared stylesheet. The theme control updates the existing document class and saved preference.

| Surface | Existing information and interactions |
| --- | --- |
| Navigation | Dashboard, User Management, Course Management, Enrollment, Reports & Analytics and System Settings, in that order. Desktop collapse and expand, mobile drawer with dismiss backdrop, logout, hash restore and browser history. |
| Header and global search | Search by title, subtitle or category. Suggestions with counts, empty results, clear, Search, Enter, Escape, outside dismissal and navigation to the matching section. Theme, Calendar, Announcements, unread Messages and administrator identity. The profile opens Settings. |
| Dashboard | Date and trimester, four linked statistics, four quick actions, individual and bulk approvals, rejections, recent registrations, course capacities and links to their management pages. |
| User Management and Pending Approvals | Interactive totals, role and status filters, user search and result count. Directory with identity, role, email, status, last activity and row actions. Add, view and edit profiles, profile photos, activate, deactivate, delete and confirm. Review pending requests individually or approve all. Preserve form validation, feedback and empty states. |
| Course Management | Search and filter by semester, faculty, status and instructor, clear filters, page results and inspect the eight columns. Create, view, edit and confirm deletion, including faculty, instructor, capacity, status, semester, description and validation. |
| Enrollment | Four keyboard-operable statistics reset filters, select active enrollment, cycle courses and select the current trimester. Search student name, ID or course, combine course, trimester and status filters and paginate. The eight columns are Student, Student ID, Course, Course Code, Trimester, Enrollment Date, Status and Actions. View each record. Status determines whether Drop, Re-enroll, Approve or Reject appears. Enroll Student selects the student, course and trimester, checks eligibility and confirms enrollment. |
| Reports & Analytics | Semester selection, totals, enrollment trends, performance by course, capacity and activity breakdowns. Export the report or open generation, choose report type, semester and format, cancel or generate with existing progress and download behaviour. |
| Announcements | Search, audience and status filters, view details, create, edit, choose audience, course and publication status, validate, save and confirm deletion. Keep server-backed updates and feedback. |
| Messages | Search and select conversations, read the thread, track unread counts, mark unread, use the existing attachment feedback, compose and send. Preserve message alignment, timestamps, scrolling and the empty selection. |
| Academic Calendar | Previous and next month, Today, select a day, view date details, event chips, upcoming events and legend. Open the add form from either entry point, enter event details, inspect and delete events. |
| System Settings and profile shortcut | Edit institution and academic details, dates, notification preferences, security options, language and date format. Save settings and view feedback. Inspect storage configuration and recent backup history, including loading and empty states, and run the existing backup action. |

## Visual audit

The baseline Enrollment view uses four separately elevated statistic cards, small uppercase labels, a full-height saturated sidebar and bright icon backgrounds. Row actions vary in height. The table sits inside a clipped panel. On narrow screens the fixed header gives the search input and its overlaid submit button too little room. Other sections reuse similar cards and fields, while user directories use CSS grids and Messages reserves a fixed width for its conversation list.

## Visual changes

Enrollment screenshots were reviewed locally in light mode, dark mode and at mobile width.

The sidebar uses EduFlex blue for the brand and active destination. A second mobile header row makes room for search, shortcuts and administrator identity. Four compact statistics share one surface. The Enrollment toolbar stays in place while the table scrolls horizontally. Headings, fields, action sizes, spacing and focus outlines follow the same styles across admin sections. Directories and the calendar also scroll locally when needed. Messages stacks the conversation list above the thread on narrow screens.

## Preservation and verification

The browser walkthrough below was performed during design review on the local preview branch. The pull request applies the presentation changes to main and retains its live reporting and settings implementations.

| Check | Evidence |
| --- | --- |
| Navigation and controls | The initial browser comparison found matching headings, button counts, input counts and table columns on all nine admin views. The announcements button count can vary when server records finish loading. Global search navigation, sidebar collapse and expand, mobile navigation, profile destination and logout were exercised. |
| Enrollment | Exercised search by name, student ID, course name and course code, all four statistic shortcuts, keyboard activation, empty results, detail dialog, Drop and Re-enroll. Checked the blocked and eligible paths, confirmed two session-only enrollments, and checked pagination in both directions. Scrolled the mobile table to the action column. |
| Other workflows | Exercised course validation, create, view, edit and confirmed delete, user search and profile dialogs, calendar navigation and event create, view and delete, CSV export and the report dialog. Also checked message search, unread state, attachment feedback and composer enablement. |
| Responsive layout | Visited each admin section at 320, 390, 768, 1024 and 1440 CSS pixels. Checked visible controls, headings and paragraphs for horizontal spill outside local scroll regions. Compared Enrollment screenshots in both themes. |
| Behaviour and scope | A TypeScript syntax-tree comparison against the pre-edit files matched 231 event handlers, 160 control attributes and 359 JSX text fragments. Shared CSS preceding the admin section matched byte for byte. All new CSS selectors are scoped to the admin shell. |
| Build and static checks | TypeScript and Git whitespace checks passed. The production build passed in an isolated source and dependency copy because the running Windows server held Prisma's engine DLL open. The build used the existing sitemap fallback when Neon was unreachable. The project defines no lint script. |
| Existing automated tests | The selected Chromium run passed 18 of 21 tests, including admin navigation, settings, mobile navigation and all six cross-role redirects. The same three shortcut tests failed against a separate pre-refinement build. Two are student tests for a course shortcut and assignment navigation. The third is an instructor course shortcut. |
| Console | The before-and-after navigation runs both reported a blocked network resource. The responsive walkthrough reported zero uncaught page exceptions. |

The checks cover presentation and the workflows listed above. Persistent account changes, approval processing, server-backed announcement writes, message delivery and backup execution remain unverified. The available Enrollment records did not exercise pending record actions. Report contents, the full multi-browser suite and a formal WCAG audit remain outstanding.

## Files

The implementation changes are in [AdminDashboard.tsx](../../src/AdminDashboard.tsx), [AdminUserManagement.tsx](../../src/AdminUserManagement.tsx) and the admin section of [index.css](../../src/index.css). Backend, API, database, authentication, student and instructor source files received no edits. The dashboard omits the duplicate Admin Notice ticker. The header bell and Post Announcement quick action still open their existing views.
