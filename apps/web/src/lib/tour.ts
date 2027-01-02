export interface TourStep {
  title: string;
  text: string;
  /** The page the step is about. Its link in the sidebar is pointed out. */
  href: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    title: 'Welcome to Tailor',
    text: 'Take a one-minute look at how you get from a resume to an application. You can stop at any time and continue later.',
    href: '/app',
  },
  {
    title: 'Start with a resume',
    text: 'Import a file, paste the text or begin blank. No resume at hand? Add the sample resume and try everything with it.',
    href: '/app/resumes',
  },
  {
    title: 'Save a job you want',
    text: 'Paste a job description or fetch it from its address. Tailor finds the requirements, and Match Radar compares them with your resume.',
    href: '/app/jobs',
  },
  {
    title: 'Tailor your resume',
    text: 'Get a version for that job in one go. Truth Guard flags anything your resume does not support.',
    href: '/app/tailor',
  },
  {
    title: 'Keep your facts together',
    text: 'The Fact Bank holds true statements about your work. Gap Coach and interview prep write from them.',
    href: '/app/facts',
  },
  {
    title: 'Track every application',
    text: 'Move cards across the board and set follow-up dates. You are reminded when one is due.',
    href: '/app/applications',
  },
  {
    title: 'Help is always here',
    text: 'Find a guide for every feature, replay this tour or send feedback from the sidebar.',
    href: '/app/help',
  },
];
