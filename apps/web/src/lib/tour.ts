import { translate } from '@/i18n/translate';

export interface TourStep {
  title: string;
  text: string;
  /** The page the step is about. Its link in the sidebar is pointed out. */
  href: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    get title() {
      return translate('LibTour.welcomeToTailor');
    },
    get text() {
      return translate('LibTour.takeAOneMinuteLookAt');
    },
    href: '/app',
  },
  {
    get title() {
      return translate('LibTour.startWithAResume');
    },
    get text() {
      return translate('LibTour.importAFilePasteTheText');
    },
    href: '/app/resumes',
  },
  {
    get title() {
      return translate('LibTour.saveAJobYouWant');
    },
    get text() {
      return translate('LibTour.pasteAJobDescriptionOrFetch');
    },
    href: '/app/jobs',
  },
  {
    get title() {
      return translate('LibTour.tailorYourResume');
    },
    get text() {
      return translate('LibTour.getAVersionForThatJob');
    },
    href: '/app/tailor',
  },
  {
    get title() {
      return translate('LibTour.keepYourFactsTogether');
    },
    get text() {
      return translate('LibTour.theFactBankHoldsTrueStatements');
    },
    href: '/app/facts',
  },
  {
    get title() {
      return translate('LibTour.trackEveryApplication');
    },
    get text() {
      return translate('LibTour.moveCardsAcrossTheBoardAnd');
    },
    href: '/app/applications',
  },
  {
    get title() {
      return translate('LibTour.helpIsAlwaysHere');
    },
    get text() {
      return translate('LibTour.findAGuideForEveryFeature');
    },
    href: '/app/help',
  },
];
