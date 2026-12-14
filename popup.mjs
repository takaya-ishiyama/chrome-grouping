const enabled = document.querySelector('#enabled')
const minimum = document.querySelector('#minimum')
const status = document.querySelector('p')
const settings = await chrome.storage.local.get({enabled: true, minimum: 2})
enabled.checked = settings.enabled
minimum.value = settings.minimum
enabled.onchange = () => chrome.storage.local.set({enabled: enabled.checked})
minimum.onchange = () => chrome.storage.local.set({minimum: Number(minimum.value)})
const buttons = document.querySelectorAll('button')
for (const button of buttons) {
  button.onclick = async () => {
    buttons.forEach(item => item.disabled = true)
    status.textContent = '処理中…'
    const ok = await chrome.runtime.sendMessage({mode: button.id}).catch(() => false)
    status.textContent = ok ? '完了しました。' : '一部の処理に失敗しました。再度お試しください。'
    buttons.forEach(item => item.disabled = false)
  }
}
