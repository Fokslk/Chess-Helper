import discordSymbol from './discord.svg?url';

export function DiscordLink() {
  return (
    <a
      className="discord-link"
      aria-label="Join Discord"
      title="Join Discord"
      href="https://discord.gg/APmjnjKhx"
      target="_blank"
      rel="noopener noreferrer"
    >
      <img src={discordSymbol} alt="" width="23" height="17" />
    </a>
  );
}
