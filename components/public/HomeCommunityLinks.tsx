type Brand = "discord" | "youtube" | "telegram";

const communityLinks = [
  { brand: "discord", title: "Discord", href: "https://discord.gg/XdNgrUhM8Q" },
  { brand: "youtube", title: "YouTube", href: "https://www.youtube.com/@IRONLEAGUE_26" },
  { brand: "telegram", title: "Telegram група", href: "https://t.me/ironleague" },
  { brand: "telegram", title: "Telegram чат", href: "https://t.me/iron_league_chat" },
] as const;

const organizers = [
  { name: "Andrew_SM", href: "https://t.me/andrew_sm_ef" },
  { name: "Valdemar", href: "https://t.me/ValdemaR1408" },
] as const;

const brandStyles: Record<Brand, string> = {
  discord: "bg-[#5865F2] text-white",
  youtube: "bg-[#FF0000] text-white",
  telegram: "bg-[#229ED9] text-white",
};

function BrandIcon({ brand }: { brand: Brand }) {
  return (
    <span className={`flex size-6 shrink-0 items-center justify-center rounded-md ${brandStyles[brand]}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="currentColor">
        {brand === "discord" ? (
          <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515c-.21.375-.445.88-.608 1.28a18.27 18.27 0 0 0-5.636 0 12.64 12.64 0 0 0-.615-1.28A19.74 19.74 0 0 0 3.683 4.37C.6 8.955-.24 13.426.18 17.835a19.9 19.9 0 0 0 5.993 3.202c.484-.66.92-1.36 1.295-2.098a12.8 12.8 0 0 1-2.04-.973c.17-.123.335-.252.495-.385 3.928 1.8 8.188 1.8 12.067 0 .164.133.329.262.495.385-.65.385-1.334.71-2.043.976.375.736.809 1.436 1.295 2.095a19.83 19.83 0 0 0 5.99-3.202c.5-5.113-.837-9.544-3.41-13.465ZM8.02 15.27c-1.18 0-2.144-1.073-2.144-2.39 0-1.318.943-2.397 2.143-2.397 1.202 0 2.165 1.083 2.145 2.397 0 1.317-.943 2.39-2.145 2.39Zm7.927 0c-1.18 0-2.143-1.073-2.143-2.39 0-1.318.943-2.397 2.143-2.397 1.201 0 2.165 1.083 2.144 2.397 0 1.317-.943 2.39-2.144 2.39Z" />
        ) : brand === "youtube" ? (
          <path fillRule="evenodd" d="M23 7.1a3 3 0 0 0-2.1-2.2C19 4.4 12 4.4 12 4.4s-7 0-8.9.5A3 3 0 0 0 1 7.1 31 31 0 0 0 .5 12c0 1.65.16 3.29.5 4.9a3 3 0 0 0 2.1 2.2c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.2 31 31 0 0 0 .5-4.9c0-1.65-.16-3.29-.5-4.9ZM9.7 8.6v6.8l6-3.4-6-3.4Z" clipRule="evenodd" />
        ) : (
          <path d="M21.8 3.8c.5-.2 1 .2.8.9l-3.5 16.5c-.1.7-.6.9-1.2.5l-5.4-4-2.6 2.5c-.3.3-.5.4-.9.4l.4-5.5 10-9c.4-.4-.1-.5-.6-.2L6.4 13.8 1 12.1c-.7-.2-.7-.7.1-1.1l20.7-7.2Z" />
        )}
      </svg>
    </span>
  );
}

const linkClass =
  "flex min-h-9 min-w-0 items-center gap-1.5 rounded-lg border border-blue-300/25 bg-[#101d2d] px-1.5 py-1 text-left transition hover:border-blue-300/70 hover:bg-[#172a41] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 sm:gap-2 sm:px-2";

export default function HomeCommunityLinks() {
  return (
    <section aria-label="Спільнота та контакти Iron League" className="relative min-w-0 overflow-hidden rounded-xl border border-blue-400/35 bg-[#07101d]/95 shadow-xl sm:rounded-2xl">
      <h2 className="border-b border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs font-black uppercase tracking-wide text-blue-200 sm:px-3">
        Спільнота Iron League
      </h2>
      <div className="p-2">
        <div className="grid grid-cols-2 gap-1.5">
          {communityLinks.map((link) => (
            <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
              <BrandIcon brand={link.brand} />
              <span className="min-w-0 text-xs font-extrabold leading-tight text-white sm:text-sm">{link.title}</span>
            </a>
          ))}
        </div>
        <h3 className="mb-1 mt-1.5 border-t border-white/10 pt-1.5 text-[11px] font-bold uppercase tracking-wide text-blue-200">
          Контакти організаторів
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          {organizers.map((organizer) => (
            <a key={organizer.href} href={organizer.href} target="_blank" rel="noopener noreferrer" className={linkClass} aria-label={`Написати ${organizer.name} у Telegram`}>
              <BrandIcon brand="telegram" />
              <span className="min-w-0 break-words text-xs font-extrabold leading-tight text-white sm:text-sm">{organizer.name}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
