/** The content of the help centre, which is shown in the workspace and on the public site. */

export const HELP_GROUPS = [
  'Resumes',
  'Jobs and matching',
  'Tailoring',
  'Applying',
  'Account and privacy',
] as const;

export interface HelpGuide {
  slug: string;
  group: (typeof HELP_GROUPS)[number];
  title: string;
  summary: string;
  /** Where to start in the workspace. */
  href: string;
  steps: string[];
  notes?: string[];
}

export const HELP_GUIDES: HelpGuide[] = [
  {
    slug: 'add-a-resume',
    group: 'Resumes',
    title: 'Add a resume',
    summary: 'Import a file, paste text, start blank or try the sample.',
    href: '/app/resumes',
    steps: [
      'Open Resumes.',
      'Choose a PDF, DOCX, LinkedIn export ZIP or text file. Scanned PDFs work too. You can also paste the text and choose Parse & Review Text.',
      'Check the fields that are marked as uncertain next to your original text, and correct them.',
      'To begin from nothing, choose Start Blank.',
    ],
    notes: [
      'Files can be up to 10 MB.',
      'The sample resume belongs to a made-up person. Delete it whenever you like.',
    ],
  },
  {
    slug: 'edit-a-resume',
    group: 'Resumes',
    title: 'Edit a resume',
    summary: 'Change, reorder and hide sections without losing earlier versions.',
    href: '/app/resumes',
    steps: [
      'Open a resume from the list.',
      'Edit any section. Use Add role, Add education and similar buttons for new entries.',
      'Drag entries to reorder them, or use the keyboard: space to lift, arrows to move, space to drop.',
      'Changes are saved as you work. Undo and Redo go back and forth within your session.',
    ],
    notes: [
      'If the same resume was changed in another tab, you are asked which version to keep.',
      'A deleted resume can be restored right away with Undo.',
    ],
  },
  {
    slug: 'bullet-strength',
    group: 'Resumes',
    title: 'Improve your bullets with Bullet Strength',
    summary: 'See which bullets are weak, why, and how to fix them.',
    href: '/app/resumes',
    steps: [
      'Open a resume and choose Bullet Strength.',
      'Sort by Weakest first. Each score looks at the verb, the measurable result, the length and, with a job selected, the relevance.',
      'Ask for a rewrite, compare it with your text and choose Use this rewrite if it is right.',
    ],
    notes: [
      'Scores use fixed rules for English and no AI. A rewrite counts as one AI run.',
      'A rewrite can only be used when Truth Guard finds nothing in it that you did not write.',
    ],
  },
  {
    slug: 'design-and-export',
    group: 'Resumes',
    title: 'Design and export a resume',
    summary: 'Choose a template and download a PDF, DOCX, plain text or JSON file.',
    href: '/app/resumes',
    steps: [
      'Open Design & Export from a resume.',
      'Choose a template, accent colour, fonts, spacing and page size. The preview follows along.',
      'Save the design, then choose a format under Export.',
    ],
  },
  {
    slug: 'ats-lens',
    group: 'Resumes',
    title: 'See what software reads with ATS Lens',
    summary: 'Check that applicant tracking systems can read your PDF.',
    href: '/app/resumes',
    steps: [
      'Open Design & Export from a resume and choose Check with ATS Lens.',
      'Compare what is on your resume with what was read from the PDF.',
      'Fix the formatting problems it lists, or try another template, and check again.',
    ],
    notes: [
      'Every system reads files in its own way, so a good result is a strong sign, not a promise.',
    ],
  },
  {
    slug: 'versions',
    group: 'Resumes',
    title: 'Compare versions and use the version tree',
    summary: 'See which resumes came from which, and what changed.',
    href: '/app/resumes/tree',
    steps: [
      'Choose Version tree on the Resumes page. Tailored resumes are listed under the master they came from.',
      'Choose Compare to see the differences between any two saved versions.',
      'Choose Promote to master on a bullet that is worth keeping for every job.',
    ],
    notes: ['Promoting saves a new version of the master and changes nothing else.'],
  },
  {
    slug: 'share-a-resume',
    group: 'Resumes',
    title: 'Share a resume with a link',
    summary: 'Publish a page that always shows the latest saved version.',
    href: '/app/resumes/tree',
    steps: [
      'Open the version tree and choose Share next to a resume.',
      'Set an end date or a password if you want one, and choose Create link.',
      'Copy the link and send it. The same window shows how often it was viewed.',
      'Choose Revoke link to take the page offline at once.',
    ],
    notes: ['Search engines are kept away unless you allow them for that link.'],
  },
  {
    slug: 'save-a-job',
    group: 'Jobs and matching',
    title: 'Save a job posting',
    summary: 'Paste the text or fetch it from a public address.',
    href: '/app/jobs',
    steps: [
      'Open Jobs and choose Paste text or Import from URL.',
      'Check the title, company, location and description, and choose Save Job.',
      'Tailor lists the must-have and nice-to-have requirements it found.',
    ],
    notes: ['Sites that need a sign-in cannot be fetched. Paste the text, or use the extension.'],
  },
  {
    slug: 'firefox-extension',
    group: 'Jobs and matching',
    title: 'Save jobs with the Firefox extension',
    summary: 'Send the posting in your open tab to your job library.',
    href: '/app/settings?tab=sessions',
    steps: [
      'Open a job posting in Firefox and choose the Tailor icon in the toolbar.',
      'Sign in from there and confirm the connection.',
      'Save the job. It opens in Match Radar.',
    ],
    notes: [
      'A connection lasts 7 days and can only save jobs. End it under Settings > Active Sessions.',
    ],
  },
  {
    slug: 'match-radar',
    group: 'Jobs and matching',
    title: 'Compare a resume with a job in Match Radar',
    summary: 'See which requirements your resume covers, and where.',
    href: '/app/resumes',
    steps: [
      'Open a resume and choose Match Radar.',
      'Choose a saved job and run the match.',
      'Filter by status or priority. Each covered requirement links to the lines that prove it.',
    ],
    notes: ['The score measures coverage of this one posting. It does not predict an interview.'],
  },
  {
    slug: 'gap-coach',
    group: 'Jobs and matching',
    title: 'Close gaps with Gap Coach',
    summary: 'Turn experience you left out into honest bullets.',
    href: '/app/resumes',
    steps: [
      'In Match Radar, choose I have done this on a missing requirement.',
      'Answer the three questions. Skip what does not apply.',
      'Choose Write bullets, pick where you did it and add the bullets you agree with.',
      'Run Match Radar again to see the difference.',
    ],
    notes: ['Every answer is kept in your fact bank, also when you stop halfway.'],
  },
  {
    slug: 'fact-bank',
    group: 'Jobs and matching',
    title: 'Keep your experience in the Fact Bank',
    summary: 'Store true statements about your work and reuse them.',
    href: '/app/facts',
    steps: [
      'Open Fact Bank and choose Add a fact.',
      'Write one thing you did, with numbers, names and dates where you can.',
      'Gap Coach and interview prep use these facts as their evidence.',
    ],
  },
  {
    slug: 'quick-tailor',
    group: 'Tailoring',
    title: 'Tailor a resume in one go with Quick Tailor',
    summary: 'Upload a resume, paste a job description, download the result.',
    href: '/app/tailor',
    steps: [
      'Open Quick Tailor and upload a PDF or DOCX file.',
      'Paste the job description and choose Tailor Resume.',
      'You can leave the page while it works. Then read the result and download the PDF or DOCX file.',
    ],
    notes: ['Keywords listed as not found were left out, because your resume does not show them.'],
  },
  {
    slug: 'review-changes',
    group: 'Tailoring',
    title: 'Tailor with a review of every change',
    summary: 'Accept, edit or reject each suggestion before you save.',
    href: '/app/tailor/runs',
    steps: [
      'Open Tailor runs, choose a resume, a saved job, a tone and a length, and start the run.',
      'Compare each proposal with your original bullet, then choose Accept, Edit or Reject.',
      'Look closely at flagged proposals. Truth Guard found something your resume does not support.',
      'Choose Save tailored resume. It is stored under its master in the version tree.',
    ],
    notes: ['Your original resume is never changed.'],
  },
  {
    slug: 'cover-letters',
    group: 'Applying',
    title: 'Write cover letters and recruiter messages',
    summary: 'One cover letter, LinkedIn note and email for each saved job.',
    href: '/app/jobs',
    steps: [
      'Open Jobs, select a job and choose Letters.',
      'Choose the resume to write from, the tone and the length, and let Tailor write.',
      'Edit the text, then choose Save and check.',
      'Export the letter as PDF or DOCX, or copy the message.',
    ],
    notes: ['A text can only be exported or copied after Truth Guard has passed it.'],
  },
  {
    slug: 'interview-prep',
    group: 'Applying',
    title: 'Prepare for an interview',
    summary: 'Practise likely questions with answers from your own facts.',
    href: '/app/jobs',
    steps: [
      'Open Jobs, select a job and choose Interview prep.',
      'Choose Write questions to get likely questions for its requirements.',
      'Draft an answer from your facts. Parts that no fact covers stay empty for you to fill in.',
      'Choose Practise, and rate each card. Questions that went badly come back first.',
    ],
  },
  {
    slug: 'track-applications',
    group: 'Applying',
    title: 'Track your applications',
    summary: 'Keep every application on one board, from saved to offer.',
    href: '/app/applications',
    steps: [
      'Open Applications and choose Add application.',
      'Move a card when something happens: drag it, use the keyboard, or choose a status from its menu.',
      'Open a card to add dates, salary, contacts and notes.',
      'Switch to List to sort. Your response rate is shown above.',
    ],
    notes: ['The first move past Saved stores the date and a copy of your cover letter.'],
  },
  {
    slug: 'reminders',
    group: 'Applying',
    title: 'Get follow-up reminders',
    summary: 'Be reminded by email and under the bell when it is time to follow up.',
    href: '/app/settings?tab=notifications',
    steps: [
      'Open an application and set Follow up on.',
      'The reminder arrives at 09:00 in your time zone, by email and under the bell.',
      'Change the time zone or turn either one off under Settings > Notifications.',
    ],
  },
  {
    slug: 'ai-and-privacy',
    group: 'Account and privacy',
    title: 'What AI sees, and the daily limit',
    summary: 'How Privacy Shield and Truth Guard work, and what counts as a run.',
    href: '/app/privacy',
    steps: [
      'Privacy Shield replaces names, email addresses, phone numbers, addresses and links with placeholders before text is sent to an AI provider.',
      'The reply comes back with placeholders, and Tailor puts your details back in.',
      'Truth Guard then compares the text with your resume or facts, and flags what they do not support.',
      'Pages that use AI show how many runs you have left today.',
    ],
    notes: [
      'The limit starts again at midnight UTC. Runs that fail are not counted.',
      'An unusual name in the middle of a sentence can be missed. Leave out what nobody should see.',
    ],
  },
  {
    slug: 'secure-your-account',
    group: 'Account and privacy',
    title: 'Secure your account',
    summary: 'Passwords, two-factor authentication, linked sign-ins and sessions.',
    href: '/app/settings',
    steps: [
      'Open Settings > 2FA, turn it on and keep the backup codes somewhere safe.',
      'Change your password under Change Password.',
      'Connect or disconnect Google and GitHub under Linked Sign-Ins.',
      'Sign out devices you do not know under Active Sessions.',
    ],
  },
  {
    slug: 'export-or-delete-data',
    group: 'Account and privacy',
    title: 'Export your data or delete your account',
    summary: 'Take everything with you, or remove it for good.',
    href: '/app/settings?tab=export',
    steps: [
      'Open Settings > Export My Data and choose Request Data Export ZIP. You get an email with the download.',
      'To leave, open Settings > Profile, choose Delete Account and confirm.',
    ],
    notes: ['Deleting an account removes its resumes, files and history, and cannot be undone.'],
  },
  {
    slug: 'tour-and-feedback',
    group: 'Account and privacy',
    title: 'Tour, tips and feedback',
    summary: 'Replay the tour, bring back the tips or tell us what is missing.',
    href: '/app/help',
    steps: [
      'Choose Help in the sidebar, then Replay the tour or Show tips again.',
      'In the tour, Later keeps your place and Skip tour ends it.',
      'Choose Send feedback in the sidebar to report a problem or share an idea.',
    ],
    notes: [
      'Feedback is sent with your email address and the page you are on, but nothing from your resume.',
    ],
  },
];

export const HELP_FAQ = [
  {
    id: 'invent',
    question: 'Will Tailor invent experience for me?',
    answer:
      'No. Truth Guard compares generated text with your resume or fact bank and flags what they do not support. You still decide what to keep, so read every change before you send it.',
  },
  {
    id: 'original',
    question: 'Is my original resume changed when I tailor it?',
    answer:
      'No. Tailoring creates a separate resume under your original. Each save keeps the earlier version, and you can compare any two.',
  },
  {
    id: 'limit',
    question: 'Why can I not start another AI run?',
    answer:
      'You have used your AI runs for today. The limit starts again at midnight UTC. Editing, Match Radar, Bullet Strength scores and exports keep working.',
  },
  {
    id: 'import',
    question: 'My resume was not imported correctly. What can I do?',
    answer:
      'Uncertain fields are marked, with your original text next to them, so you can correct them. Layouts with several columns or text boxes are the hardest to read. Pasting the plain text often works better.',
  },
  {
    id: 'score',
    question: 'What is a good match score?',
    answer:
      'There is no magic number. Look at the must-have requirements that are missing. If you have done them, add them with Gap Coach. If not, leave them out.',
  },
  {
    id: 'url',
    question: 'Why can a job address not be fetched?',
    answer:
      'Some sites need a sign-in or block automatic visitors. Copy the description and paste it, or save the job with the Firefox extension.',
  },
  {
    id: 'who-sees',
    question: 'Who can see my resume?',
    answer:
      'Only you, unless you create a share link. You can protect a link with a password, let it expire or revoke it at any time.',
  },
  {
    id: 'leave',
    question: 'Can I take my data with me?',
    answer:
      'Yes. Request an export under Settings > Export My Data, or delete the account with everything in it under Settings > Profile.',
  },
];

export function findGuide(slug: string): HelpGuide | undefined {
  return HELP_GUIDES.find((guide) => guide.slug === slug);
}

/** Guides in which every word of the search occurs somewhere. */
export function searchGuides(search: string): HelpGuide[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return HELP_GUIDES.filter((guide) => {
    const text = [guide.title, guide.summary, ...guide.steps, ...(guide.notes ?? [])]
      .join(' ')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
