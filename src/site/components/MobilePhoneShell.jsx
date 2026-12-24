import { useEffect, useState } from 'react';

const asset = file => `${import.meta.env.BASE_URL}assets/mobile-shell/${file}`;

function formatTime(date) {
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours % 12 || 12}:${minutes}`;
}

/** iPhone presentation shell adapted from the Product Design mobile runtime. */
export default function MobilePhoneShell({ children }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return <div className="mobile-phone-shell" aria-label="iPhone preview frame">
    <div className="mobile-phone-scale-box">
      <div className="mobile-phone-device">
        <div className="mobile-phone-screen">
          <div className="mobile-phone-app">{children}</div>
          <div className="mobile-phone-status" aria-label="Device status bar">
            <span>{formatTime(now)}</span>
            <img src={asset('ios-status-icons.svg')} alt="" aria-hidden="true" draggable="false"/>
          </div>
          <svg className="mobile-phone-home" viewBox="0 0 393 34" aria-hidden="true">
            <rect x="129.5" y="21" width="134" height="5" rx="2.5" fill="black"/>
          </svg>
        </div>
        <img className="mobile-phone-bezel" src={asset('iphone-bezel.png')} alt="" aria-hidden="true" draggable="false"/>
      </div>
    </div>
  </div>;
}
