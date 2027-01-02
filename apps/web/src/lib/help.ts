import { translate } from '@/i18n/translate';

/** The content of the help centre, which is shown in the workspace and on the public site. */

export const HELP_GROUPS = [
  {
    id: 'resumes',
    get label() {
      return translate('LibHelp.resumes');
    },
  },
  {
    id: 'jobs',
    get label() {
      return translate('LibHelp.jobsAndMatching');
    },
  },
  {
    id: 'tailoring',
    get label() {
      return translate('LibHelp.tailoring');
    },
  },
  {
    id: 'applying',
    get label() {
      return translate('LibHelp.applying');
    },
  },
  {
    id: 'account',
    get label() {
      return translate('LibHelp.accountAndPrivacy');
    },
  },
] as const;

export interface HelpGuide {
  slug: string;
  group: (typeof HELP_GROUPS)[number]['id'];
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
    group: 'resumes',
    get title() {
      return translate('LibHelp.addAResume');
    },
    get summary() {
      return translate('LibHelp.importAFilePasteTextStart');
    },
    href: '/app/resumes',
    get steps() {
      return [
        translate('LibHelp.openResumes'),
        translate('LibHelp.chooseAPdfDocxLinkedinExport'),
        translate('LibHelp.checkTheFieldsThatAreMarked'),
        translate('LibHelp.toBeginFromNothingChooseStart'),
      ];
    },
    get notes() {
      return [
        translate('LibHelp.filesCanBeUpTo10'),
        translate('LibHelp.theSampleResumeBelongsToA'),
      ];
    },
  },
  {
    slug: 'edit-a-resume',
    group: 'resumes',
    get title() {
      return translate('LibHelp.editAResume');
    },
    get summary() {
      return translate('LibHelp.changeReorderAndHideSectionsWithout');
    },
    href: '/app/resumes',
    get steps() {
      return [
        translate('LibHelp.openAResumeFromTheList'),
        translate('LibHelp.editAnySectionUseAddRole'),
        translate('LibHelp.dragEntriesToReorderThemOr'),
        translate('LibHelp.changesAreSavedAsYouWork'),
      ];
    },
    get notes() {
      return [
        translate('LibHelp.ifTheSameResumeWasChanged'),
        translate('LibHelp.aDeletedResumeCanBeRestored'),
      ];
    },
  },
  {
    slug: 'bullet-strength',
    group: 'resumes',
    get title() {
      return translate('LibHelp.improveYourBulletsWithBulletStrength');
    },
    get summary() {
      return translate('LibHelp.seeWhichBulletsAreWeakWhy');
    },
    href: '/app/resumes',
    get steps() {
      return [
        translate('LibHelp.openAResumeAndChooseBullet'),
        translate('LibHelp.sortByWeakestFirstEachScore'),
        translate('LibHelp.askForARewriteCompareIt'),
      ];
    },
    get notes() {
      return [
        translate('LibHelp.scoresUseFixedRulesForEnglish'),
        translate('LibHelp.aRewriteCanOnlyBeUsed'),
      ];
    },
  },
  {
    slug: 'design-and-export',
    group: 'resumes',
    get title() {
      return translate('LibHelp.designAndExportAResume');
    },
    get summary() {
      return translate('LibHelp.chooseATemplateAndDownloadA');
    },
    href: '/app/resumes',
    get steps() {
      return [
        translate('LibHelp.openDesignExportFromAResume'),
        translate('LibHelp.chooseATemplateAccentColourFonts'),
        translate('LibHelp.saveTheDesignThenChooseA'),
      ];
    },
  },
  {
    slug: 'ats-lens',
    group: 'resumes',
    get title() {
      return translate('LibHelp.seeWhatSoftwareReadsWithAts');
    },
    get summary() {
      return translate('LibHelp.checkThatApplicantTrackingSystemsCan');
    },
    href: '/app/resumes',
    get steps() {
      return [
        translate('LibHelp.openDesignExportFromAResume2'),
        translate('LibHelp.compareWhatIsOnYourResume'),
        translate('LibHelp.fixTheFormattingProblemsItLists'),
      ];
    },
    get notes() {
      return [translate('LibHelp.everySystemReadsFilesInIts')];
    },
  },
  {
    slug: 'versions',
    group: 'resumes',
    get title() {
      return translate('LibHelp.compareVersionsAndUseTheVersion');
    },
    get summary() {
      return translate('LibHelp.seeWhichResumesCameFromWhich');
    },
    href: '/app/resumes/tree',
    get steps() {
      return [
        translate('LibHelp.chooseVersionTreeOnTheResumes'),
        translate('LibHelp.chooseCompareToSeeTheDifferences'),
        translate('LibHelp.choosePromoteToMasterOnA'),
      ];
    },
    get notes() {
      return [translate('LibHelp.promotingSavesANewVersionOf')];
    },
  },
  {
    slug: 'share-a-resume',
    group: 'resumes',
    get title() {
      return translate('LibHelp.shareAResumeWithALink');
    },
    get summary() {
      return translate('LibHelp.publishAPageThatAlwaysShows');
    },
    href: '/app/resumes/tree',
    get steps() {
      return [
        translate('LibHelp.openTheVersionTreeAndChoose'),
        translate('LibHelp.setAnEndDateOrA'),
        translate('LibHelp.copyTheLinkAndSendIt'),
        translate('LibHelp.chooseRevokeLinkToTakeThe'),
      ];
    },
    get notes() {
      return [translate('LibHelp.searchEnginesAreKeptAwayUnless')];
    },
  },
  {
    slug: 'save-a-job',
    group: 'jobs',
    get title() {
      return translate('LibHelp.saveAJobPosting');
    },
    get summary() {
      return translate('LibHelp.pasteTheTextOrFetchIt');
    },
    href: '/app/jobs',
    get steps() {
      return [
        translate('LibHelp.openJobsAndChoosePasteText'),
        translate('LibHelp.checkTheTitleCompanyLocationAnd'),
        translate('LibHelp.tailorListsTheMustHaveAnd'),
      ];
    },
    get notes() {
      return [translate('LibHelp.sitesThatNeedASignIn')];
    },
  },
  {
    slug: 'firefox-extension',
    group: 'jobs',
    get title() {
      return translate('LibHelp.saveJobsWithTheFirefoxExtension');
    },
    get summary() {
      return translate('LibHelp.sendThePostingInYourOpen');
    },
    href: '/app/settings?tab=sessions',
    get steps() {
      return [
        translate('LibHelp.openAJobPostingInFirefox'),
        translate('LibHelp.signInFromThereAndConfirm'),
        translate('LibHelp.saveTheJobItOpensIn'),
      ];
    },
    get notes() {
      return [translate('LibHelp.aConnectionLasts7DaysAnd')];
    },
  },
  {
    slug: 'match-radar',
    group: 'jobs',
    get title() {
      return translate('LibHelp.compareAResumeWithAJob');
    },
    get summary() {
      return translate('LibHelp.seeWhichRequirementsYourResumeCovers');
    },
    href: '/app/resumes',
    get steps() {
      return [
        translate('LibHelp.openAResumeAndChooseMatch'),
        translate('LibHelp.chooseASavedJobAndRun'),
        translate('LibHelp.filterByStatusOrPriorityEach'),
      ];
    },
    get notes() {
      return [translate('LibHelp.theScoreMeasuresCoverageOfThis')];
    },
  },
  {
    slug: 'gap-coach',
    group: 'jobs',
    get title() {
      return translate('LibHelp.closeGapsWithGapCoach');
    },
    get summary() {
      return translate('LibHelp.turnExperienceYouLeftOutInto');
    },
    href: '/app/resumes',
    get steps() {
      return [
        translate('LibHelp.inMatchRadarChooseIHave'),
        translate('LibHelp.answerTheThreeQuestionsSkipWhat'),
        translate('LibHelp.chooseWriteBulletsPickWhereYou'),
        translate('LibHelp.runMatchRadarAgainToSee'),
      ];
    },
    get notes() {
      return [translate('LibHelp.everyAnswerIsKeptInYour')];
    },
  },
  {
    slug: 'fact-bank',
    group: 'jobs',
    get title() {
      return translate('LibHelp.keepYourExperienceInTheFact');
    },
    get summary() {
      return translate('LibHelp.storeTrueStatementsAboutYourWork');
    },
    href: '/app/facts',
    get steps() {
      return [
        translate('LibHelp.openFactBankAndChooseAdd'),
        translate('LibHelp.writeOneThingYouDidWith'),
        translate('LibHelp.gapCoachAndInterviewPrepUse'),
      ];
    },
  },
  {
    slug: 'quick-tailor',
    group: 'tailoring',
    get title() {
      return translate('LibHelp.tailorAResumeInOneGo');
    },
    get summary() {
      return translate('LibHelp.uploadAResumePasteAJob');
    },
    href: '/app/tailor',
    get steps() {
      return [
        translate('LibHelp.openQuickTailorAndUploadA'),
        translate('LibHelp.pasteTheJobDescriptionAndChoose'),
        translate('LibHelp.youCanLeaveThePageWhile'),
      ];
    },
    get notes() {
      return [translate('LibHelp.keywordsListedAsNotFoundWere')];
    },
  },
  {
    slug: 'review-changes',
    group: 'tailoring',
    get title() {
      return translate('LibHelp.tailorWithAReviewOfEvery');
    },
    get summary() {
      return translate('LibHelp.acceptEditOrRejectEachSuggestion');
    },
    href: '/app/tailor/runs',
    get steps() {
      return [
        translate('LibHelp.openTailorRunsChooseAResume'),
        translate('LibHelp.compareEachProposalWithYourOriginal'),
        translate('LibHelp.lookCloselyAtFlaggedProposalsTruth'),
        translate('LibHelp.chooseSaveTailoredResumeItIs'),
      ];
    },
    get notes() {
      return [translate('LibHelp.yourOriginalResumeIsNeverChanged')];
    },
  },
  {
    slug: 'cover-letters',
    group: 'applying',
    get title() {
      return translate('LibHelp.writeCoverLettersAndRecruiterMessages');
    },
    get summary() {
      return translate('LibHelp.oneCoverLetterLinkedinNoteAnd');
    },
    href: '/app/jobs',
    get steps() {
      return [
        translate('LibHelp.openJobsSelectAJobAnd'),
        translate('LibHelp.chooseTheResumeToWriteFrom'),
        translate('LibHelp.editTheTextThenChooseSave'),
        translate('LibHelp.exportTheLetterAsPdfOr'),
      ];
    },
    get notes() {
      return [translate('LibHelp.aTextCanOnlyBeExported')];
    },
  },
  {
    slug: 'interview-prep',
    group: 'applying',
    get title() {
      return translate('LibHelp.prepareForAnInterview');
    },
    get summary() {
      return translate('LibHelp.practiseLikelyQuestionsWithAnswersFrom');
    },
    href: '/app/jobs',
    get steps() {
      return [
        translate('LibHelp.openJobsSelectAJobAnd2'),
        translate('LibHelp.chooseWriteQuestionsToGetLikely'),
        translate('LibHelp.draftAnAnswerFromYourFacts'),
        translate('LibHelp.choosePractiseAndRateEachCard'),
      ];
    },
  },
  {
    slug: 'track-applications',
    group: 'applying',
    get title() {
      return translate('LibHelp.trackYourApplications');
    },
    get summary() {
      return translate('LibHelp.keepEveryApplicationOnOneBoard');
    },
    href: '/app/applications',
    get steps() {
      return [
        translate('LibHelp.openApplicationsAndChooseAddApplication'),
        translate('LibHelp.moveACardWhenSomethingHappens'),
        translate('LibHelp.openACardToAddDates'),
        translate('LibHelp.switchToListToSortYour'),
      ];
    },
    get notes() {
      return [translate('LibHelp.theFirstMovePastSavedStores')];
    },
  },
  {
    slug: 'reminders',
    group: 'applying',
    get title() {
      return translate('LibHelp.getFollowUpReminders');
    },
    get summary() {
      return translate('LibHelp.beRemindedByEmailAndUnder');
    },
    href: '/app/settings?tab=notifications',
    get steps() {
      return [
        translate('LibHelp.openAnApplicationAndSetFollow'),
        translate('LibHelp.theReminderArrivesAt0900'),
        translate('LibHelp.changeTheTimeZoneOrTurn'),
      ];
    },
  },
  {
    slug: 'ai-and-privacy',
    group: 'account',
    get title() {
      return translate('LibHelp.whatAiSeesAndTheDaily');
    },
    get summary() {
      return translate('LibHelp.howPrivacyShieldAndTruthGuard');
    },
    href: '/app/privacy',
    get steps() {
      return [
        translate('LibHelp.privacyShieldReplacesNamesEmailAddresses'),
        translate('LibHelp.theReplyComesBackWithPlaceholders'),
        translate('LibHelp.truthGuardThenComparesTheText'),
        translate('LibHelp.pagesThatUseAiShowHow'),
      ];
    },
    get notes() {
      return [
        translate('LibHelp.theLimitStartsAgainAtMidnight'),
        translate('LibHelp.anUnusualNameInTheMiddle'),
      ];
    },
  },
  {
    slug: 'secure-your-account',
    group: 'account',
    get title() {
      return translate('LibHelp.secureYourAccount');
    },
    get summary() {
      return translate('LibHelp.passwordsTwoFactorAuthenticationLinkedSign');
    },
    href: '/app/settings',
    get steps() {
      return [
        translate('LibHelp.openSettings2faTurnItOn'),
        translate('LibHelp.changeYourPasswordUnderChangePassword'),
        translate('LibHelp.connectOrDisconnectGoogleAndGithub'),
        translate('LibHelp.signOutDevicesYouDoNot'),
      ];
    },
  },
  {
    slug: 'export-or-delete-data',
    group: 'account',
    get title() {
      return translate('LibHelp.exportYourDataOrDeleteYour');
    },
    get summary() {
      return translate('LibHelp.takeEverythingWithYouOrRemove');
    },
    href: '/app/settings?tab=export',
    get steps() {
      return [
        translate('LibHelp.openSettingsExportMyDataAnd'),
        translate('LibHelp.toLeaveOpenSettingsProfileChoose'),
      ];
    },
    get notes() {
      return [translate('LibHelp.deletingAnAccountRemovesItsResumes')];
    },
  },
  {
    slug: 'tour-and-feedback',
    group: 'account',
    get title() {
      return translate('LibHelp.tourTipsAndFeedback');
    },
    get summary() {
      return translate('LibHelp.replayTheTourBringBackThe');
    },
    href: '/app/help',
    get steps() {
      return [
        translate('LibHelp.chooseHelpInTheSidebarThen'),
        translate('LibHelp.inTheTourLaterKeepsYour'),
        translate('LibHelp.chooseSendFeedbackInTheSidebar'),
      ];
    },
    get notes() {
      return [translate('LibHelp.feedbackIsSentWithYourEmail')];
    },
  },
  {
    slug: 'write-in-another-language',
    group: 'tailoring',
    get title() {
      return translate('LibHelp.languagesTitle');
    },
    get summary() {
      return translate('LibHelp.languagesSummary');
    },
    href: '/app/tailor',
    get steps() {
      return [
        translate('LibHelp.languagesStep1'),
        translate('LibHelp.languagesStep2'),
        translate('LibHelp.languagesStep3'),
        translate('LibHelp.languagesStep4'),
      ];
    },
    get notes() {
      return [translate('LibHelp.languagesNote')];
    },
  },
  {
    slug: 'install-and-offline',
    group: 'account',
    get title() {
      return translate('LibHelp.offlineTitle');
    },
    get summary() {
      return translate('LibHelp.offlineSummary');
    },
    href: '/app/resumes',
    get steps() {
      return [
        translate('LibHelp.offlineStep1'),
        translate('LibHelp.offlineStep2'),
        translate('LibHelp.offlineStep3'),
        translate('LibHelp.offlineStep4'),
      ];
    },
    get notes() {
      return [translate('LibHelp.offlineNote')];
    },
  },
];

export const HELP_FAQ = [
  {
    id: 'invent',
    get question() {
      return translate('LibHelp.willTailorInventExperienceForMe');
    },
    get answer() {
      return translate('LibHelp.noTruthGuardComparesGeneratedText');
    },
  },
  {
    id: 'original',
    get question() {
      return translate('LibHelp.isMyOriginalResumeChangedWhen');
    },
    get answer() {
      return translate('LibHelp.noTailoringCreatesASeparateResume');
    },
  },
  {
    id: 'limit',
    get question() {
      return translate('LibHelp.whyCanINotStartAnother');
    },
    get answer() {
      return translate('LibHelp.youHaveUsedYourAiRuns');
    },
  },
  {
    id: 'import',
    get question() {
      return translate('LibHelp.myResumeWasNotImportedCorrectly');
    },
    get answer() {
      return translate('LibHelp.uncertainFieldsAreMarkedWithYour');
    },
  },
  {
    id: 'score',
    get question() {
      return translate('LibHelp.whatIsAGoodMatchScore');
    },
    get answer() {
      return translate('LibHelp.thereIsNoMagicNumberLook');
    },
  },
  {
    id: 'url',
    get question() {
      return translate('LibHelp.whyCanAJobAddressNot');
    },
    get answer() {
      return translate('LibHelp.someSitesNeedASignIn');
    },
  },
  {
    id: 'who-sees',
    get question() {
      return translate('LibHelp.whoCanSeeMyResume');
    },
    get answer() {
      return translate('LibHelp.onlyYouUnlessYouCreateA');
    },
  },
  {
    id: 'leave',
    get question() {
      return translate('LibHelp.canITakeMyDataWith');
    },
    get answer() {
      return translate('LibHelp.yesRequestAnExportUnderSettings');
    },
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
