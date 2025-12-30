'use client'
import { ReactNode, useEffect, useState } from 'react';

const LS_KEY = 'banniere';

interface BannerProps {
  title: ReactNode;
  description?: ReactNode;
}

export default function Banner({ title, description = null }: BannerProps) {
  const [bannerRead, setBannerRead] = useState<boolean | null>(null);

  useEffect(() => {
    const storedValue = localStorage.getItem(LS_KEY);
    setBannerRead(storedValue === 'true');
  }, []);

  const closeBanner = () => {
    localStorage.setItem(LS_KEY, 'true');
    setBannerRead(true);
  };

  if (bannerRead !== false) return null;

  return (
    <div className="fr-notice fr-notice--info">
      <div className="fr-container">
        <div className="fr-notice__body">
          <p>
            <span className="fr-notice__title">{title}</span>
            <br />
            {description && <span className="fr-notice__desc fr-text--bold">{description}</span>}
          </p>
          <button
            title="fermer la bannière"
            onClick={closeBanner}
            type="button"
            className="fr-btn--close fr-btn"
          />
        </div>
      </div>
    </div>
  );
}