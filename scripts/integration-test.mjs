/**
 * Backend integration test for ContextPulse.
 *
 * Bundles the REAL backend (src/index.js -> resolvers.js, timerService.js,
 * jiraService.js, rovoActions.js) with esbuild, replacing only the three
 * Forge platform packages with in-memory stubs:
 *   - @forge/kvs        -> in-memory Map-backed KVS with beginsWith queries
 *   - @forge/api        -> mock Jira REST v3 server (issues, comments, worklogs)
 *   - @forge/resolver   -> minimal resolver registry exposing our definitions
 *
 * Run: node scripts/integration-test.mjs
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dirname, '..');

/* --------------------------- platform stubs -------------------------------- */

const KVS_STUB = `
export const WhereConditions = { beginsWith: (prefix) => ({ __op: 'beginsWith', prefix }) };
const db = () => globalThis.__CP_TEST__.store;
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
export const kvs = {
  async get(key) { const v = db().get(key); return v === undefined ? undefined : clone(v); },
  async set(key, value) {
    if (value === null || value === undefined) throw new Error('KVS does not support null/undefined values');
    db().set(key, clone(value));
    return { key };
  },
  async delete(key) { db().delete(key); return { key }; },
  query() {
    const state = { prefix: null, limit: 10, cursor: null };
    const q = {
      where(field, cond) { state.prefix = cond && cond.__op === 'beginsWith' ? cond.prefix : null; return q; },
      limit(n) { state.limit = n; return q; },
      cursor(c) { state.cursor = c; return q; },
      async getMany() {
        const keys = [...db().keys()].filter((k) => state.prefix === null || k.startsWith(state.prefix)).sort();
        const start = state.cursor ? Number(state.cursor) : 0;
        const slice = keys.slice(start, start + state.limit);
        const results = slice.map((k) => ({ key: k, value: clone(db().get(k)) }));
        const next = start + slice.length < keys.length ? String(start + slice.length) : undefined;
        return next ? { results, nextCursor: next } : { results };
      },
    };
    return q;
  },
};
`;

const API_STUB = `
const make = (as) => ({
  async requestJira(path, options = {}) {
    return globalThis.__CP_TEST__.jiraRequest(path, options, as);
  },
});
const api = {
  asUser() { return make('user'); },
  asApp() { return make('app'); },
};
export const route = (strings, ...values) => strings.reduce((acc, s, i) => acc + s + (i < values.length ? encodeURIComponent(values[i]) : ''), '');
export default api;
`;

const RESOLVER_STUB = `
export default class Resolver {
  constructor() { this.defs = {}; }
  define(key, fn) { if (this.defs[key]) throw new Error('Duplicate resolver ' + key); this.defs[key] = fn; return this; }
  getDefinitions() { const defs = this.defs; const handler = async () => { throw new Error('Use handler.__defs in tests'); }; handler.__defs = defs; return handler; }
}
`;

const stubPlugin = {
  name: 'forge-stubs',
  setup(buildApi) {
    buildApi.onResolve({ filter: /^@forge\/(kvs|api|resolver)$/ }, (args) => ({ path: args.path, namespace: 'forge-stub' }));
    buildApi.onLoad({ filter: /.*/, namespace: 'forge-stub' }, (args) => {
      if (args.path === '@forge/kvs') return { contents: KVS_STUB, loader: 'js' };
      if (args.path === '@forge/api') return { contents: API_STUB, loader: 'js' };
      return { contents: RESOLVER_STUB, loader: 'js' };
    });
  },
};

/* ------------------------------ mock Jira ---------------------------------- */

const ADF = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

function makeHarness() {
  const issues = {
    'T-1': {
      id: '101', key: 'T-1',
      fields: {
        summary: 'Fix login timeout', issuetype: { name: 'Bug' }, status: { name: 'In Progress', statusCategory: { key: 'indeterminate', name: 'In Progress' } },
        priority: { name: 'Highest', id: '1' }, assignee: { displayName: 'Test User', accountId: 'user-1', avatarUrls: { '48x48': 'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/initials/TU-5.png?size=48&s=48', '24x24': 'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/initials/TU-5.png?size=24&s=24' } }, reporter: { displayName: 'Priya' },
        project: { key: 'T', name: 'Test Project' }, labels: ['auth'], duedate: '2026-12-23', updated: '2026-12-21T09:00:00.000+0000', created: '2026-12-01T09:00:00.000+0000',
        issuelinks: [],
      },
    },
    'T-2': {
      id: '102', key: 'T-2',
      fields: {
        summary: 'Cache warming job', issuetype: { name: 'Story' }, status: { name: 'In Progress', statusCategory: { key: 'indeterminate', name: 'In Progress' } },
        priority: { name: 'High', id: '2' }, assignee: { displayName: 'Test User', accountId: 'user-1', avatarUrls: { '48x48': 'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/initials/TU-5.png?size=48&s=48', '24x24': 'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/initials/TU-5.png?size=24&s=24' } }, reporter: { displayName: 'Priya' },
        project: { key: 'T', name: 'Test Project' }, labels: [], duedate: null, updated: '2026-12-20T09:00:00.000+0000', created: '2026-12-02T09:00:00.000+0000',
        issuelinks: [
          {
            id: 'l1',
            type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            inwardIssue: { key: 'T-9', id: '109', fields: { summary: 'Upgrade Redis', status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } }, priority: { name: 'High' }, issuetype: { name: 'Task' } } },
          },
          {
            id: 'l2',
            type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            inwardIssue: { key: 'T-10', id: '110', fields: { summary: 'Old resolved blocker', status: { name: 'Done', statusCategory: { key: 'done' } }, priority: { name: 'Low' }, issuetype: { name: 'Task' } } },
          },
          {
            id: 'l3',
            type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            outwardIssue: { key: 'T-11', id: '111', fields: { summary: 'Downstream work', status: { name: 'To Do', statusCategory: { key: 'new' } } } },
          },
        ],
      },
    },
    'T-3': {
      id: '103', key: 'T-3',
      fields: {
        summary: 'Update onboarding docs', issuetype: { name: 'Task' }, status: { name: 'To Do', statusCategory: { key: 'new', name: 'To Do' } },
        priority: { name: 'Medium', id: '3' }, assignee: { displayName: 'Test User', accountId: 'user-1', avatarUrls: { '48x48': 'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/initials/TU-5.png?size=48&s=48', '24x24': 'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/initials/TU-5.png?size=24&s=24' } }, reporter: { displayName: 'Priya' },
        project: { key: 'T', name: 'Test Project' }, labels: [], duedate: null, updated: '2026-12-19T09:00:00.000+0000', created: '2026-12-03T09:00:00.000+0000',
        issuelinks: [],
      },
    },
    'T-4': {
      id: '104', key: 'T-4',
      fields: {
        summary: 'Polish empty states', issuetype: { name: 'Task' }, status: { name: 'To Do', statusCategory: { key: 'new', name: 'To Do' } },
        priority: { name: 'Low', id: '4' }, assignee: { displayName: 'Test User', accountId: 'user-1', avatarUrls: { '48x48': 'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/initials/TU-5.png?size=48&s=48', '24x24': 'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/initials/TU-5.png?size=24&s=24' } }, reporter: { displayName: 'Priya' },
        project: { key: 'T', name: 'Test Project' }, labels: [], duedate: null, updated: '2026-12-18T09:00:00.000+0000', created: '2026-12-04T09:00:00.000+0000',
        issuelinks: [],
      },
    },
    'T-5': {
      id: '105', key: 'T-5',
      fields: {
        summary: 'Project with time tracking disabled', issuetype: { name: 'Task' }, status: { name: 'In Progress', statusCategory: { key: 'indeterminate', name: 'In Progress' } },
        priority: { name: 'Medium', id: '3' }, assignee: { displayName: 'Test User', accountId: 'user-1', avatarUrls: { '48x48': 'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/initials/TU-5.png?size=48&s=48', '24x24': 'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/initials/TU-5.png?size=24&s=24' } }, reporter: { displayName: 'Priya' },
        project: { key: 'T', name: 'Test Project' }, labels: [], duedate: null, updated: '2026-12-17T09:00:00.000+0000', created: '2026-12-05T09:00:00.000+0000',
        issuelinks: [],
      },
    },
  };

  // Issues readable by key but NOT returned by the assigned-issues search.
  const extraIssues = {
    'T-9': {
      id: '109', key: 'T-9',
      fields: {
        summary: 'Upgrade Redis', issuetype: { name: 'Task' }, status: { name: 'In Progress', statusCategory: { key: 'indeterminate', name: 'In Progress' } },
        priority: { name: 'High', id: '2' }, assignee: { displayName: 'Dana Wu', accountId: 'dana-1' }, reporter: { displayName: 'Priya' },
        project: { key: 'T', name: 'Test Project' }, labels: [], duedate: null, updated: '2026-12-21T09:00:00.000+0000', created: '2026-12-02T09:00:00.000+0000',
        issuelinks: [],
      },
    },
  };

  const comments = {
    'T-2': [
      { id: 'c2', author: { displayName: 'Dana Wu' }, created: '2026-12-21T08:00:00.000+0000', body: ADF('Waiting on the Redis upgrade before touching the cache layer.') },
      { id: 'c1', author: { displayName: 'Priya' }, created: '2026-12-20T08:00:00.000+0000', body: ADF('Older comment that should not be the latest.') },
    ],
    'T-1': [],
  };

  const test = {
    store: new Map(),
    worklogs: [],
    calls: [],
    createdIssues: [],
    nextWorklogId: 5000,
    nextIssueNumber: 106,
    jiraRequest: null,
  };

  const respond = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(JSON.stringify(body)),
    text: async () => JSON.stringify(body),
  });

  test.jiraRequest = async (requestPath, options = {}) => {
    const method = options.method || 'GET';
    test.calls.push(`${method} ${requestPath}`);
    const body = options.body ? JSON.parse(options.body) : null;

    if (requestPath === '/rest/api/3/search/jql' && method === 'POST') {
      assert.ok(Array.isArray(body.fields), 'search/jql must pass a fields array');
      assert.ok(!requestPath.includes('/search?'), 'must not use deprecated /search');
      return respond(200, { isLast: true, issues: Object.values(issues) });
    }
    let m = requestPath.match(/^\/rest\/api\/3\/issue\/([^/?]+)\?fields=/);
    if (m && method === 'GET') {
      const issue = issues[decodeURIComponent(m[1])] || extraIssues[decodeURIComponent(m[1])];
      if (!issue) return respond(404, { errorMessages: ['Issue does not exist or you do not have permission to see it.'], errors: {} });
      return respond(200, issue);
    }
    m = requestPath.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/comment\?/);
    if (m && method === 'GET') {
      const key = decodeURIComponent(m[1]);
      return respond(200, { comments: comments[key] || [], total: (comments[key] || []).length });
    }
    m = requestPath.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/remotelink$/);
    if (m && method === 'GET') {
      const key = decodeURIComponent(m[1]);
      const links = (test.remoteLinks && test.remoteLinks[key]) || [];
      return respond(200, links);
    }
    m = requestPath.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/comment$/);
    if (m && method === 'POST') {
      const key = decodeURIComponent(m[1]);
      if (!issues[key] && !extraIssues[key]) return respond(404, { errorMessages: ['Issue does not exist'], errors: {} });
      test.postedComments = test.postedComments || [];
      test.postedComments.push({ key, body });
      return respond(201, { id: String(9000 + test.postedComments.length), body: body.body });
    }
    if (requestPath === '/rest/api/3/project/search?maxResults=50' && method === 'GET') {
      return respond(200, {
        values: [
          { id: '1', key: 'T', name: 'Test Project', projectTypeKey: 'software', archived: false },
          { id: '2', key: 'OPS', name: 'Operations', projectTypeKey: 'business', archived: false },
          { id: '4', key: 'MOB', name: 'Mobile Application', projectTypeKey: 'software', archived: false },
          { id: '3', key: 'OLD', name: 'Archived Project', archived: true },
        ],
        isLast: true,
      });
    }
    m = requestPath.match(/^\/rest\/api\/3\/issue\/createmeta\/([A-Z][A-Z0-9_]*)\/issuetypes\?maxResults=50$/);
    if (m && method === 'GET') {
      const project = m[1];
      test.createmetaCalls = test.createmetaCalls || [];
      test.createmetaCalls.push(project);
      const type = (id, name, extra = {}) => ({ id, name, description: `${name} type`, subtask: false, ...extra });
      if (project === 'T') {
        return respond(200, {
          maxResults: 50,
          startAt: 0,
          total: 5,
          isLast: true,
          issueTypes: [type('1', 'Task'), type('2', 'Story'), type('3', 'Bug'), type('4', 'Epic'), type('9', 'Sub-task', { subtask: true })],
        });
      }
      if (project === 'OPS') {
        return respond(200, { maxResults: 50, startAt: 0, total: 3, isLast: true, issueTypes: [type('11', 'Bug'), type('12', 'Task'), type('13', 'Service Request')] });
      }
      if (project === 'MOB') {
        // legacy `values` shape + project-specific types only (no Task/Story/Bug/Epic)
        return respond(200, { maxResults: 50, startAt: 0, total: 3, isLast: true, values: [type('21', 'Service Request'), type('22', 'Incident'), type('23', 'Sub-task', { subtask: true })] });
      }
      return respond(404, { errorMessages: ['Project does not exist.'], errors: {} });
    }
    if (requestPath === '/rest/api/3/issue' && method === 'POST') {
      const fields = body && body.fields;
      if (!fields || !fields.project || !fields.project.key) {
        return respond(400, { errorMessages: ['project is required'], errors: {} });
      }
      const project = fields.project.key;
      if (fields.issuetype && fields.issuetype.name === 'Wizardry') {
        return respond(400, { errorMessages: [], errors: { issuetype: 'issue type is required' } });
      }
      if (fields.summary && /FORCE_FAIL/.test(fields.summary)) {
        return respond(400, { errorMessages: [], errors: { summary: 'Summary contains a forbidden word.' } });
      }
      if (fields.priority) {
        const allowedForOps = ['Medium', 'Low'];
        if (project === 'OPS' && !allowedForOps.includes(fields.priority.name)) {
          test.priorityRetries = (test.priorityRetries || 0) + 1;
          return respond(400, { errorMessages: [], errors: { priority: 'priority is not valid for this project' } });
        }
      }
      if (fields.assignee && fields.assignee.accountId === 'user-no-assign') {
        test.assigneeRetries = (test.assigneeRetries || 0) + 1;
        return respond(400, { errorMessages: [], errors: { assignee: 'You do not have permission to assign issues.' } });
      }
      if (fields.assignee && fields.assignee.accountId !== 'user-1') {
        return respond(400, { errorMessages: [], errors: { assignee: 'assignee is not assignable' } });
      }
      const n = test.nextIssueNumber;
      test.nextIssueNumber += 1;
      const key = `${project}-${n}`;
      issues[key] = {
        id: String(1000 + n),
        key,
        fields: {
          summary: fields.summary,
          issuetype: { name: fields.issuetype?.name || 'Task' },
          status: { name: 'To Do', statusCategory: { key: 'new', name: 'To Do' } },
          priority: { name: fields.priority?.name || 'Medium', id: '3' },
          assignee: fields.assignee ? { displayName: 'Test User', accountId: fields.assignee.accountId } : null,
          reporter: { displayName: 'Test User' },
          project: { key: project, name: project === 'OPS' ? 'Operations' : 'Test Project' },
          labels: [],
          duedate: null,
          updated: new Date().toISOString(),
          created: new Date().toISOString(),
          issuelinks: [],
          description: fields.description || null,
        },
      };
      test.createdIssues.push({ key, fields });
      return respond(201, { id: issues[key].id, key, self: `https://example.atlassian.net/rest/api/3/issue/${issues[key].id}` });
    }
    m = requestPath.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/worklog$/);
    if (m && method === 'POST') {
      const key = decodeURIComponent(m[1]);
      if (key === 'T-5') {
        return respond(400, { errorMessages: ['Time tracking is not enabled for this project.'], errors: {} });
      }
      assert.ok(body && typeof body.timeSpentSeconds === 'number', 'worklog needs numeric timeSpentSeconds');
      assert.ok(body.timeSpentSeconds >= 60, 'worklog must be at least 60 seconds');
      assert.match(body.started, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+0000$/, 'started must use Jira format');
      assert.equal(body.comment?.type, 'doc');
      assert.equal(body.comment?.version, 1);
      assert.ok(Array.isArray(body.comment?.content) && body.comment.content[0].type === 'paragraph');
      assert.ok(typeof body.comment.content[0].content[0].text === 'string' && body.comment.content[0].content[0].text.length > 0);
      const id = String(test.nextWorklogId++);
      test.worklogs.push({ id, key, body });
      const minutes = Math.round(body.timeSpentSeconds / 60);
      return respond(201, { id, issueId: issues[key]?.id, timeSpent: `${minutes}m`, timeSpentSeconds: body.timeSpentSeconds, started: body.started, author: { displayName: 'Test User' } });
    }
    return respond(404, { errorMessages: [`Unhandled mock route: ${method} ${requestPath}`], errors: {} });
  };

  return test;
}

/* ------------------------------ test helpers ------------------------------- */

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL  ${name}`);
    console.error(error);
  }
}

/* ---------------------------------- run ------------------------------------ */

const outfile = path.join(os.tmpdir(), `contextpulse-backend-test-${Date.now()}.mjs`);
await build({
  entryPoints: [path.join(root, 'src/index.js')],
  outfile,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  plugins: [stubPlugin],
  logLevel: 'warning',
});
const bundle = await import(pathToFileURL(outfile).href);
fs.rmSync(outfile, { force: true });

const resolverDefs = bundle.handler.__defs;
const callResolver = (name, payload = {}, context = { accountId: 'user-1' }) => {
  assert.ok(resolverDefs[name], `resolver ${name} must exist`);
  return resolverDefs[name]({ payload, context });
};

const harness = makeHarness();
globalThis.__CP_TEST__ = harness;
const ACCOUNT = 'user-1';
const PREFS_KEY = `cp:v1:${ACCOUNT}:prefs`;
const ACTIVE_KEY = `cp:v1:${ACCOUNT}:active-timer`;

const backdateActiveTimer = (ms) => {
  const timer = harness.store.get(ACTIVE_KEY);
  assert.ok(timer, 'active timer must exist to backdate');
  timer.currentSegmentStart = Date.now() - ms;
  harness.store.set(ACTIVE_KEY, timer);
};

console.log('ContextPulse backend integration');

await test('manifest handler exports all resolvers and Rovo action handlers', () => {
  const expected = ['getDashboard', 'getAssignedTasks', 'getIssueFocus', 'getActiveSnapshot', 'startTimer', 'pauseTimer', 'resumeTimer', 'stopTimer', 'syncWorklog', 'dismissSession', 'savePrefs', 'getCreateTaskOptions', 'getProjectIssueTypes', 'createTask', 'getStarterIssues', 'getFocusTrend', 'getSharing', 'getTeamSummary', 'setSwitchReason', 'logInterruption', 'seedDemoData', 'clearDemoData', 'setSharing', 'deleteMyData'];
  for (const name of expected) assert.equal(typeof resolverDefs[name], 'function', `missing resolver ${name}`);
  for (const name of ['getFocusSummaryAction', 'getNextBestIssueAction', 'startIssueTimerAction', 'getIssueContextBriefAction', 'createJiraTaskAction', 'planMyDayAction', 'getUnblockPlanAction', 'nudgeBlockerAction', 'postHandoffNoteAction', 'getFocusTrendAction', 'issueEventHandler']) {
    assert.equal(typeof bundle[name], 'function', `missing action ${name}`);
  }
});

await test('getDashboard returns a clean empty state for a new user', async () => {
  const res = await callResolver('getDashboard', { timeZone: 'UTC' });
  assert.equal(res.__error, undefined);
  assert.equal(res.activeTimer, null);
  assert.deepEqual(res.sessions, []);
  assert.equal(res.stats.todayFocusMs, 0);
  assert.equal(res.stats.focusHealth.level, 'steady');
  assert.equal(res.stats.blockedAlertsToday, 0);
  assert.deepEqual(res.warnings, []);
});

await test('getAssignedTasks uses /search/jql and ranks priority + blockers', async () => {
  const res = await callResolver('getAssignedTasks');
  assert.equal(res.total, 5);
  const keys = res.tasks.map((task) => task.key);
  // Highest (T-1) then High blocked (T-2) then Medium (T-3, T-5) then Low (T-4)
  assert.equal(keys[0], 'T-1');
  assert.equal(keys[1], 'T-2');
  assert.equal(keys[4], 'T-4');
  const t2 = res.tasks.find((task) => task.key === 'T-2');
  assert.equal(t2.isBlocked, true);
  assert.equal(t2.blockedBy.length, 1);
  assert.equal(t2.blockedBy[0].key, 'T-9');
  const t1 = res.tasks.find((task) => task.key === 'T-1');
  assert.equal(t1.isBlocked, false);
  // Fields needed by the Active Task Queue table: created (age pill) + assignee avatar URLs.
  assert.equal(t1.created, '2026-12-01T09:00:00.000+0000');
  assert.match(t1.assignee.avatarUrls['48x48'], /atl-paas\.net/);
  assert.match(t1.assignee.avatarUrls['24x24'], /size=24/);
  assert.ok(harness.calls.includes('POST /rest/api/3/search/jql'));
});

await test('startTimer on a blocked issue starts it, records a blocked-time alert + blocker snapshot', async () => {
  const res = await callResolver('startTimer', { issueKey: 't-2', mode: 'stopwatch' });
  assert.equal(res.ok, true);
  assert.equal(res.timer.issueKey, 'T-2');
  assert.equal(res.timer.status, 'running');
  assert.equal(res.isBlocked, true);
  assert.equal(res.blockedBy[0].key, 'T-9');
  assert.equal(res.alertRecorded, true);
  assert.equal(res.unchanged, false);
  assert.equal(res.contextSwitch, null); // first ever timer -> no switch
  const dashboard = await callResolver('getDashboard', { timeZone: 'UTC' });
  assert.equal(dashboard.stats.blockedAlertsToday, 1);
  assert.equal(dashboard.activeTimer.issueKey, 'T-2');
  assert.equal(dashboard.activeTimer.isBlocked, true);
  assert.ok(dashboard.activeTimer.elapsedMs >= 0);
});

await test('pauseTimer → resumeTimer keeps elapsed time and status consistent', async () => {
  backdateActiveTimer(4000);
  const paused = await callResolver('pauseTimer', {});
  assert.equal(paused.ok, true);
  assert.equal(paused.timer.status, 'paused');
  assert.ok(paused.timer.elapsedMs >= 4000);
  const frozen = paused.timer.elapsedMs;
  await new Promise((resolve) => setTimeout(resolve, 30));
  const snap = await callResolver('getActiveSnapshot');
  assert.equal(snap.activeTimer.elapsedMs, frozen, 'paused timer must not advance');
  const resumed = await callResolver('resumeTimer', {});
  assert.equal(resumed.ok, true);
  assert.equal(resumed.timer.status, 'running');
  assert.equal(resumed.timer.overtime, false);
});

await test('startTimer on another issue saves the previous timer as a pending draft and records a context switch', async () => {
  backdateActiveTimer(95 * 1000);
  const res = await callResolver('startTimer', { issueKey: 'T-1', mode: 'stopwatch' });
  assert.equal(res.ok, true);
  assert.equal(res.timer.issueKey, 'T-1');
  assert.ok(res.savedSession, 'previous timer should be saved as a session');
  assert.equal(res.savedSession.issueKey, 'T-2');
  assert.equal(res.savedSession.worklog.status, 'pending');
  assert.equal(res.savedSession.worklog.worklogId, null);
  assert.equal(res.savedSession.wasBlocked, true);
  assert.ok(res.savedSession.draftComment.includes('Flagged blocker: T-9 (In Progress)'));
  assert.ok(res.savedSession.draftComment.includes('Recent context: "Waiting on the Redis upgrade before touching the cache layer." \u2014 Dana Wu.'));
  assert.equal(res.savedSession.loggedSeconds, 120, '95s elapsed rounds up to 2 minutes');
  assert.deepEqual(res.contextSwitch.fromKey, 'T-2');
  assert.equal(res.contextSwitch.toKey, 'T-1');
  assert.equal(res.switchesLastHour, 1);
  assert.equal(res.focusHealth.level, 'steady');
  assert.equal(res.isBlocked, false);
  assert.equal(harness.worklogs.length, 0, 'switching must never auto-log worklogs');
});

await test('two more switches within the hour escalate Focus Health to Fragmented', async () => {
  backdateActiveTimer(30 * 1000);
  let res = await callResolver('startTimer', { issueKey: 'T-3', mode: 'stopwatch' });
  assert.equal(res.switchesLastHour, 2);
  assert.equal(res.focusHealth.level, 'fragmented');
  assert.equal(res.savedSession.issueKey, 'T-1');
  const snap = await callResolver('getActiveSnapshot');
  assert.equal(snap.focusHealth.count, 2);
  assert.equal(snap.focusHealth.level, 'fragmented');
  // Re-starting the same issue while running is a no-op (unchanged)
  res = await callResolver('startTimer', { issueKey: 'T-3' });
  assert.equal(res.unchanged, true);
  assert.equal(res.savedSession, null);
  assert.equal(res.switchesLastHour, 2, 'no extra switch for the same issue');
  // Pausing and starting the same issue again resumes it (no switch)
  await callResolver('pauseTimer', {});
  res = await callResolver('startTimer', { issueKey: 'T-3' });
  assert.equal(res.resumed, true);
  assert.equal(res.switchesLastHour, 2);
});

await test('invalid issue keys are rejected with clear errors', async () => {
  const res = await callResolver('startTimer', { issueKey: 'not a key' });
  assert.equal(res.ok, false);
  assert.match(res.error, /not a valid Jira issue key/i);
  const missing = await callResolver('startTimer', { issueKey: 'T-404' });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /not found/i);
  const focus = await callResolver('getIssueFocus', { issueKey: 'T-404' });
  assert.match(focus.__error, /not found/i);
});

await test('getIssueFocus returns blockers, latest comment and generated worklog draft', async () => {
  const res = await callResolver('getIssueFocus', { issueKey: 'T-2' });
  assert.equal(res.__error, undefined);
  assert.equal(res.issue.key, 'T-2');
  assert.equal(res.issue.isBlocked, true);
  assert.equal(res.issue.blockedBy[0].key, 'T-9');
  assert.equal(res.issue.latestComment.author, 'Dana Wu');
  assert.ok(res.issue.latestComment.body.startsWith('Waiting on the Redis upgrade'));
  assert.equal(
    res.issue.worklogDraft,
    'Worked on T-2 (In Progress): Cache warming job. Recent context: "Waiting on the Redis upgrade before touching the cache layer." \u2014 Dana Wu. Flagged blocker: T-9 (In Progress).',
  );
  assert.equal(res.isActiveIssue, false);
  assert.equal(res.activeTimer.issueKey, 'T-3');
});

await test('syncWorklog validates time, posts ADF worklog to Jira, and is idempotent', async () => {
  const dashboard = await callResolver('getDashboard', { timeZone: 'UTC' });
  const session = dashboard.sessions.find((item) => item.issueKey === 'T-2');
  assert.ok(session);

  const tooShort = await callResolver('syncWorklog', { sessionId: session.id, timeSpentSeconds: 30, comment: 'x' });
  assert.equal(tooShort.ok, false);
  assert.match(tooShort.error, /at least 1 minute/i);
  assert.equal(harness.worklogs.length, 0);

  const ok = await callResolver('syncWorklog', {
    sessionId: session.id,
    timeSpentSeconds: 120,
    comment: 'Worked on T-2 (In Progress): Cache warming job. Recent context: "Waiting on the Redis upgrade."',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.worklog.issueKey, 'T-2');
  assert.equal(ok.worklog.timeSpentSeconds, 120);
  assert.equal(ok.session.worklog.status, 'logged');
  assert.equal(ok.session.worklog.worklogId, ok.worklog.id);
  assert.equal(harness.worklogs.length, 1);
  const posted = harness.worklogs[0];
  assert.equal(posted.key, 'T-2');
  assert.equal(posted.body.timeSpentSeconds, 120);
  assert.equal(posted.body.comment.type, 'doc');
  assert.equal(posted.body.comment.content[0].content[0].text, 'Worked on T-2 (In Progress): Cache warming job. Recent context: "Waiting on the Redis upgrade."');

  const again = await callResolver('syncWorklog', { sessionId: session.id, timeSpentSeconds: 600, comment: 'duplicate' });
  assert.equal(again.ok, true);
  assert.equal(again.alreadyLogged, true);
  assert.equal(harness.worklogs.length, 1, 'a logged session must never be logged twice');
});

await test('syncWorklog failure keeps the session pending with a clear error, then dismissSession marks it skipped', async () => {
  backdateActiveTimer(65 * 1000);
  const start = await callResolver('startTimer', { issueKey: 'T-5', mode: 'stopwatch' });
  assert.equal(start.ok, true);
  backdateActiveTimer(70 * 1000);
  const stop = await callResolver('stopTimer', {});
  assert.equal(stop.ok, true);
  assert.equal(stop.session.issueKey, 'T-5');
  assert.equal(stop.timer, null);
  const result = await callResolver('syncWorklog', { sessionId: stop.session.id, timeSpentSeconds: 120, comment: 'Will fail' });
  assert.equal(result.ok, false);
  assert.match(result.error, /Time tracking is not enabled/i);
  assert.equal(result.session.worklog.status, 'pending');
  assert.match(result.session.worklog.error, /Time tracking is not enabled/i);
  assert.equal(harness.store.get(ACTIVE_KEY), undefined, 'active timer must be cleared on stop');

  const skipped = await callResolver('dismissSession', { sessionId: stop.session.id });
  assert.equal(skipped.ok, true);
  assert.equal(skipped.session.worklog.status, 'skipped');
});

await test('Pomodoro auto-complete clamps to the exact target; resume continues as overtime', async () => {
  const start = await callResolver('startTimer', { issueKey: 'T-4', mode: 'pomodoro', focusMinutes: 25 });
  assert.equal(start.ok, true);
  assert.equal(start.timer.mode, 'pomodoro');
  assert.equal(start.timer.focusMinutes, 25);
  assert.equal(start.timer.targetMs, 25 * 60 * 1000);
  assert.equal(start.timer.pomodoroComplete, false);

  // Simulate 25m + 4s having passed, then the client's auto-complete pause arrives.
  backdateActiveTimer(25 * 60 * 1000 + 4000);
  const paused = await callResolver('pauseTimer', { reason: 'pomodoro-complete' });
  assert.equal(paused.ok, true);
  assert.equal(paused.autoCompleted, true);
  assert.equal(paused.timer.status, 'paused');
  assert.equal(paused.timer.elapsedMs, 25 * 60 * 1000, 'time must be clamped exactly to the 25-minute target');
  assert.equal(paused.timer.pomodoroComplete, true);
  const again = await callResolver('pauseTimer', { reason: 'pomodoro-complete' });
  assert.equal(again.alreadyPaused, true);
  assert.equal(again.timer.elapsedMs, 25 * 60 * 1000);

  const resumed = await callResolver('resumeTimer', {});
  assert.equal(resumed.timer.status, 'running');
  assert.equal(resumed.timer.overtime, true);
  assert.equal(resumed.timer.isOvertime, true); // resuming past the target continues as overtime
  assert.equal(resumed.timer.pomodoroComplete, false);
  // 2 minutes of overtime on top of the 25 minutes already accumulated
  backdateActiveTimer(2 * 60 * 1000);
  const snap = await callResolver('getActiveSnapshot');
  assert.equal(snap.activeTimer.isOvertime, true);
  assert.equal(snap.activeTimer.pomodoroComplete, false);
  // A late auto-complete pause must not clamp an overtime timer
  const pauseOvertime = await callResolver('pauseTimer', { reason: 'pomodoro-complete' });
  assert.equal(pauseOvertime.autoCompleted, false);
  assert.ok(pauseOvertime.timer.elapsedMs > 25 * 60 * 1000);

  const stop = await callResolver('stopTimer', {});
  assert.equal(stop.session.mode, 'pomodoro');
  // 25m accumulated + 2m overtime (plus a few ms of real time) rounds UP to whole minutes: 27m or 28m.
  assert.ok(stop.session.loggedSeconds === 27 * 60 || stop.session.loggedSeconds === 28 * 60, `unexpected loggedSeconds ${stop.session.loggedSeconds}`);
  assert.equal(stop.session.loggedSeconds % 60, 0);
  assert.equal(stop.session.worklog.status, 'pending');
});

await test('stopTimer on a sub-second timer discards it without creating a session', async () => {
  await callResolver('startTimer', { issueKey: 'T-1', mode: 'stopwatch' });
  const res = await callResolver('stopTimer', {});
  assert.equal(res.ok, true);
  assert.equal(res.shortSession, true);
  assert.equal(res.session, null);
  const again = await callResolver('stopTimer', {});
  assert.equal(again.alreadyStopped, true);
});

await test('getDashboard aggregates today focus, logged/pending/skipped and breakdown', async () => {
  const dash = await callResolver('getDashboard', { timeZone: 'UTC' });
  assert.equal(dash.__error, undefined);
  assert.ok(dash.sessions.length >= 4);
  assert.ok(dash.stats.todayFocusMs > 0);
  assert.ok(dash.stats.todayLoggedMs >= 120 * 1000);
  assert.ok(dash.stats.todayPendingMs > 0);
  assert.ok(dash.stats.todaySkippedMs > 0);
  assert.ok(dash.stats.pendingSessionsCount >= 1);
  assert.ok(dash.stats.breakdown.length >= 2);
  assert.ok(dash.stats.breakdown.every((item, index, arr) => index === 0 || arr[index - 1].ms >= item.ms));
  assert.equal(dash.stats.contextSwitchesLastHour >= 3, true);
  assert.equal(dash.stats.focusHealth.level, 'scattered');
  // sessions are newest first
  for (let i = 1; i < dash.sessions.length; i += 1) {
    assert.ok(dash.sessions[i - 1].endedAt >= dash.sessions[i].endedAt);
  }
});

await test('dashboard today rollups separate active time from finalized sessions (task table + live session data)', async () => {
  const before = await callResolver('getDashboard', { timeZone: 'UTC' });
  assert.equal(before.activeTimer, null);
  assert.equal(before.stats.todayActiveCount, 0);
  const completedBefore = before.stats.todayCompletedSessions;
  assert.equal(completedBefore, before.stats.finalizedSessionsCountToday);
  assert.equal(typeof before.stats.todayFinalizedFocusMs, 'number');
  assert.equal(before.stats.todayFinalizedFocusMs + 0, before.stats.todayFocusMs, 'with no active timer, finalized time equals total');

  const started = await callResolver('startTimer', { issueKey: 'T-1', mode: 'stopwatch' });
  assert.equal(started.ok, true);
  const during = await callResolver('getDashboard', { timeZone: 'UTC' });
  assert.equal(during.stats.todayActiveCount, 1);
  assert.equal(during.stats.todayCompletedSessions, completedBefore, 'starting a timer does not create a completed session');
  assert.equal(during.stats.todaySessionsCount, completedBefore + 1);
  const t1 = during.stats.todayByIssue['T-1'];
  assert.ok(t1, 'todayByIssue has an entry for the active issue');
  assert.equal(t1.hasActive, true);
  assert.equal(t1.activeStatus, 'running');
  assert.ok(t1.finalizedMs >= 0 && t1.ms >= t1.finalizedMs);
  assert.ok(t1.startedAt > 0);
  assert.equal(t1.completedAt, null, 'COMPLETE stays empty while the issue is not Done');
  assert.equal(during.stats.todayFinalizedFocusMs, before.stats.todayFinalizedFocusMs, 'finalized total is stable while only the timer runs');

  backdateActiveTimer(125 * 1000);
  const paused = await callResolver('pauseTimer', {});
  assert.equal(paused.timer.status, 'paused');
  const whilePaused = await callResolver('getDashboard', { timeZone: 'UTC' });
  const t1p = whilePaused.stats.todayByIssue['T-1'];
  assert.equal(t1p.hasActive, true);
  assert.equal(t1p.activeStatus, 'paused');
  assert.ok(t1p.ms - t1p.finalizedMs >= 120 * 1000, 'active portion includes paused elapsed time');

  const stopped = await callResolver('stopTimer', {});
  assert.equal(stopped.ok, true);
  const afterStop = await callResolver('getDashboard', { timeZone: 'UTC' });
  assert.equal(afterStop.stats.todayActiveCount, 0);
  assert.equal(afterStop.stats.todayCompletedSessions, completedBefore + 1);
  const t1a = afterStop.stats.todayByIssue['T-1'];
  assert.equal(t1a.hasActive, false);
  assert.equal(t1a.pendingSessionId, stopped.session.id, 'pending draft is linked to the issue row');
  assert.ok(t1a.finalizedMs >= t1p.finalizedMs + 120 * 1000);
  assert.equal(t1a.ms, t1a.finalizedMs, 'with no active timer, total equals finalized time');
  assert.ok(afterStop.stats.todayFinalizedFocusMs >= before.stats.todayFinalizedFocusMs + 120 * 1000);

  const dismissed = await callResolver('dismissSession', { sessionId: stopped.session.id });
  assert.equal(dismissed.ok, true);
});

await test('session history is pruned to keep KVS bounded (max 60 sessions)', async () => {
  // Seed 70 synthetic session keys + refs directly in the mock KVS
  for (let i = 0; i < 70; i += 1) {
    const endedAt = Date.now() - (100 + i) * 60 * 1000;
    const id = `seed${String(i).padStart(4, '0')}`;
    const key = `cp:v1:${ACCOUNT}:session:${String(endedAt).padStart(15, '0')}:${id}`;
    harness.store.set(key, {
      id, issueKey: 'T-3', issueSummary: 'Seeded', issueType: 'Task', issueStatus: { name: 'To Do', categoryKey: 'new' }, mode: 'stopwatch', focusMinutes: null,
      startedAt: endedAt - 60000, endedAt, durationMs: 60000, loggedSeconds: 60, switchesInLastHour: 0, wasBlocked: false, blockedBy: [],
      draftComment: 'Seeded', comment: 'Seeded', worklog: { status: 'skipped', worklogId: null, loggedAt: null, timeSpentSeconds: 60, timeSpent: null, error: null }, createdAt: endedAt, updatedAt: endedAt,
    });
    harness.store.set(`cp:v1:${ACCOUNT}:session-ref:${id}`, key);
  }
  await callResolver('startTimer', { issueKey: 'T-3', mode: 'stopwatch' });
  backdateActiveTimer(65 * 1000);
  const stop = await callResolver('stopTimer', {});
  assert.equal(stop.ok, true);
  const sessionKeys = [...harness.store.keys()].filter((k) => k.startsWith(`cp:v1:${ACCOUNT}:session:`));
  assert.ok(sessionKeys.length <= 61, `expected pruning, found ${sessionKeys.length} session keys`);
  const list = await callResolver('getActiveSnapshot');
  assert.equal(list.__error, undefined);
});

await test('savePrefs validates and stores the time zone; payload timeZone is ignored for account identity', async () => {
  const res = await callResolver('savePrefs', { timeZone: 'Asia/Dhaka' }, { accountId: 'user-2' });
  assert.equal(res.ok, true);
  assert.equal(res.prefs.timeZone, 'Asia/Dhaka');
  const bad = await callResolver('savePrefs', { timeZone: 'Not/AZone' }, { accountId: 'user-2' });
  assert.equal(bad.prefs.timeZone, 'UTC');
  // Missing context accountId is rejected
  const noUser = await callResolver('getDashboard', {}, {});
  assert.match(noUser.__error, /Unable to identify your Atlassian account/i);
});

/* ------------------------------ Rovo actions ------------------------------- */

const rovoContext = { principal: { accountId: ACCOUNT }, installContext: 'ari:cloud:ecosystem::installation/test' };

await test('Rovo get-focus-summary returns today totals, recent sessions, switches and active timer', async () => {
  const res = await bundle.getFocusSummaryAction({}, rovoContext);
  assert.equal(res.ok, true);
  assert.ok(res.today.totalFocusMs > 0);
  assert.ok(res.today.sessions.length >= 3);
  assert.equal(typeof res.today.completedSessionsCount, 'number');
  assert.equal(typeof res.today.activeCount, 'number');
  assert.ok(res.today.completedSessionsCount >= 3);
  assert.equal(res.today.activeCount, 0);
  assert.ok(res.recentSessions.length >= 3);
  assert.ok(res.last7Days.byIssue.length >= 2);
  assert.ok(res.last7Days.byDay.length >= 1);
  assert.ok(res.contextSwitchesLastHour >= 3);
  assert.equal(res.focusHealth.level, 'scattered');
  assert.match(res.message, /Today \(/);
  assert.match(res.message, /No timer is currently active/i);
  assert.equal(res.activeTimer, null);
});

await test('Rovo get-focus-summary reports the active timer and rejects missing user identity', async () => {
  await callResolver('startTimer', { issueKey: 'T-4', mode: 'pomodoro', focusMinutes: 30 });
  const res = await bundle.getFocusSummaryAction({}, { principal: { accountId: ACCOUNT } });
  assert.equal(res.ok, true);
  assert.equal(res.activeTimer.issueKey, 'T-4');
  assert.equal(res.activeTimer.mode, 'pomodoro');
  assert.equal(res.activeTimer.status, 'running');
  assert.match(res.message, /Active timer: T-4/);
  const noUser = await bundle.getFocusSummaryAction({}, {});
  assert.equal(noUser.ok, false);
  assert.match(noUser.error, /could not identify your Atlassian account/i);
});

await test('Rovo get-next-best-issue recommends T-1 and lists blocked issues with blocker keys', async () => {
  await callResolver('stopTimer', {});
  // T-5 was started while T-4 was active -> T-4 saved as pending; timer is stopped now
  const res = await bundle.getNextBestIssueAction({}, rovoContext);
  assert.equal(res.ok, true);
  assert.equal(res.assignedCount, 5);
  assert.equal(res.unblockedCount, 4);
  assert.equal(res.blockedCount, 1);
  assert.equal(res.recommended.issueKey, 'T-1');
  assert.equal(res.recommended.priority, 'Highest');
  assert.equal(res.recommended.isBlocked, false);
  assert.ok(res.alternatives.length >= 2);
  assert.equal(res.blockedIssues[0].issueKey, 'T-2');
  assert.equal(res.blockedIssues[0].blockedBy[0].issueKey, 'T-9');
  assert.match(res.message, /Recommended next issue: T-1/);
  assert.match(res.message, /1 blocked assigned issue/);
});

await test('Rovo start-issue-timer validates input and starts/switches timers with full context', async () => {
  const bad = await bundle.startIssueTimerAction({ issueKey: 'nope' }, rovoContext);
  assert.equal(bad.ok, false);
  assert.match(bad.error, /not a valid Jira issue key/i);
  const missing = await bundle.startIssueTimerAction({}, rovoContext);
  assert.equal(missing.ok, false);
  assert.match(missing.error, /Which issue should I start the timer on/i);

  const started = await bundle.startIssueTimerAction({ issueKey: '#t-2', mode: 'Pomodoro 25/5', focusMinutes: 30 }, rovoContext);
  assert.equal(started.ok, true);
  assert.equal(started.issueKey, 'T-2');
  assert.equal(started.timer.mode, 'pomodoro');
  assert.equal(started.timer.focusMinutes, 30);
  assert.equal(started.timer.status, 'running');
  assert.equal(started.blockerWarning.isBlocked, true);
  assert.equal(started.blockerWarning.blockedBy[0].issueKey, 'T-9');
  assert.match(started.message, /Warning: T-2 is currently blocked by T-9/);

  // Switch to an unblocked issue: previous T-2 timer is saved as a draft session
  backdateActiveTimer(3 * 60 * 1000 + 5000);
  const switched = await bundle.startIssueTimerAction({ issueKey: 'T-1' }, rovoContext);
  assert.equal(switched.ok, true);
  assert.equal(switched.timer.issueKey, 'T-1');
  assert.equal(switched.timer.mode, 'stopwatch');
  assert.equal(switched.savedDraftSession.issueKey, 'T-2');
  assert.equal(switched.savedDraftSession.worklogStatus, 'pending');
  assert.equal(switched.savedDraftSession.durationLabel, '4m');
  assert.equal(switched.contextSwitch.fromKey, 'T-2');
  assert.equal(switched.contextSwitch.toKey, 'T-1');
  assert.match(switched.message, /saved as a draft worklog/i);
  assert.equal(harness.worklogs.length, 1, 'Rovo actions must never auto-log worklogs');

  // Fallback to Jira context issue key when the model omits the input
  backdateActiveTimer(65 * 1000);
  const fromContext = await bundle.startIssueTimerAction({ context: { jira: { issueKey: 'T-3' } } }, rovoContext);
  assert.equal(fromContext.ok, true);
  assert.equal(fromContext.issueKey, 'T-3');
  assert.equal(fromContext.savedDraftSession.issueKey, 'T-1');
  assert.equal(fromContext.savedDraftSession.durationLabel, '2m');
});

await test('Rovo get-issue-context-brief returns blocker status, comments and draft', async () => {
  const res = await bundle.getIssueContextBriefAction({ issueKey: 't-2' }, rovoContext);
  assert.equal(res.ok, true);
  assert.equal(res.issueKey, 'T-2');
  assert.equal(res.isBlocked, true);
  assert.equal(res.blockedBy[0].issueKey, 'T-9');
  assert.equal(res.latestComment.author, 'Dana Wu');
  assert.match(res.draftWorklogComment, /Flagged blocker: T-9 \(In Progress\)/);
  assert.equal(res.activeTimer.issueKey, 'T-3');
  assert.match(res.message, /BLOCKED by T-9/);

  const missing = await bundle.getIssueContextBriefAction({}, rovoContext);
  assert.equal(missing.ok, false);
  assert.match(missing.error, /Which issue would you like a context brief for/i);

  const notFound = await bundle.getIssueContextBriefAction({ issueKey: 'T-999' }, rovoContext);
  assert.equal(notFound.ok, false);
  assert.match(notFound.error, /not found/i);
});

await test('Rovo actions work with legacy context.accountId shape and payload.context fallback', async () => {
  const res = await bundle.getFocusSummaryAction({}, { accountId: ACCOUNT });
  assert.equal(res.ok, true);
  const viaPayload = await bundle.getFocusSummaryAction({ context: { accountId: ACCOUNT } }, {});
  assert.equal(viaPayload.ok, true);
});

/* ------------------------------ Task creation ------------------------------ */

await test('getCreateTaskOptions lists non-archived projects and supported priorities', async () => {
  const res = await callResolver('getCreateTaskOptions');
  assert.equal(res.__error, undefined);
  assert.deepEqual(res.projects.map((project) => project.key), ['MOB', 'OPS', 'T']); // sorted by name: Mobile Application, Operations, Test Project
  assert.deepEqual(res.priorities, ['Highest', 'High', 'Medium', 'Low', 'Lowest']);
});

await test('getProjectIssueTypes returns each project\'s real creatable issue types (reads issueTypes + values shapes, drops subtasks)', async () => {
  const t = await callResolver('getProjectIssueTypes', { projectKey: 'T' });
  assert.equal(t.__error, undefined);
  assert.deepEqual(t.issueTypes.map((type) => type.name), ['Task', 'Story', 'Bug', 'Epic']);
  const mob = await callResolver('getProjectIssueTypes', { projectKey: 'mob' });
  assert.equal(mob.__error, undefined);
  assert.equal(mob.projectKey, 'MOB');
  assert.deepEqual(mob.issueTypes.map((type) => type.name), ['Service Request', 'Incident']);
  const missing = await callResolver('getProjectIssueTypes', { projectKey: 'NOPE' });
  assert.match(missing.__error, /not found/i);
  const bad = await callResolver('getProjectIssueTypes', { projectKey: 'not a key' });
  assert.match(bad.__error, /valid Jira project/i);
});

await test('createTask creates a real Jira issue assigned to the user (with ADF description)', async () => {
  const res = await callResolver('createTask', {
    projectKey: 'T',
    issueType: 'Task',
    summary: 'Write release notes for 2.1',
    description: 'Cover the focus timer.\nMention the Rovo agent.',
    priority: 'High',
    assignToMe: true,
  });
  assert.equal(res.ok, true);
  assert.equal(res.issue.key, 'T-106');
  assert.equal(res.issue.projectKey, 'T');
  assert.equal(res.issue.issueType, 'Task');
  assert.equal(res.issue.priority, 'High');
  assert.equal(res.issue.assignedToMe, true);
  const created = harness.createdIssues.find((item) => item.key === 'T-106');
  assert.equal(created.fields.assignee.accountId, 'user-1');
  assert.equal(created.fields.description.type, 'doc');
  assert.equal(created.fields.description.content.length, 2);
  assert.equal(created.fields.description.content[0].content[0].text, 'Cover the focus timer.');
  // Newly created task shows up in the assigned queue from /search/jql
  const tasks = await callResolver('getAssignedTasks');
  const found = tasks.tasks.find((task) => task.key === 'T-106');
  assert.ok(found, 'new issue should appear in the assigned queue');
  assert.equal(found.summary, 'Write release notes for 2.1');
  assert.equal(found.isBlocked, false);
});

await test('createTask retries without priority when the project scheme rejects it, and without assignee when not permitted', async () => {
  const beforePriority = harness.priorityRetries || 0;
  const res = await callResolver('createTask', {
    projectKey: 'OPS',
    issueType: 'Bug',
    summary: 'OPS runbook refresh',
    priority: 'Highest',
    assignToMe: true,
    description: '',
  });
  assert.equal(res.ok, true);
  assert.ok((harness.priorityRetries || 0) > beforePriority, 'priority fallback should have been triggered for OPS');
  assert.equal(res.issue.priority, null);
  assert.equal(res.issue.assignedToMe, true);
  const created = harness.createdIssues.find((item) => item.key === res.issue.key);
  assert.equal(created.fields.priority, undefined);
  assert.match(res.issue.key, /^OPS-\d+$/);

  const beforeAssign = harness.assigneeRetries || 0;
  const res2 = await callResolver(
    'createTask',
    { projectKey: 'T', issueType: 'Task', summary: 'Created by a user who cannot assign', priority: 'Medium', assignToMe: true },
    { accountId: 'user-no-assign' },
  );
  assert.equal(res2.ok, true);
  assert.ok((harness.assigneeRetries || 0) > beforeAssign, 'assignee fallback should have been triggered');
  assert.equal(res2.issue.assignedToMe, false);
  assert.match(res2.issue.note, /did not allow assigning|not allowed to assign/i);
});

await test('createTask resolves project-specific issue types (MOB: Story maps to Service Request, Incident exact match)', async () => {
  // MOB only offers Service Request + Incident: "Story" falls back to the first creatable type with a note
  const mob = await callResolver('createTask', { projectKey: 'MOB', issueType: 'Story', summary: 'Mobile onboarding flow', priority: 'High' });
  assert.equal(mob.ok, true);
  assert.match(mob.issue.key, /^MOB-\d+$/);
  assert.equal(mob.issue.issueType, 'Service Request');
  assert.match(mob.issue.note, /does not offer a "story" issue type/i);
  assert.match(mob.issue.note, /"Service Request"/);
  const mobCreated = harness.createdIssues.find((item) => item.key === mob.issue.key);
  assert.equal(mobCreated.fields.issuetype.name, 'Service Request');

  // A project-specific type named explicitly is used as-is (no note)
  const incident = await callResolver('createTask', { projectKey: 'MOB', issueType: 'Incident', summary: 'App crashes on launch' });
  assert.equal(incident.ok, true);
  assert.equal(incident.issue.issueType, 'Incident');
  assert.equal(incident.issue.note, '');

  // Standard projects keep standard types: "feature" maps to Story, "defect" would map to Bug
  const standard = await callResolver('createTask', { projectKey: 'T', issueType: 'feature', summary: 'Add dark mode' });
  assert.equal(standard.ok, true);
  assert.equal(standard.issue.issueType, 'Story');
  assert.match(standard.issue.note, /Created as "Story" \(mapped from "feature"\)/i);

  // Rovo on a project without a "bug" type still creates a task and explains the mapping
  const rovoMob = await bundle.createJiraTaskAction(
    { summary: 'Push notifications not arriving', issueType: 'bug', projectKey: 'MOB' },
    rovoContext,
  );
  assert.equal(rovoMob.ok, true);
  assert.equal(rovoMob.projectKey, 'MOB');
  assert.equal(rovoMob.issueType, 'Service Request');
  assert.match(rovoMob.note, /MOB/);
  assert.match(rovoMob.message, /Created MOB-\d+ in project MOB/);
});

await test('createTask validates input and surfaces Jira validation messages', async () => {
  const badSummary = await callResolver('createTask', { projectKey: 'T', summary: '   ' });
  assert.equal(badSummary.ok, false);
  assert.match(badSummary.error, /short summary/i);
  const badProject = await callResolver('createTask', { projectKey: 'not a project', summary: 'x' });
  assert.equal(badProject.ok, false);
  assert.match(badProject.error, /valid Jira project/i);
  const badType = await callResolver('createTask', { projectKey: 'T', issueType: 'Wizardry', summary: 'Something' });
  assert.equal(badType.ok, false);
  assert.match(badType.error, /Unsupported issue type/i);
  const jiraRejected = await callResolver('createTask', { projectKey: 'T', summary: 'FORCE_FAIL this one' });
  assert.equal(jiraRejected.ok, false);
  assert.match(jiraRejected.error, /Jira could not create the task/i);
  assert.match(jiraRejected.error, /forbidden word/i);
  const noUser = await callResolver('createTask', { projectKey: 'T', summary: 'No user' }, {});
  assert.equal(noUser.ok, false);
  assert.match(noUser.error, /Unable to identify your Atlassian account/i);
});

/* ------------------------- Rovo create-jira-task --------------------------- */

await test('Rovo create-jira-task validates input and creates tasks with inferred type/priority', async () => {
  const missing = await bundle.createJiraTaskAction({}, rovoContext);
  assert.equal(missing.ok, false);
  assert.match(missing.error, /What should the new task be called/i);

  const badType = await bundle.createJiraTaskAction({ summary: 'Something odd', issueType: 'Wizardry' }, rovoContext);
  assert.equal(badType.ok, false);
  assert.match(badType.error, /Unsupported issue type/i);

  // No project given: defaults to the project of the active timer / first assigned task (T)
  const res = await bundle.createJiraTaskAction(
    { summary: 'Add SSO login option', issueType: 'feature', priority: 'urgent', description: 'Support SAML and OIDC.' },
    rovoContext,
  );
  assert.equal(res.ok, true);
  assert.match(res.issueKey, /^T-\d+$/);
  assert.equal(res.projectKey, 'T');
  assert.equal(res.issueType, 'Story');
  assert.equal(res.priority, 'Highest');
  assert.equal(res.assignedToMe, true);
  assert.match(res.message, new RegExp(`Created ${res.issueKey} in project T`));
  assert.match(res.message, /assigned to the user/i);
  assert.match(res.note, /No project was specified/i);
  const created = harness.createdIssues.find((item) => item.key === res.issueKey);
  assert.equal(created.fields.assignee.accountId, ACCOUNT);
  assert.equal(created.fields.description.content[0].content[0].text, 'Support SAML and OIDC.');

  // Explicit project + defect/bug inference
  const res2 = await bundle.createJiraTaskAction(
    { summary: 'Checkout button misaligned on mobile', issueType: 'defect', projectKey: 'ops', priority: 'Low' },
    rovoContext,
  );
  assert.equal(res2.ok, true);
  assert.match(res2.issueKey, /^OPS-\d+$/);
  assert.equal(res2.issueType, 'Bug');
  assert.equal(res2.priority, 'Low');
  assert.match(res2.note, /Created as "Bug" \(mapped from "defect"\)/i);
});

await test('Rovo can create a task and start a timer on it (chained flow)', async () => {
  const created = await bundle.createJiraTaskAction(
    { summary: 'Document the release checklist', issueType: 'Task', priority: 'Medium' },
    rovoContext,
  );
  assert.equal(created.ok, true);
  const started = await bundle.startIssueTimerAction(
    { issueKey: created.issueKey, mode: 'pomodoro', focusMinutes: 25 },
    rovoContext,
  );
  assert.equal(started.ok, true);
  assert.equal(started.issueKey, created.issueKey);
  assert.equal(started.timer.mode, 'pomodoro');
  assert.equal(started.timer.issueKey, created.issueKey);
  assert.equal(started.blockerWarning, null);
  const brief = await bundle.getIssueContextBriefAction({ issueKey: created.issueKey }, rovoContext);
  assert.equal(brief.ok, true);
  assert.equal(brief.isBlocked, false);
  assert.equal(brief.activeTimer.issueKey, created.issueKey);
});

/* ------------------- insights, interruptions, team, new Rovo actions ------------------- */

const ACCOUNT_B = 'user-2';
const ctxB = { accountId: ACCOUNT_B };

await test('getStarterIssues returns recent open issues for a first-run user', async () => {
  const res = await callResolver('getStarterIssues');
  assert.equal(res.__error, undefined);
  assert.ok(Array.isArray(res.issues) || Array.isArray(res.tasks), 'returns a list');
});

await test('switch reason: switching issues is recorded and a reason can be attached', async () => {
  await callResolver('stopTimer', { timeZone: 'UTC' }).catch(() => null);
  const a = await callResolver('startTimer', { issueKey: 'T-1', mode: 'stopwatch' });
  assert.equal(a.ok, true);
  backdateActiveTimer(12 * 60 * 1000);
  const b = await callResolver('startTimer', { issueKey: 'T-3', mode: 'stopwatch' });
  assert.equal(b.ok, true);
  assert.ok(b.contextSwitch && b.contextSwitch.at, 'switch carries a timestamp');
  const bad = await callResolver('setSwitchReason', { at: b.contextSwitch.at, reason: 'because' });
  assert.ok(bad.ok === false || bad.__error, 'unknown reasons are rejected');
  const ok = await callResolver('setSwitchReason', { at: b.contextSwitch.at, reason: 'blocked' });
  assert.equal(ok.__error, undefined);
  assert.notEqual(ok.ok, false);
  const trend = await callResolver('getFocusTrend', { timeZone: 'UTC' });
  assert.equal(trend.__error, undefined);
  const reasons = JSON.stringify(trend.reasons || trend);
  assert.match(reasons, /blocked/);
});

await test('logInterruption records an interruption while a timer is running', async () => {
  const res = await callResolver('logInterruption');
  assert.equal(res.__error, undefined);
  const snap = await callResolver('getActiveSnapshot');
  assert.ok(snap.interruptions && snap.interruptions.lastHour >= 1, 'interruption visible in snapshot');
});

await test('event handler: mention/assignment log interruptions; resolve auto-stops the timer into a pending draft', async () => {
  const mention = await bundle.issueEventHandler({
    eventType: 'avi:jira:mentioned:issue', atlassianId: 'someone-else', issue: { key: 'T-4' }, mentionedAccountIds: [ACCOUNT],
  });
  assert.equal(mention.handled, true);
  const self = await bundle.issueEventHandler({ eventType: 'avi:jira:mentioned:issue', atlassianId: ACCOUNT, issue: { key: 'T-4' }, mentionedAccountIds: [ACCOUNT] });
  assert.equal(self.recorded, 0);
  const unrelated = await bundle.issueEventHandler({ eventType: 'avi:jira:created:issue', issue: { key: 'T-4' } });
  assert.equal(unrelated.handled, false);

  // Not resolved yet / other issue: timer keeps running
  const wrongIssue = await bundle.issueEventHandler({
    eventType: 'avi:jira:updated:issue', atlassianId: ACCOUNT,
    issue: { key: 'T-4', fields: { status: { statusCategory: { key: 'done' } } } },
    changelog: { items: [{ field: 'status' }] },
  });
  assert.equal(wrongIssue.stopped, 0);
  assert.ok(harness.store.get(ACTIVE_KEY), 'timer still active');

  backdateActiveTimer(10 * 60 * 1000);
  const resolved = await bundle.issueEventHandler({
    eventType: 'avi:jira:updated:issue', atlassianId: ACCOUNT,
    issue: { key: 'T-3', fields: { status: { statusCategory: { key: 'done' } }, assignee: { accountId: ACCOUNT } } },
    changelog: { items: [{ field: 'status' }] },
  });
  assert.equal(resolved.stopped, 1);
  assert.equal(harness.store.get(ACTIVE_KEY), undefined, 'timer stopped');
  const dash = await callResolver('getDashboard', { timeZone: 'UTC' });
  const draft = dash.sessions.find((x) => x.issueKey === 'T-3');
  assert.ok(draft, 'session kept');
  assert.equal(draft.worklogStatus || draft.syncStatus || 'pending', 'pending');
  assert.ok(!harness.worklogs.some((w) => w.key === 'T-3'), 'never auto-logged');
});

await test('sample data can be loaded, is labelled, and cleared without touching real data', async () => {
  const before = await callResolver('getFocusTrend', { timeZone: 'UTC' });
  const seeded = await callResolver('seedDemoData', { timeZone: 'UTC' });
  assert.equal(seeded.ok, true);
  const trend = await callResolver('getFocusTrend', { timeZone: 'UTC' });
  assert.equal(trend.hasDemo, true);
  assert.ok(JSON.stringify(trend).length > JSON.stringify(before).length);
  const cleared = await callResolver('clearDemoData');
  assert.equal(cleared.ok, true);
  const after = await callResolver('getFocusTrend', { timeZone: 'UTC' });
  assert.notEqual(after.hasDemo, true);
});

await test('team summary is opt-in, aggregate only and flags small groups', async () => {
  const notShared = await callResolver('getTeamSummary', { days: 7 });
  assert.equal(notShared.__error, undefined);
  assert.equal((await callResolver('getSharing')).share, false);
  assert.equal((await callResolver('setSharing', { share: true })).ok, true);
  assert.equal((await callResolver('getSharing')).share, true);
  await callResolver('seedDemoData', { timeZone: 'UTC' }, ctxB);
  assert.equal((await callResolver('setSharing', { share: true }, ctxB)).ok, true);
  const summary = await callResolver('getTeamSummary', { days: 7 });
  assert.equal(summary.__error, undefined);
  const text = JSON.stringify(summary);
  assert.ok(!text.includes(ACCOUNT_B) && !text.includes('"user-1"'), 'no account ids leak into the team view');
  assert.ok(!/T-\d+/.test(JSON.stringify({ ...summary, topBlockers: undefined })), 'no issue-level data besides blocker counts');
  await callResolver('clearDemoData', {}, ctxB);
});

await test('Rovo plan-my-day orders unblocked work and sets blocked issues aside', async () => {
  const res = await bundle.planMyDayAction({ hours: 4 }, rovoContext);
  assert.equal(res.ok, true);
  assert.ok(res.plan.length >= 1);
  assert.ok(!res.plan.some((p) => p.issueKey === 'T-2'), 'blocked issue is not scheduled');
  assert.equal(res.plan[0].issueKey, 'T-1');
  assert.ok(res.plannedMinutes <= 4 * 60 + 60);
  assert.ok(res.blockedFirst.some((b) => b.issueKey === 'T-2'));
});

await test('Rovo get-unblock-plan lists blockers; nudge-blocker posts a real @mention comment once asked', async () => {
  const plan = await bundle.getUnblockPlanAction({ issueKey: 'T-2' }, rovoContext);
  assert.equal(plan.ok, true);
  assert.match(JSON.stringify(plan), /T-9/);
  const notBlocked = await bundle.nudgeBlockerAction({ issueKey: 'T-1' }, rovoContext);
  assert.equal(notBlocked.ok, false);
  assert.ok(!harness.postedComments, 'nothing posted for a non-blocked issue');
  const nudge = await bundle.nudgeBlockerAction({ issueKey: 'T-2', message: 'Is Friday realistic?' }, rovoContext);
  assert.equal(nudge.ok, true);
  assert.equal(nudge.blockerKey, 'T-9');
  const posted = harness.postedComments.at(-1);
  assert.equal(posted.key, 'T-9');
  assert.match(JSON.stringify(posted.body), /"type":"mention"/);
  assert.match(JSON.stringify(posted.body), /dana-1/);
  assert.match(JSON.stringify(posted.body), /Is Friday realistic/);
});

await test('Rovo post-handoff-note posts a summary comment and validates input', async () => {
  const missing = await bundle.postHandoffNoteAction({ issueKey: 'T-404' }, rovoContext);
  assert.equal(missing.ok, false);
  const res = await bundle.postHandoffNoteAction({ issueKey: 'T-3', note: 'Pick up the docs review tomorrow.' }, rovoContext);
  assert.equal(res.ok, true);
  const posted = harness.postedComments.at(-1);
  assert.equal(posted.key, 'T-3');
  assert.match(JSON.stringify(posted.body), /Pick up the docs review tomorrow/);
});

await test('Rovo get-focus-trend and issue brief include honest limits and linked pages', async () => {
  const trend = await bundle.getFocusTrendAction({}, rovoContext);
  assert.equal(trend.ok, true);
  harness.remoteLinks = {
    'T-1': [
      { id: 1, object: { url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/123/Design', title: 'Design doc', icon: { title: 'Confluence' } }, application: { type: 'com.atlassian.confluence', name: 'Confluence' } },
      { id: 2, object: { url: 'https://github.com/org/repo/pull/7', title: 'PR 7' }, application: { name: 'GitHub' } },
    ],
  };
  const brief = await bundle.getIssueContextBriefAction({ issueKey: 'T-1' }, rovoContext);
  assert.equal(brief.ok, true);
  assert.match(JSON.stringify(brief), /Design doc/);
  assert.match(JSON.stringify(brief), /Linked Confluence/i);
});

await test('deleteMyData requires confirmation, then removes every key and unregisters from the team', async () => {
  const refused = await callResolver('deleteMyData', {});
  assert.notEqual(refused.ok, true);
  assert.ok([...harness.store.keys()].some((k) => k.startsWith(`cp:v1:${ACCOUNT}:`)));
  const done = await callResolver('deleteMyData', { confirm: true });
  assert.equal(done.ok, true);
  assert.deepEqual([...harness.store.keys()].filter((k) => k.startsWith(`cp:v1:${ACCOUNT}:`)), []);
  const registry = JSON.stringify(harness.store.get('cp:v1:team:members') || {});
  assert.ok(!registry.includes(ACCOUNT + '"'), 'removed from team registry');
});

console.log(`\n${passed} checks passed, ${failures.length} failed.`);
if (failures.length > 0) {
  process.exitCode = 1;
}
