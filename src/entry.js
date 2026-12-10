// src/entry.js
const OFFICIAL_EXT_ID = 'ejgpcocinelhpdilmgaomnbimeejpmma';
if (
  typeof chrome !== 'undefined' &&
  chrome.runtime &&
  chrome.runtime.id &&
  OFFICIAL_EXT_ID !== 'ejgpcocinelhpdilmgaomnbimeejpmma' &&
  chrome.runtime.id !== OFFICIAL_EXT_ID
) {
  throw new Error('Unauthorized extension build');
}

import './runsheet.js';
import './auditor.js';
import './runsheet_closing.js';
import './content.js';