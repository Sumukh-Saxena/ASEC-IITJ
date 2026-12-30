/** Public, bundled presentation settings for the managed Android release. */
export const festivalAppearance = {
  identity: { id: 'ignus', name: 'IGNUS' },
  defaultTheme: 'isekai-shift',
  branding: { showThemeEmblem: true, showFestivalName: false },
  developersLog: {
    enabled: true,
    versionTaps: 7,
    credits: ['ASEC development team'],
    messages: [
      "Built because another WhatsApp group wasn't enough.",
      'Delegation is a feature. Please consider using it.',
      'Rumour has it the requirements are still changing.',
    ],
    themeMessages: { 'isekai-shift': ['Even side quests need a responsible vertical.'] } as Record<string, readonly string[]>,
  },
};
