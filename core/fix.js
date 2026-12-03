// Builds the in-place edit that makes one page claim match Jira.
import { encode } from './storage.js';
import { claimCategory } from './compare.js';

const COLOUR = { done: 'Green', indeterminate: 'Blue', new: 'Grey', dropped: 'Red', blocked: 'Red', closed: 'Green' };

/** Lozenge colour for a Jira status category. */
export function colourFor(category) { return COLOUR[category] || 'Grey'; }

/**
 * Returns { storage, summary } with the claim rewritten to Jira's value, or null when the claim
 * has no safe single-spot rewrite (prose status, title-implied versions, dates without a Jira due date).
 */
export function applyFix(storage, claim, result, issue) {
  if (!claim.loc || result.verdict !== 'disagree' || !issue) return null;
  const { start, end, type } = claim.loc;
  if (storage.slice(start, end).length !== end - start) return null;
  let replacement = null, summary = null;
  if (claim.kind === 'status') {
    const name = issue.status;
    if (type === 'status-macro') {
      replacement = '<ac:structured-macro ac:name="status" ac:schema-version="1"><ac:parameter ac:name="title">' + encode(name.toUpperCase()) + '</ac:parameter><ac:parameter ac:name="colour">' + colourFor(issue.category) + '</ac:parameter></ac:structured-macro>';
    } else if (type === 'text') replacement = encode(name);
    summary = issue.key + ' status: ' + claim.value + ' → ' + name;
  } else if (claim.kind === 'version') {
    if (!result.suggested || type !== 'text') return null;
    replacement = encode(result.suggested);
    summary = issue.key + ' release: ' + claim.value + ' → ' + result.suggested;
  } else if (claim.kind === 'owner') {
    if (!result.suggested) return null;
    if (type === 'user') replacement = '<ri:user ri:account-id="' + encode(result.suggested) + '" />';
    else if (type === 'text' && result.suggestedName) replacement = encode(result.suggestedName);
    summary = issue.key + ' owner → ' + (result.suggestedName || 'Jira assignee');
  } else if (claim.kind === 'date') {
    if (!result.suggested) return null;
    if (type === 'time') replacement = '<time datetime="' + encode(result.suggested) + '" />';
    else if (type === 'text') replacement = encode(result.suggested);
    summary = issue.key + ' date: ' + claim.iso + ' → ' + result.suggested;
  }
  if (replacement == null) return null;
  return { storage: storage.slice(0, start) + replacement + storage.slice(end), summary };
}

/** True if a claim can be fixed in one click. */
export function fixable(claim, result) {
  if (!claim.loc || result.verdict !== 'disagree') return false;
  if (claim.kind === 'status') return claim.loc.type === 'status-macro' || claim.loc.type === 'text';
  if (claim.kind === 'version') return !!result.suggested && claim.loc.type === 'text';
  if (claim.kind === 'owner') return !!result.suggested && (claim.loc.type === 'user' || !!result.suggestedName);
  if (claim.kind === 'date') return !!result.suggested && (claim.loc.type === 'time' || claim.loc.type === 'text');
  return false;
}

export { claimCategory };
