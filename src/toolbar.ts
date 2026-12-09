import discordIcon from './ui/discord.svg?url';
import './toolbar.css';

const welcome = document.querySelector<HTMLElement>('#welcome')!;
const recovery = document.querySelector<HTMLElement>('#recovery')!;
const status = document.querySelector<HTMLElement>('#status')!;
const refresh = document.querySelector<HTMLButtonElement>('#refresh')!;
const retry = document.querySelector<HTMLButtonElement>('#retry')!;
const discord = document.querySelector<HTMLAnchorElement>('#discord')!;
document.querySelector<HTMLImageElement>('#discord-icon')!.src = discordIcon;
const windowTab = new URLSearchParams(location.search).get('tab');
let tabId = windowTab ? Number(windowTab) : undefined;
let url: string | undefined;

async function connect(action: 'connect' | 'refresh') {
  refresh.disabled = true;
  retry.disabled = true;
  status.textContent = action === 'refresh' ? 'Refreshing…' : 'Checking the current tab…';
  try {
    const response = await chrome.runtime.sendMessage({ type: 'aca-toolbar', action, tabId, url });
    if (response?.view === 'panel' || response?.view === 'reloading') {
      window.close();
      return;
    }
    if (response?.view === 'changed') {
      await connect('connect');
      return;
    }
    if (response?.view === 'refresh') {
      welcome.hidden = true;
      discord.hidden = true;
      recovery.hidden = false;
      tabId = response.tabId;
      url = response.url;
    } else if (response?.view === 'welcome') {
      welcome.hidden = false;
      discord.hidden = false;
      recovery.hidden = true;
    } else {
      throw new Error();
    }
    status.textContent = '';
  } catch {
    welcome.hidden = false;
    discord.hidden = false;
    status.textContent = 'Couldn’t check this tab. Close this popup and try again.';
  } finally {
    refresh.disabled = false;
    retry.disabled = false;
  }
}

refresh.addEventListener('click', () => void connect('refresh'));
retry.addEventListener('click', () => void connect('connect'));
void connect('connect');
