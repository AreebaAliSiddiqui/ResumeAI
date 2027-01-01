# Accessibility

The target is WCAG 2.2 level AA.

## What was checked

| Check                                                           | Pages                                                        | How                                        |
| --------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------ |
| axe, WCAG 2.0 to 2.2 A and AA and best practices                | Public pages and workspace, in light, dark and at 360 px     | `e2e/accessibility.spec.ts`, in CI         |
| axe with data                                                   | Every feature                                                | The Playwright test of each feature, in CI |
| axe with data from the real API                                 | 17 workspace and 9 admin pages, in light, dark and at 360 px | By script, January 2027                    |
| Keyboard: focus can be seen, is not covered, and is not trapped | The same 26 pages, light and 360 px, up to 70 stops a page   | By script, January 2027                    |
| No scrolling sideways at 360 px                                 | All of the above                                             | By script and in CI                        |

**Not done yet:** a walkthrough by a person with NVDA, JAWS or VoiceOver. axe cannot judge whether an
announcement makes sense. Use the list below for it, and write the result here with the date, browser
and screen reader.

## Walkthrough

Use Tab and Shift+Tab to move, Enter or Space to press, arrows in menus and lists, and Escape to close.
A screen reader should announce what is in the last column.

| Flow                  | Keys                                                     | Expected announcement                               |
| --------------------- | -------------------------------------------------------- | --------------------------------------------------- |
| Any page              | Tab, Enter on "Skip to main content"                     | The main region                                     |
| Sign in               | Tab through email, password and Sign in                  | Label of each field, and errors when they appear    |
| Two-factor            | Type the six digits                                      | Position of each digit                              |
| Navigation on a phone | Enter on "Open sidebar navigation", Escape               | A dialog, then the button again                     |
| Search                | Ctrl+K                                                   | The search field                                    |
| Import a resume       | Tab to the file field, Enter                             | The label and the accepted files, then the progress |
| Edit a resume         | Tab to a section, Enter to open it, buttons to move it   | Section name, and "Saved" after a change            |
| Design and export     | Arrows in the template list, Enter on a format           | The chosen template, and when the file is ready     |
| Save a job            | Fill in the form, Enter                                  | The new job or the error                            |
| Quick Tailor          | Choose a file, paste the job, choose the language, Start | Each step, and the result                           |
| Review a tailor run   | Tab to a change, Accept, Edit or Reject                  | The verdict of Truth Guard, and the decision        |
| Letters               | Choose tone and language, Write                          | The heading of the result                           |
| Applications          | Move a card with its menu, without dragging              | The new column                                      |
| Delete something      | Enter on Delete                                          | The question, then the focus is back in the list    |
| Offline               | Open a saved resume, then "All saved resumes"            | The title of the resume, then its button again      |
| Admin console         | Tab through the sections, change a flag                  | The section, and the new state                      |

## Rules for new pages

- One `h1`, and headings in order.
- Every field has a label. A placeholder is not a label.
- Targets are at least 24 by 24 px.
- A change without a page load is announced with `role="status"`, or moves the focus.
- Add the page to `e2e/accessibility.spec.ts`.
