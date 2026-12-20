import Image from "next/image";

// For public tournament pages with their own header rather than SiteHeader.
export default function PublicNavigationOverlay() {
  return (
    <div className="il-nav-overlay" aria-hidden="true">
      <div className="il-nav-overlay-emblem">
        <Image
          src="/iron-league-logo.jpg"
          alt=""
          width={56}
          height={56}
          loading="lazy"
          className="il-nav-overlay-logo"
        />
        <span>IRON LEAGUE</span>
      </div>
    </div>
  );
}
