import React from 'react';
import { useSettings } from '../context/SettingsContext';

export function GlobalBackground() {
  const { panelBackgroundImage, panelBackgroundBlur } = useSettings();
  
  // Use the uploaded image by default, or the panelBackgroundImage if set
  const bgImage = panelBackgroundImage || '/admin-bg.png';

  return (
    <div className="fixed inset-0 z-0 pointer-events-none bg-[#050507]">
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-all duration-500 opacity-30"
        style={{
          backgroundImage: `url("${bgImage}")`,
          filter: `blur(${panelBackgroundBlur || 0}px) saturate(0.4)`,
          transform: 'scale(1.08)',
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#050507]/85 via-[#050507]/80 to-[#050507]/95" />
    </div>
  );
}

