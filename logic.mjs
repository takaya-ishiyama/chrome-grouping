const suffixes = new Set(`
  co.jp ne.jp or.jp ac.jp go.jp ed.jp gr.jp lg.jp ad.jp
  co.uk org.uk ac.uk gov.uk me.uk net.uk sch.uk
  com.au net.au org.au edu.au gov.au id.au asn.au
  co.nz net.nz org.nz ac.nz govt.nz co.kr or.kr ne.kr ac.kr
  com.cn net.cn org.cn gov.cn edu.cn com.tw net.tw org.tw
  com.hk com.sg com.my com.ph co.th co.id co.in net.in org.in ac.in
  com.br com.mx com.ar com.tr co.za co.il com.ua com.vn
  github.io appspot.com pages.dev blogspot.com
`.trim().split(/\s+/))

export function domainOf(url) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return null
  const host = parsed.hostname.replace(/\.$/, '')
  if (host.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return host
  const labels = host.split('.')
  const count = suffixes.has(labels.slice(-2).join('.')) ? 3 : 2
  return labels.length >= count && labels.every(label => /^[a-z0-9-]+$/.test(label))
    ? labels.slice(-count).join('.') : null
}

const colors = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange']
export function colorFor(domain) {
  let hash = 0
  for (const char of domain) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return colors[hash % colors.length]
}

export function inSplit(tab) {
  return tab.splitViewId !== undefined && tab.splitViewId !== -1
}

function eligible(tab) {
  return !inSplit(tab) && !tab.pinned && tab.id >= 0 && domainOf(tab.url)
}

export function releaseIds(tabs, groups) {
  const automatic = new Set(groups.filter(({title}) =>
    title && domainOf('https://' + title) === title
  ).map(group => group.id))
  return tabs.filter(tab => eligible(tab) && automatic.has(tab.groupId)).map(tab => tab.id)
}

// One window, in tab strip order. Previous membership is evidence of navigation.
export function plan(tabs, groups, previous = {}, minimum = 2) {
  const titles = new Map(groups.map(group => [group.id, group.title]))
  const targets = new Map()
  const buckets = new Map()
  const ungroup = []
  const join = []
  for (const {id, title} of groups) {
    if (!targets.has(title)) targets.set(title, id)
  }
  for (const tab of tabs) {
    const domain = eligible(tab)
    if (!domain) continue
    if (tab.groupId !== -1 && titles.get(tab.groupId) !== domain) {
      const old = previous[tab.id]
      if (!old || old.groupId !== tab.groupId || old.domain !== titles.get(tab.groupId)) continue
    }
    if (!buckets.has(domain)) buckets.set(domain, [])
    buckets.get(domain).push(tab)
  }
  for (const [domain, members] of buckets) {
    if (members.length < minimum) {
      for (const tab of members) if (tab.groupId !== -1) ungroup.push(tab.id)
      continue
    }
    const groupId = targets.get(domain)
    const ids = members.filter(tab => tab.groupId !== groupId).map(tab => tab.id)
    if (ids.length) join.push({domain, groupId, ids})
  }
  return {join, ungroup}
}
