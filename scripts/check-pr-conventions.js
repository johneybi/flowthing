import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const branchPattern = /^(feat|fix|refactor|docs|test|chore)\/[1-9][0-9]*-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const subjectPattern = /^(feat|fix|refactor|docs|test|chore)\([a-z][a-z0-9-]*\): [^\s].*$/;
const shaPattern = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export const checkBranch = (branch) => branchPattern.test(branch)
  ? null
  : 'Branch must look like fix/42-disable-fan-when-off.';

export const checkSubject = (subject) => {
  if (!subjectPattern.test(subject)) return 'Use type(scope): specific change, such as fix(assembly): block fan changes while power is off.';
  if (subject.length > 72) return 'Keep the title at 72 characters or fewer.';
  return null;
};

export const checkPullRequest = ({ branch, title, baseSha, headSha, commitSubjects }) => {
  const errors = [];
  const branchError = checkBranch(branch);
  if (branchError) errors.push(`Branch: ${branchError}`);
  const titleError = checkSubject(title);
  if (titleError) errors.push(`PR title: ${titleError}`);
  if (!shaPattern.test(baseSha) || !shaPattern.test(headSha)) errors.push('Valid base and head commit SHAs are required.');
  if (commitSubjects.length === 0) errors.push('The PR must contain at least one commit.');
  for (const subject of commitSubjects) {
    const error = checkSubject(subject);
    if (error) errors.push(`Commit "${subject}": ${error}`);
  }
  return errors;
};

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  const { PR_BRANCH = '', PR_TITLE = '', PR_BASE_SHA = '', PR_HEAD_SHA = '' } = process.env;
  let commitSubjects = [];
  if (shaPattern.test(PR_BASE_SHA) && shaPattern.test(PR_HEAD_SHA)) {
    try {
      commitSubjects = execFileSync('git', ['log', '--format=%s', `${PR_BASE_SHA}..${PR_HEAD_SHA}`], {
        encoding: 'utf8',
      }).trim().split('\n').filter(Boolean);
    } catch {
      console.error('Could not inspect PR commits. Check that checkout used fetch-depth: 0.');
      process.exitCode = 1;
    }
  }
  const errors = checkPullRequest({ branch: PR_BRANCH, title: PR_TITLE, baseSha: PR_BASE_SHA, headSha: PR_HEAD_SHA, commitSubjects });
  if (errors.length) {
    for (const error of errors) console.error(error);
    process.exitCode = 1;
  } else if (!process.exitCode) {
    console.log(`PR title, branch, and ${commitSubjects.length} commit title(s) follow CONTRIBUTING.md.`);
  }
}
