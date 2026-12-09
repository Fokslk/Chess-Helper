export function PrivacyLink() {
  return (
    <a href={chrome.runtime.getURL('privacy.html')} target="_blank" rel="noopener noreferrer">
      Privacy &amp; local data ↗
    </a>
  );
}
