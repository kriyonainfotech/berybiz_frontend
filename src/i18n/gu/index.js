import common from './common.js';
import shell from './shell.js';
import team from './team.js';
import inventory from './inventory.js';
import sales from './sales.js';
import salesExtra from './salesExtra.js';
import messages, { guMessagePatterns } from './messages.js';

export const guDictionary = {
  ...common,
  ...shell,
  ...team,
  ...inventory,
  ...sales,
  ...salesExtra,
  ...messages,
};

export { guMessagePatterns };
