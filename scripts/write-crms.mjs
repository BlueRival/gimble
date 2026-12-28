// Writes the table and the notes on the page of the connectors. Run it after a connector was updated.
import { readFileSync, writeFileSync } from 'node:fs';
import { crmsPage, currentPage } from './crms.mjs';

writeFileSync(crmsPage, await currentPage(readFileSync(crmsPage, 'utf8')));
