import { titleScreen } from './title.js';
import { campaignScreen } from './campaign.js';
import { endlessScreen } from './endless.js';
import { heroesScreen } from './heroes.js';
import { spellsScreen } from './spells.js';
import { upgradesScreen } from './upgrades.js';
import { codexScreen } from './codex.js';
import { achievementsScreen } from './achievements.js';
import { settingsScreen } from './settings.js';
import { creditsScreen } from './credits.js';
import { recordsScreen } from './records.js';

/** name -> (ui, params) => { el, destroy?, onKey?(e) -> handled, update?(dt), onBack?() } */
export const SCREENS = {
  title: titleScreen,
  campaign: campaignScreen,
  endless: endlessScreen,
  heroes: heroesScreen,
  spells: spellsScreen,
  upgrades: upgradesScreen,
  codex: codexScreen,
  achievements: achievementsScreen,
  settings: settingsScreen,
  credits: creditsScreen,
  records: recordsScreen,
};
