import {colorFor, domainOf, inSplit, plan, releaseIds} from './logic.mjs'

const timers = new Map()
let queue = Promise.resolve()
function enqueue(work) {
  const result = queue.then(work)
  queue = result.catch(error => console.error(error))
  return result
}

const key = id => 'tab:' + id
const session = chrome.storage.session

// Recheck immediately before each mutation, including manual release.
async function checked(ids, snapshot) {
  const current = await Promise.all(ids.map(id => chrome.tabs.get(id).catch(() => null)))
  return current.filter(tab => {
    if (!tab || inSplit(tab) || tab.pinned) return false
    const before = snapshot.get(tab.id)
    return before.windowId === tab.windowId && before.groupId === tab.groupId &&
      before.url === tab.url
  }).map(tab => tab.id)
}

async function evaluate(windowId, mode = 'auto') {
  const {enabled, minimum} = await chrome.storage.local.get({enabled: true, minimum: 2})
  if (mode === 'auto' && !enabled) return
  const [tabs, groups] = await Promise.all([
    chrome.tabs.query({windowId}), chrome.tabGroups.query({windowId})
  ])
  const snapshot = new Map(tabs.map(tab => [tab.id, tab]))
  const saved = await session.get(tabs.map(tab => key(tab.id)))
  const previous = Object.fromEntries(tabs.map(tab => [tab.id, saved[key(tab.id)]]))
  const {join, ungroup} = mode === 'release'
    ? {join: [], ungroup: releaseIds(tabs, groups)}
    : plan(tabs, groups, previous, minimum)

  for (const {domain, groupId, ids} of join) {
    if (groupId !== undefined) {
      const target = await chrome.tabGroups.get(groupId).catch(() => null)
      if (target?.title !== domain || target.windowId !== windowId) continue
    }
    const tabIds = await checked(ids, snapshot)
    if (!tabIds.length || tabIds.length !== ids.length) continue
    const destination = groupId === undefined ? {createProperties: {windowId}} : {groupId}
    const id = await chrome.tabs.group({...destination, tabIds})
    if (groupId === undefined) {
      await chrome.tabGroups.update(id, {title: domain, color: colorFor(domain)})
    }
    for (const tabId of tabIds) snapshot.get(tabId).groupId = id
  }
  if (ungroup.length) {
    const ids = await checked(ungroup, snapshot)
    if (ids.length) await chrome.tabs.ungroup(ids)
    for (const id of ids) snapshot.get(id).groupId = -1
  }
  const records = {}
  for (const tab of tabs) {
    const domain = domainOf(tab.url)
    if (domain && !tab.pinned && !inSplit(tab)) {
      records[key(tab.id)] = {domain, groupId: tab.groupId}
    }
  }
  await session.set(records)
}

function schedule(windowId) {
  clearTimeout(timers.get(windowId))
  timers.set(windowId, setTimeout(() => {
    timers.delete(windowId)
    enqueue(() => evaluate(windowId))
  }, 300))
}

async function allWindows(mode) {
  const windows = await chrome.windows.getAll({windowTypes: ['normal', 'popup']})
  const results = await Promise.allSettled(windows.map(({id}) => evaluate(id, mode)))
  const failure = results.find(result => result.status === 'rejected')
  if (failure) throw failure.reason
}

chrome.tabs.onCreated.addListener(tab => schedule(tab.windowId))
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (change.url !== undefined) schedule(tab.windowId)
})
chrome.tabs.onRemoved.addListener(id => enqueue(() => session.remove(key(id))))
chrome.runtime.onStartup.addListener(() => enqueue(() => allWindows('auto')))
chrome.runtime.onInstalled.addListener(() => enqueue(() => allWindows('auto')))
chrome.runtime.onMessage.addListener(({mode}, sender, respond) => {
  if (!['group', 'release'].includes(mode)) return
  enqueue(() => allWindows(mode)).then(() => respond(true), () => respond(false))
  return true
})
